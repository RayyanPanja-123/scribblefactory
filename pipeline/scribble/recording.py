"""recording: the narration recorded in the browser, line by line (the Voice tab's "Record narration").

  recording/state.json    per story.md line: the sha of its text, status taken | approved, the take's length
  recording/line-017.take the raw take as the browser sent it (any format ffmpeg reads)
  recording/room.take     2 s of room tone: the noise floor for the cleaner and the "too noisy" check

report()   what to tell the speaker about a take (words, pace, level, noise, crackle, pitch tremor, edges)
clean()    one take: high-pass, denoise, crackle repair, a steadied pitch, an even volume
compile()  the approved takes cleaned and joined with the line gaps -> voice.mp3 + voice-tts.json (source "recorded"),
           what the tts stage leaves too, so timing and every later stage need no change

python -m pipeline.scribble.recording clean <in> <out> [--steady off|light|strong]   one take, to try it"""

import hashlib
import json
import os
import re
import sys
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np

from . import ff, settings, tts, voicefx
from .io import atomic_write_json, library_of
from .stages.runner import StageError

SR = tts.SAMPLE_RATE
DIR, STATE, ROOM = "recording", "state.json", "room.take"
STEADY = {"off": 0.0, "light": 0.5, "strong": 1.0}  # how much of the pitch wobble and level drift is taken out
DEFAULT_STEADY = "light"
TARGET_WPS = 2.6  # a calm read: about 155 words a minute (times the part's @voice-speed)
# Calibration knobs: real voices differ. Tune these against real takes, not in theory.
CLIP_DB, QUIET_DB = -1.0, -38.0              # peak above / speech level below
NOISE_WARN_DB, NOISE_BAD_DB = -50.0, -40.0   # the quietest 10 % of the take (or the room tone) above this
CRACKLE_WARN, CRACKLE_BAD = 3.0, 10.0        # isolated spikes per second
TREMOR_WARN, TREMOR_BAD = 0.30, 0.45         # share of the pitch movement that is a 4-8 Hz wobble
EDGE_LONG, WORD_MATCH = 0.9, 0.8             # silence before / after the words worth a tip; spelling closeness that counts as said

TIPS = {  # one table, so the wording is tuned in one place
    "wrong": "Read '{w}' as written.", "missed": "You skipped '{w}'.",
    "clip": "Too loud, it distorts: lean back from the mic.", "quiet": "Too quiet: come a little closer to the mic.",
    "noise": "Background noise: close the window, or move the mic away from the fan.",
    "crackle": "Crackle: move the mic off the table, or away from your mouth.",
    "shaky": "A shaky read: breathe in, drop your shoulders, go slower. Steady my voice smooths what is left.",
    "fast": "A bit fast: pause at the commas.", "slow": "A bit slow: let it flow.",
    "lead": "Start talking right after you press Record.", "trail": "Stop right after the last word.",
    "good": "Sounds good.",
}


# ---- state ----

def folder(part_dir: Path) -> Path:
    return Path(part_dir) / DIR


def take_path(part_dir: Path, line: int) -> Path:
    return folder(part_dir) / f"line-{line:03d}.take"


