"""timing: voice.mp3 + script-for-tts.txt -> phrases.json via local faster-whisper, aligned to the script.

Pauses between words longer than GAP_MAX are clamped to GAP_KEEP: voice-tight.wav is voice.mp3 with that silence
cut out (voice.mp3 is protected, never rewritten), and phrases.json is timed on voice-tight.wav. Later stages use it.
"""

import json
import re
from difflib import SequenceMatcher
from pathlib import Path

from .. import ff
from ..io import atomic_write_json
from ..schemas import PhrasesModel
from .import_check import silences
from .prep import WPM, clean_markdown, strip_directives, voice_marks, voice_speed
from .runner import StageError
from .tts import is_tts
from ..validate import SENTENCE_END

INPUTS = ["voice.mp3", "script-for-tts.txt", "story.md"]  # story.md: @voice-speed
VOICE = "voice-tight.wav"   # the voice every later stage uses
OUTPUTS = ["phrases.json", VOICE]
MODEL_DIR = Path(__file__).resolve().parents[3] / "models" / "faster-whisper-base.en"
SAMPLE_RATE = 16000
PAUSE = 0.35            # seconds of gap that ends a phrase
MAX_WORDS = 7           # words per phrase before the limit forces a split...
BREAK_WINDOW = 3        # ...at the best break among the last this-many words of the phrase
HARD_MAX_WORDS = 9      # if no allowed break exists there, a phrase may grow to this many words
MIN_PHRASE_S = 0.5      # shorter phrases merge into a neighbour in the same sentence
CONJUNCTIONS = {"and", "but", "so", "while", "until", "which"}     # a forced split prefers to go before these
NO_BREAK_AFTER = {"a", "an", "the", "in", "on", "at", "of", "to", "by", "from", "with"}
MIN_MATCH = 0.85        # below this, the voice probably doesn't match the script
SECONDS_PER_WORD = 60 / WPM
GAP_MAX = 0.4           # a pause between words longer than this...
GAP_KEEP = 0.3          # ...is cut down to this (the middle of it is removed)