def load_state(part_dir: Path) -> dict:
    try:
        s = json.loads((folder(part_dir) / STATE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        s = {}
    return {"schema_version": 1, "steady": DEFAULT_STEADY, "mic": None, "lines": {}, **s}


def save_state(part_dir: Path, state: dict) -> None:
    folder(part_dir).mkdir(exist_ok=True)
    atomic_write_json(folder(part_dir) / STATE, state)


def sha(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def reading_lines(part_dir: Path) -> list[dict]:
    """the lines to read, in order: {line, text (the story's own words: what the speaker reads), script (what the TTS
    voice says: respelled), silent, speaker}. A silent line (a pronunciation that is "...") is listed and not
    recorded: the compile puts the same second of silence there the tts stage does."""
    from .stages.prep import clean_markdown, speakers, spoken
    from .stages.tts import script_lines
    md = (Path(part_dir) / "story.md").read_text(encoding="utf-8")
    rows, said = md.replace("\r\n", "\n").split("\n"), speakers(md)
    out = []
    for no, script in script_lines(part_dir):
        text = clean_markdown(spoken(rows[no - 1])).strip()
        if len(text.split()) != len(script.split()):  # a respelling changed the word count: read what the voice says
            text = script
        out.append({"line": no, "text": text, "script": script, "silent": tts.is_silent(script), "speaker": said.get(no)})
    return out


def status(part_dir: Path) -> list[dict]:
    """reading_lines plus each one's status: none | taken | approved | changed (its words changed since the take) |
    silent. A changed or missing take file counts as none/changed, never as approved."""
    done = load_state(part_dir)["lines"]
    out = []
    for r in reading_lines(part_dir):
        s = done.get(str(r["line"]))
        if r["silent"]:
            st = "silent"
        elif not s or not take_path(part_dir, r["line"]).is_file():
            st = "none"
        elif s["sha"] != sha(r["script"]):
            st = "changed"
        else:
            st = s["status"]
        out.append({**r, "status": st, "duration": (s or {}).get("duration"), "report": (s or {}).get("report")})
    return out


# ---- audio in ----

def decode(path: Path) -> np.ndarray:
    """any audio file as mono float32 at the voice's sample rate"""
    r = ff.run("ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", SR, "-",
               fail="ffmpeg could not read the take")
    return np.frombuffer(r.stdout, np.float32)


def frames_db(x: np.ndarray, win: float = 0.02) -> np.ndarray:
    n = max(1, round(SR * win))
    k = len(x) // n
    if not k:
        return np.array([-120.0])
    f = x[:k * n].reshape(k, n).astype(np.float64)
    return 20 * np.log10(np.sqrt((f ** 2).mean(1)) + 1e-9)


def noise_floor(x: np.ndarray) -> float:
    """the quietest tenth of the take, in dB: the room, when the speaker is not talking"""
    return float(np.percentile(frames_db(x), 10))


def clicks(x: np.ndarray) -> float:
    """isolated spikes per second: a sample far above its neighbourhood in the second difference (crackle, mouth
    clicks). ponytail: a plosive can count as one; the thresholds are knobs, upgrade to a spectral test if it nags."""
    if len(x) < 400:
        return 0.0
    a = np.abs(np.diff(x.astype(np.float64), 2))
    c = np.concatenate([[0], np.cumsum(a)])
    n = round(SR * 0.005)
    local = (c[n:] - c[:-n]) / n
    local = np.concatenate([np.full(n // 2, local[0]), local, np.full(len(a) - len(local) - n // 2, local[-1])])
    hit = np.flatnonzero((a > 0.05) & (a > 12 * local))
    count = 0 if not len(hit) else 1 + int((np.diff(hit) > round(SR * 0.002)).sum())
    return count / (len(x) / SR)


def tremor(x: np.ndarray) -> tuple[float | None, float | None]:
    """(share of the pitch movement that is a 4-8 Hz wobble, the pitch's spread in semitones); None, None when there
    are under 1.5 s of voiced sound. ponytail: the syllable rhythm also lives at 4-8 Hz; the thresholds are knobs."""
    import parselmouth
    p = parselmouth.Sound(x.astype(np.float64), SR).to_pitch(0.01, 75, 500).selected_array["frequency"]
    v = p > 0
    if v.sum() < 150:
        return None, None
    idx = np.flatnonzero(v)
    st = 12 * np.log2(np.interp(np.arange(len(p)), idx, p[idx]) / np.median(p[idx]))[idx[0]:idx[-1] + 1]
    spread = float(np.std(st))
    k = np.ones(50) / 50
    st = st - np.convolve(st, k, mode="same")  # drop the slow intonation: what is left is the wobble
    spec = np.abs(np.fft.rfft(st * np.hanning(len(st)))) ** 2
    hz = np.fft.rfftfreq(len(st), 0.01)
    total = spec[(hz >= 0.5) & (hz <= 12)].sum()
    return (float(spec[(hz >= 4) & (hz <= 8)].sum() / total) if total else 0.0), spread


# ---- the report ----

def norm(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


def judge_words(words: list[str], heard: list[tuple]) -> list[dict]:
    """each word of the line: ok | wrong (another word was heard there, and not a near spelling) | missed (not heard).
    Advisory only: the speech model mishears invented names."""
    a, b = [norm(w) for w in words], [norm(h[0]) for h in heard]
    state = ["ok"] * len(a)
    for tag, i1, i2, j1, j2 in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "delete":
            state[i1:i2] = ["missed" if a[i] else "ok" for i in range(i1, i2)]
        elif tag == "replace":
            for k in range(i2 - i1):
                i = i1 + k
                if not a[i]:
                    continue
                if j1 + k >= j2:
                    state[i] = "missed"
                elif SequenceMatcher(None, a[i], b[j1 + k]).ratio() < WORD_MATCH:
                    state[i] = "wrong"
    return [{"text": w, "state": s} for w, s in zip(words, state)]


def report(x: np.ndarray, words: list[str], heard: list[tuple] | None, room_db: float | None = None,
           speed: float = 1.0) -> dict:
    """{checks: [{id, level 0 ok | 1 try again | 2 redo, tip}], words: [{text, state}], tip, wps}. heard: the speech
    model's (word, start, end) for the take (None: the word checks are left out)."""
    checks = []

    def add(id_: str, level: int, **fmt):
        checks.append({"id": id_, "level": level, "tip": TIPS[id_].format(**fmt) if level else ""})

    judged = judge_words(words, heard) if heard is not None else [{"text": w, "state": "ok"} for w in words]
    for state in ("wrong", "missed"):
        bad = [w["text"] for w in judged if w["state"] == state]
        add(state, 0 if not bad else 1, w=", ".join(bad[:3]))
    peak = 20 * np.log10(float(np.abs(x).max()) + 1e-9) if len(x) else -120
    add("clip", 2 if peak > CLIP_DB else 0)
    fr = frames_db(x)
    floor = float(np.percentile(fr, 10))
    voiced = np.flatnonzero(fr > floor + 12)
    level = float(10 * np.log10(np.mean(10 ** (fr[voiced] / 10)))) if len(voiced) else -120.0
    add("quiet", 1 if level < QUIET_DB else 0)
    n = floor if room_db is None else room_db
    add("noise", 2 if n > NOISE_BAD_DB else 1 if n > NOISE_WARN_DB else 0)
    rate = clicks(x)
    add("crackle", 2 if rate > CRACKLE_BAD else 1 if rate > CRACKLE_WARN else 0)
    wobble = None
    try:
        wobble, _ = tremor(x)
    except ImportError:
        pass
    add("shaky", 0 if wobble is None else 2 if wobble > TREMOR_BAD else 1 if wobble > TREMOR_WARN else 0)
    wps = None
    if heard and len(heard) >= 3 and heard[-1][2] > heard[0][1]:
        wps = len(heard) / (heard[-1][2] - heard[0][1])
        add("fast", 1 if wps > TARGET_WPS * speed * 1.25 else 0)
        add("slow", 1 if wps < TARGET_WPS * speed * 0.6 else 0)
    if len(voiced):
        add("lead", 1 if voiced[0] * 0.02 > EDGE_LONG else 0)
        add("trail", 1 if (len(fr) - 1 - voiced[-1]) * 0.02 > EDGE_LONG else 0)
    worst = max((c for c in checks), key=lambda c: c["level"], default=None)  # the first of the worst level
    tip = worst["tip"] if worst and worst["level"] else TIPS["good"]
    return {"checks": checks, "words": judged, "tip": tip, "wps": None if wps is None else round(wps, 2),
            "noise_db": round(floor, 1), "peak_db": round(float(peak), 1)}


def heard_words(path: Path) -> list[tuple]:
    from .stages.timing import transcribe
    return transcribe(path)[0]


# ---- cleaning ----

def _wav(x: np.ndarray, out: Path) -> None:
    import wave
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def median_f0(path: Path) -> float | None:
    import parselmouth
    from parselmouth.praat import call
    m = call(parselmouth.Sound(str(path)).to_pitch(), "Get quantile", 0, 0, 0.5, "Hertz")
    return None if m != m else float(m)


def steady_pitch(src: Path, dst: Path, strength: float, target: float | None = None) -> None:
    """the pitch contour with its fast wobble taken out (a 0.3 s moving average is a 3 Hz low-pass: the intonation
    stays, a tremor goes) and, with target (the whole take's median pitch), every line's level pulled toward it.
    Praat overlap-add resynthesis, like voicefx.flatten_pitch."""
    import parselmouth
    from parselmouth.praat import call
    snd = parselmouth.Sound(str(src))
    median = call(snd.to_pitch(), "Get quantile", 0, 0, 0.5, "Hertz")
    if median != median or not strength:  # nothing voiced, or off: as it is
        snd.save(str(dst), "WAV")
        return
    manip = call(snd, "To Manipulation", 0.01, 75, 500)
    tier = call(manip, "Extract pitch tier")
    n = call(tier, "Get number of points")
    if n < 5:
        snd.save(str(dst), "WAV")
        return
    t = np.array([call(tier, "Get time from index", i) for i in range(1, n + 1)])
    st = 12 * np.log2(np.array([call(tier, "Get value at index", i) for i in range(1, n + 1)]) / median)
    c = np.concatenate([[0], np.cumsum(st)])
    lo, hi = np.searchsorted(t, t - 0.15, "left"), np.searchsorted(t, t + 0.15, "right")
    smooth = (c[hi] - c[lo]) / (hi - lo)
    shift = (target / median) ** strength if target else 1.0
    new = median * shift * 2 ** ((st + (smooth - st) * strength) / 12)
    for i in range(n, 0, -1):
        call(tier, "Remove point", i)
    for ti, fi in zip(t, new):
        call(tier, "Add point", float(ti), float(fi))
    call([manip, tier], "Replace pitch tier")
    call(manip, "Get resynthesis (overlap-add)").save(str(dst), "WAV")


def clean(src: Path, dst: Path, steady: str = DEFAULT_STEADY, room_db: float | None = None,
          target_f0: float | None = None) -> Path:
    """one take -> a 24 kHz mono WAV: high-pass, FFT denoise (seeded with the room's noise floor), crackle repair only
    when the take crackles, a de-esser, then the steadied pitch and a gentle compressor. Raises StageError."""
    s = STEADY[steady]
    x = decode(src)
    nf = min(-20.0, max(-80.0, room_db if room_db is not None else noise_floor(x)))
    chain = [f"highpass=f=80", f"afftdn=nr=12:nf={nf:.0f}"]
    if clicks(x) > CRACKLE_WARN:
        chain += ["adeclick", "adeclip"]
    chain += ["deesser=i=0.3", f"acompressor=threshold=0.1:ratio={2 + 2 * s:.1f}:attack=5:release=80:makeup=1.5"]
    with tempfile.TemporaryDirectory() as d:
        a = Path(d) / "a.wav"
        ff.run("ffmpeg", "-v", "error", "-y", "-i", src, "-af", ",".join(chain), "-ac", "1", "-ar", SR,
               "-c:a", "pcm_s16le", a, fail="the voice cleaner failed")
        steady_pitch(a, Path(dst), s, target_f0)
    return Path(dst)


# ---- compile ----

def compile(part_dir: Path, progress=print) -> None:
    """the approved takes -> voice.mp3 and voice-tts.json. Every line must be approved (a silent line needs no take).
    The previous voice.mp3 stays unless it is not ours: a recording or hand-placed file is kept as voice-recorded.mp3,
    like the tts stage does, never overwritten."""
    from .stages.prep import speakers, voice_marks, voice_speed
    from .stages.tts import MANIFEST, MP3_ARGS, RECORDED
    from .stages.tts import sha as file_sha
    part_dir = Path(part_dir)
    lines = status(part_dir)
    if not lines:
        raise StageError("script-for-tts.txt is empty")
    if todo := [r["line"] for r in lines if r["status"] not in ("approved", "silent")]:
        raise StageError(f"lines not approved yet: {', '.join(map(str, todo[:8]))}{' ...' if len(todo) > 8 else ''}")
    state = load_state(part_dir)
    steady = state["steady"] if state["steady"] in STEADY else DEFAULT_STEADY
    room = folder(part_dir) / ROOM
    room_db = noise_floor(decode(room)) if room.is_file() else None
    md = (part_dir / "story.md").read_text(encoding="utf-8")
    marks, gap = voice_marks(md), float(settings.load(library_of(part_dir))["tts_line_gap"])
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        takes = [r for r in lines if r["status"] == "approved"]
        f0 = [m for r in takes if (m := median_f0(take_path(part_dir, r["line"]))) is not None] if STEADY[steady] else []
        target = float(np.median(f0)) if f0 else None  # the whole reading's pitch: every line is pulled toward it
        paths = []
        for i, r in enumerate(lines, 1):
            progress(f"line {i}/{len(lines)}")
            w = d / f"line-{r['line']:03d}.wav"
            if r["silent"]:
                _wav(np.zeros(round(tts.SILENT_S * SR), np.float32), w)
            else:
                clean(take_path(part_dir, r["line"]), w, steady, room_db, target)
            paths.append(w)
        gaps = [marks.get(r["line"], {}).get("pause", gap) for r in lines]
        wav, spans = tts.stitch(paths, gaps)
    mp3, manifest = part_dir / "voice.mp3", part_dir / MANIFEST
    made = json.loads(manifest.read_text(encoding="utf-8")).get("mp3_sha256") if manifest.is_file() else None
    if mp3.is_file() and file_sha(mp3) != made:
        if (part_dir / RECORDED).exists():
            raise StageError(f"voice.mp3 is not ours and {RECORDED} already exists: move one of them first")
        os.replace(mp3, part_dir / RECORDED)
        progress(f"kept the earlier voice.mp3 as {RECORDED}")
    tmp = part_dir / "voice.recording.tmp.mp3"
    try:
        ff.run("ffmpeg", "-v", "error", "-y", "-f", "wav", "-i", "-", "-af", voicefx.LOUDNORM, "-ar", voicefx.SAMPLE_RATE,
               *MP3_ARGS, tmp, data=wav, fail="ffmpeg could not encode the recorded voice")
        os.replace(tmp, mp3)
    finally:
        tmp.unlink(missing_ok=True)
    said, pace = speakers(md), voice_speed(md)
    atomic_write_json(manifest, {
        "schema_version": 1, "source": "recorded", "mp3_sha256": file_sha(mp3), "gap": gap, "steady": steady,
        "lines": [{"line": r["line"], "speaker": said.get(r["line"]), "voice": "recorded", "speed": pace,
                   "text": r["script"], "clip": f"line-{r['line']:03d}", "start": a, "end": b,
                   "pause": marks.get(r["line"], {}).get("pause"), "pace": marks.get(r["line"], {}).get("pace")}
                  for r, (a, b) in zip(lines, spans)]})
    progress(f"voice.mp3: {len(lines)} lines, {spans[-1][1]:.1f} s, steady {steady}")


def _main(argv: list[str]) -> int:
    if len(argv) >= 3 and argv[0] == "clean":
        s = argv[argv.index("--steady") + 1] if "--steady" in argv else DEFAULT_STEADY
        out = clean(Path(argv[1]), Path(argv[2]), s)
        print(f"{out}: cleaned, steady {s}")
        return 0
    print(__doc__.split("python -m")[-1], file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(_main(sys.argv[1:]))