def norm(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


def transcribe(voice: Path) -> tuple[list[tuple[str, float, float]], float]:
    """Return ([(word, start, end)], duration). Decodes with ffmpeg, never downloads a model."""
    if not (MODEL_DIR / "model.bin").exists():
        raise StageError(f"whisper model missing in {MODEL_DIR}: run setup.sh")
    # Decode ourselves: faster-whisper's PyAV decoder breaks with newer PyAV versions.
    r = ff.run("ffmpeg", "-v", "error", "-i", voice, "-f", "f32le", "-ac", "1", "-ar", SAMPLE_RATE, "-",
               fail="ffmpeg could not decode voice.mp3")
    import numpy as np  # heavy imports only when the stage actually runs
    from faster_whisper import WhisperModel

    audio = np.frombuffer(r.stdout, np.float32)
    model = WhisperModel(str(MODEL_DIR), device="cpu", compute_type="int8", local_files_only=True)
    segments, _ = model.transcribe(audio, language="en", word_timestamps=True)
    heard = [(w.word.strip(), w.start, w.end) for s in segments for w in s.words]
    return heard, len(audio) / SAMPLE_RATE


def align(script_words: list[str], heard: list[tuple[str, float, float]], duration: float):
    """Time each SCRIPT word from matching heard words; interpolate the rest. Returns (words, matched)."""
    a, b = [norm(w) for w in script_words], [norm(h[0]) for h in heard]
    times: list[tuple[float, float] | None] = [None] * len(a)
    ops = SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    for tag, i1, i2, j1, _ in ops:
        if tag == "equal":
            for k in range(i2 - i1):
                if a[i1 + k]:  # punctuation-only tokens like "-" don't count as a match
                    times[i1 + k] = heard[j1 + k][1:]
    matched = sum(t is not None for t in times)
    if not matched:
        raise StageError("no script words were heard in voice.mp3")
    for tag, i1, i2, j1, j2 in ops:  # misheard words ("Four" heard as "For"): spread over when they were heard,
        if tag == "replace":         # not over the whole gap, which may be silence
            lo, step = heard[j1][1], (heard[j2 - 1][2] - heard[j1][1]) / (i2 - i1)
            for k in range(i2 - i1):
                times[i1 + k] = (lo + k * step, lo + (k + 1) * step)

    i, n = 0, len(times)
    while i < n:  # spread each run of unmatched words evenly over the gap between its neighbours
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < n and times[j] is None:
            j += 1
        count = j - i
        lo = times[i - 1][1] if i > 0 else None
        hi = times[j][0] if j < n else None
        if lo is None:
            lo = max(0.0, hi - count * SECONDS_PER_WORD)
        if hi is None:
            hi = min(duration, lo + count * SECONDS_PER_WORD)
        step = max(hi - lo, 0.0) / count
        for k in range(count):
            times[i + k] = (lo + k * step, lo + (k + 1) * step)
        i = j

    dur, prev, words = round(duration, 3), 0.0, []
    for text, (s, e) in zip(script_words, times):  # clamp: in range, no overlaps, ms precision
        s = round(min(max(s, prev), dur), 3)
        e = round(min(max(e, s), dur), 3)
        words.append({"text": text, "start": s, "end": e})
        prev = e
    return words, matched


def caption_words(words: list[dict], story_words: list[str]) -> list[dict]:
    """words timed on the voice's script, with story.md's text at the same position (a respelled word is captioned
    as written). Different word counts: kept as they are."""
    if len(story_words) != len(words):
        return words
    return [{**w, "text": t} for w, t in zip(words, story_words)]


def _capitalised(word: str) -> bool:
    letters = re.sub(r"^[^A-Za-z]+", "", word)
    return bool(letters) and letters[0].isupper()


def _can_break_after(words: list[dict], i: int) -> bool:
    """Never inside a name (two capitalised words) and never right after an article or preposition."""
    w, nxt = words[i]["text"], words[i + 1]["text"]
    return not (_capitalised(w) and _capitalised(nxt)) and norm(w) not in NO_BREAK_AFTER


def _forced_break(words: list[dict], a: int, b: int) -> int:
    """Last word of the phrase starting at a when the word limit forces a split inside a..b (b = segment end)."""
    def best(candidates):
        ok = [i for i in candidates if i < b and _can_break_after(words, i)]
        for prefer in (lambda i: words[i]["text"].endswith(","),           # after a comma
                       lambda i: norm(words[i + 1]["text"]) in CONJUNCTIONS):  # before a conjunction
            hits = [i for i in ok if prefer(i)]
            if hits:
                return max(hits)
        return max(ok) if ok else None   # else at the limit (or as close to it as allowed)

    limit = a + MAX_WORDS - 1
    cut = best(range(limit - BREAK_WINDOW + 1, limit + 1))
    if cut is None:
        cut = best(range(limit + 1, a + HARD_MAX_WORDS))
    return cut if cut is not None else min(a + HARD_MAX_WORDS - 1, b - 1)


def _ends_sentence(words: list[dict], i: int) -> bool:
    return bool(SENTENCE_END.search(words[i]["text"]))


def split_phrases(words: list[dict], breaks=frozenset()) -> list[dict]:
    """Break after sentence punctuation, before a pause > PAUSE and after each word index in breaks (where the
    speaker changes: a phrase is one voice's); split longer runs at natural breaks (MAX_WORDS, up to HARD_MAX_WORDS);
    then merge phrases shorter than MIN_PHRASE_S into the same sentence."""
    segments, first = [], 0
    for i, w in enumerate(words):
        if (i == len(words) - 1 or _ends_sentence(words, i) or words[i + 1]["start"] - w["end"] > PAUSE
                or i in breaks):
            segments.append((first, i))
            first = i + 1
    spans = []
    for a, b in segments:
        while b - a + 1 > MAX_WORDS:
            cut = _forced_break(words, a, b)
            spans.append((a, cut))
            a = cut + 1
        spans.append((a, b))

    merged, carry = [], None  # carry: a short sentence-opening phrase waiting to join the next one
    for a, b in spans:
        if carry is not None:
            a, carry = carry, None
        short = words[b]["end"] - words[a]["start"] < MIN_PHRASE_S
        opens_sentence = a == 0 or _ends_sentence(words, a - 1) or a - 1 in breaks
        if short and not opens_sentence and merged:
            merged[-1] = (merged[-1][0], b)          # into the previous phrase of the same sentence
        elif short and not _ends_sentence(words, b) and b < len(words) - 1 and b not in breaks:
            carry = a                                # first of its sentence: into the next phrase
        else:
            merged.append((a, b))
    return [{"text": " ".join(x["text"] for x in words[a:b + 1]), "start": words[a]["start"], "end": words[b]["end"],
             "word_start": a, "word_end": b} for a, b in merged]


def gap_cuts(words: list[dict], quiet: list[tuple[float, float]] | None = None,
             keep_after=frozenset()) -> list[tuple[float, float]]:
    """(start, end) spans to cut: the middle of every pause > GAP_MAX, leaving GAP_KEEP (half on each side).
    quiet: measured silences of the voice. Whisper often ends a word before its sound does, so with quiet given a
    cut only takes the middle of the longest silence inside the pause: a word's tail is never cut. keep_after: word
    indices whose following pause is meant (a TTS voice's gap or @pause between two lines): never cut."""
    half, cuts = GAP_KEEP / 2, []
    for i, (a, b) in enumerate(zip(words, words[1:])):
        lo, hi = a["end"], b["start"]
        if hi - lo <= GAP_MAX or i in keep_after:
            continue
        if quiet is not None:
            spans = [(max(lo, s), min(hi, e)) for s, e in quiet if min(hi, e) > max(lo, s)]
            lo, hi = max(spans, key=lambda x: x[1] - x[0], default=(lo, lo))
            if hi - lo <= GAP_KEEP:
                continue
        cuts.append((round(lo + half, 3), round(hi - half, 3)))
    return cuts


def extend_last(words: list[dict], quiet: list[tuple[float, float]], duration: float) -> list[dict]:
    """Whisper often ends the last word before its sound does, and the story is cut TAIL_S after that end: run the
    last word on to where the voice's trailing silence starts (the end of the file when there is none)."""
    tail = min((s for s, e in quiet if e >= duration - 0.05), default=duration)
    last = words[-1]
    return [*words[:-1], {**last, "end": round(min(max(last["end"], tail), duration), 3)}]


def shift(t: float, cuts: list[tuple[float, float]]) -> float:
    """time t on the tightened voice (t is never inside a cut: cuts are in pauses)"""
    return round(t - sum(min(t, b) - a for a, b in cuts if t > a), 3)


def clamp_gaps(words: list[dict], phrases: list[dict], duration: float, quiet: list[tuple[float, float]] | None = None,
               keep_after=frozenset()):
    """-> (words, phrases, duration, cuts) retimed for the voice with every pause > GAP_MAX clamped to GAP_KEEP
    (only its measured silence, when quiet is given; never after a word in keep_after: see gap_cuts)"""
    cuts = gap_cuts(words, quiet, keep_after)
    move = lambda xs: [{**x, "start": shift(x["start"], cuts), "end": shift(x["end"], cuts)} for x in xs]  # noqa: E731
    return move(words), move(phrases), shift(duration, cuts), cuts


def fade_edges(seg, ms: float = 10):
    """seg (n, 2 float) with a short linear fade at both ends: a cut joined to other audio never clicks"""
    import numpy as np
    from .audio import SR
    n = min(int(ms / 1000 * SR), len(seg) // 2)
    if n < 2:
        return seg
    seg = seg.copy()
    ramp = np.linspace(0, 1, n, dtype=seg.dtype)[:, None]
    seg[:n] *= ramp
    seg[-n:] *= ramp[::-1]
    return seg


def quietest(x, lo: float, hi: float, win: float = 0.02) -> float:
    """time of the quietest `win` seconds of x inside [lo, hi] (the middle when it is too short): where to cut a voice"""
    import numpy as np
    from .audio import SR
    a, b, w = int(lo * SR), int(hi * SR), int(win * SR)
    if b - a <= w:
        return (lo + hi) / 2
    e = np.convolve((x[a:b] ** 2).mean(axis=1), np.ones(w), "valid")
    ties = np.flatnonzero(e <= e.min() * 1.01 + 1e-9)  # as quiet as the quietest: the one nearest the middle
    i = ties[np.abs(ties - len(e) / 2).argmin()]
    return (a + int(i) + w / 2) / SR


def tighten(voice: Path, out: Path, cuts: list[tuple[float, float]]) -> None:
    """voice with the cut spans removed -> 48 kHz 16-bit WAV (written atomically). Cut in numpy, not as one ffmpeg
    aselect expression: a long part has 100+ cuts and ffmpeg's expression parser fails on that ("Cannot allocate
    memory")."""
    import numpy as np
    from ..io import atomic_write_bytes
    from .audio import SR, decode, wav_bytes
    x = decode(voice)
    bounds = [0, *(int(t * SR) for c in cuts for t in c), len(x)]
    pieces = [x[a:b] for a, b in zip(bounds[::2], bounds[1::2])]
    atomic_write_bytes(out, wav_bytes(np.concatenate([fade_edges(p) for p in pieces]) if pieces else x))


def line_joins(part_dir: Path, n_words: int) -> tuple[frozenset, frozenset]:
    """(keep_after, breaks) as word indices: the last word of each story.md line, when voice.mp3 is the tts stage's
    (its gaps between lines are meant: kept), and the last word before each change of speaker (a phrase break). A
    recorded voice: the last word of every line is a break too (its gaps are never kept)."""
    from ..sfx import line_words  # sfx imports the stages package
    from .prep import speakers
    from .tts import MANIFEST, sha
    story = part_dir / "story.md"
    if not story.is_file():
        return frozenset(), frozenset()
    md = story.read_text(encoding="utf-8")
    spans = sorted(line_words(md).items())
    if sum(b - a + 1 for _, (a, b) in spans) != n_words:
        return frozenset(), frozenset()  # the script and story.md disagree: check-story reports it
    said = speakers(md)
    breaks = frozenset(b for (n1, (_, b)), (n2, _) in zip(spans, spans[1:]) if said.get(n1) != said.get(n2))
    ends = frozenset(b for _, (_, b) in spans[:-1])
    m = part_dir / MANIFEST
    ours = m.is_file() and json.loads(m.read_text(encoding="utf-8")).get("mp3_sha256") == sha(part_dir / "voice.mp3")
    # a recorded voice: every story.md line is also a phrase of its own, even one that stops mid-sentence ("You see, one
    # day an apple" / "fell on his head."): the line's @do / @face / @cam / @fx belong to its words, and a phrase that
    # spans two lines would only get the first line's
    return (ends, breaks) if ours else (frozenset(), breaks | ends)


def pin_to_lines(words: list[dict], part_dir: Path) -> list[dict]:
    """voice.mp3 made by the tts stage: each word lies inside its own line's clip (voice-tts.json), and a silent line's
    word is spread over its silence. Whisper hears nothing (or garbage) in a silent line and would pull the words
    around it out of place, and @sfx times come from these words. Any other voice: the words as they are."""
    from ..sfx import line_words, spoken  # sfx imports the stages package
    from ..tts import is_silent
    from .tts import MANIFEST, sha
    m, story = part_dir / MANIFEST, part_dir / "story.md"
    if not (m.is_file() and story.is_file()):
        return words
    made = json.loads(m.read_text(encoding="utf-8"))
    if made.get("mp3_sha256") != sha(part_dir / "voice.mp3"):
        return words
    spans = line_words(story.read_text(encoding="utf-8"))
    if sum(b - a + 1 for a, b in spans.values()) != len(words):
        return words
    out = list(words)
    # the manifest's line numbers are from when the voice was made: directives added to story.md since shift them.
    # Pair its clips with the spoken lines in order, and only when every spoken line still says what was voiced.
    rows, now = made["lines"], sorted(spans)
    md = story.read_text(encoding="utf-8").replace(chr(13) + chr(10), chr(10)).split(chr(10))
    if len(rows) != len(now) or any(not is_silent(r["text"]) and spoken(md[n - 1]).strip() != r["text"].strip()
                                    for r, n in zip(rows, now)):
        return words  # story.md was edited since the voice: the clips no longer fit it (tts stage: run again)
    for ln, line_no in zip(rows, now):
        a, b = spans[line_no]
        lo, hi, n = ln["start"], ln["end"], b - a + 1
        for k, i in enumerate(range(a, b + 1)):
            if is_silent(ln["text"]):
                s0, e0 = lo + k * (hi - lo) / n, lo + (k + 1) * (hi - lo) / n
            else:
                s0 = min(max(out[i]["start"], lo), hi)
                e0 = min(max(out[i]["end"], s0), hi)
            out[i] = {**out[i], "start": round(s0, 3), "end": round(e0, 3)}
    return out


def line_marks(part_dir: Path, words: list[dict], phrases: list[dict], duration: float):
    """A recorded voice: story.md's @pace / @pause before a line, applied to voice-tight.wav. The voice is cut into its
    narration lines at the middle of the gap between them; a line with a @pace is stretched (pitch kept), a @pause adds
    that much silence before it. Words and phrases are retimed to match. A TTS voice makes these itself (tts stage).
    -> (words, phrases, duration), unchanged without marks or when story.md and the script disagree."""
    import bisect
    import numpy as np
    from ..io import atomic_write_bytes
    from ..sfx import line_words
    from .audio import SR, decode, wav_bytes
    story = part_dir / "story.md"
    if not story.is_file():
        return words, phrases, duration
    md = story.read_text(encoding="utf-8")
    marks = {n: m for n, m in voice_marks(md).items() if m.get("pace", 1.0) != 1.0 or m.get("pause")}
    spans = sorted(line_words(md).items())
    if not marks or sum(b - a + 1 for _, (a, b) in spans) != len(words):
        return words, phrases, duration
    x = decode(part_dir / VOICE)
    total = len(x) / SR
    edges = [0.0]
    for (_, (_, pb)), (_, (na, _)) in zip(spans, spans[1:]):
        lo, hi = words[pb]["end"], words[na]["start"]
        edges.append(max(edges[-1], min(total, quietest(x, lo, hi) if hi > lo else (lo + hi) / 2)))
    edges.append(total)
    out, rows, cursor = [], [], 0.0  # rows: (old start, old end, new start, new length)
    tmp, stretched = part_dir / "line-pace.tmp.wav", part_dir / "line-pace.out.wav"
    try:
        for (no, _), s, e in zip(spans, edges, edges[1:]):
            m = marks.get(no, {})
            if m.get("pause"):
                out.append(np.zeros((int(m["pause"] * SR), 2), dtype=x.dtype))
                cursor += int(m["pause"] * SR) / SR
            seg = x[int(s * SR):int(e * SR)]
            if m.get("pace", 1.0) != 1.0 and len(seg):
                atomic_write_bytes(tmp, wav_bytes(seg))
                ff.run("ffmpeg", "-v", "error", "-y", "-i", tmp, "-filter:a", f"atempo={m['pace']}", stretched,
                       fail="ffmpeg could not change a line's pace")
                seg = decode(stretched)
            seg = fade_edges(seg)
            out.append(seg)
            rows.append((s, e, cursor, len(seg) / SR))
            cursor += len(seg) / SR
    finally:
        tmp.unlink(missing_ok=True)
        stretched.unlink(missing_ok=True)
    atomic_write_bytes(part_dir / VOICE, wav_bytes(np.concatenate(out)))
    starts = [r[0] for r in rows]

    def at(t: float) -> float:
        s, e, n0, ln = rows[max(0, bisect.bisect_right(starts, t) - 1)]
        return round(n0 + (min(max(t, s), e) - s) * (ln / (e - s) if e > s else 1), 3)
    move = lambda xs: [{**v, "start": at(v["start"]), "end": at(v["end"])} for v in xs]  # noqa: E731
    print(f"line pace / pause marks applied: {len(marks)} lines, {duration:.1f} s -> {cursor:.1f} s")
    return move(words), move(phrases), round(cursor, 3)


def run(part_dir: Path) -> None:
    voice, script = part_dir / "voice.mp3", part_dir / "script-for-tts.txt"
    if not voice.exists():
        raise StageError("voice.mp3 not found")
    if not script.exists():
        raise StageError("script-for-tts.txt not found (run prep)")
    script_words = script.read_text(encoding="utf-8").split()
    if not script_words:
        raise StageError("script-for-tts.txt is empty")

    slow = None
    speed = voice_speed((part_dir / "story.md").read_text(encoding="utf-8")) if (part_dir / "story.md").exists() else 1.0
    if speed != 1.0 and not is_tts(part_dir):  # a recorded voice: stretched here, pitch kept (a TTS voice is made at that speed)
        slow = part_dir / "voice-speed.tmp.wav"
        ff.run("ffmpeg", "-v", "error", "-y", "-i", voice, "-filter:a", f"atempo={speed}", slow, fail="ffmpeg could not change the voice speed")
        voice = slow
    try:
        _run(part_dir, voice, script_words)
    finally:
        if slow:
            slow.unlink(missing_ok=True)


def _run(part_dir: Path, voice: Path, script_words: list[str]) -> None:
    heard, duration = transcribe(voice)
    words, matched = align(script_words, heard, duration)
    words = pin_to_lines(words, part_dir)
    story = part_dir / "story.md"
    if story.exists():  # voice.pronunciations: the voice says the respelling, captions show story.md's word
        words = caption_words(words, clean_markdown(strip_directives(story.read_text(encoding="utf-8"))).split())
    quiet = silences(voice, duration, min_len=GAP_KEEP)
    words = extend_last(words, quiet, duration)
    keep_after, breaks = line_joins(part_dir, len(words))
    phrases = split_phrases(words, breaks)  # on the real pauses: clamped ones would no longer end a phrase
    words, phrases, duration, cuts = clamp_gaps(words, phrases, round(duration, 3), quiet, keep_after)
    tighten(voice, part_dir / VOICE, cuts)
    if not is_tts(part_dir):  # a recorded voice: @pace / @pause per line (a TTS voice has them already)
        words, phrases, duration = line_marks(part_dir, words, phrases, duration)
    model = PhrasesModel(duration=duration, words=words, phrases=phrases)  # validates times
    atomic_write_json(part_dir / "phrases.json", model.model_dump(mode="json"))
    print(f"pauses clamped: {len(cuts)}, {sum(b - a for a, b in cuts):.1f} s cut")

    rate = matched / len(script_words)
    print(f"words: {len(words)}, match rate: {rate:.0%}, phrases: {len(phrases)}")
    if rate < MIN_MATCH:
        print(f"warning: only {rate:.0%} of script words heard (< {MIN_MATCH:.0%}); voice may not match script")
