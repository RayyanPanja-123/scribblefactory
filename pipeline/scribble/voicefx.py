"""Voice effect on TTS clips (schemas VoiceFx, preset "In This Town": calm, low, warm, deadpan narration).

One ffmpeg filter chain per clip, run after the TTS server's WAV and before the clips are stitched, so the stitched
voice, its clip times (voice-tts.json) and every later stage already see the processed length:
  rubberband   pitch down and tempo down, formant preserved (the voice stays the same person)
  equalizer    lower-mid warmth;  treble  softer top end
  acompressor  gentle compression;  asoftclip  very light tanh saturation;  alimiter  no clipping
Loudness is levelled once over the whole voice by the tts stage (a 2 s clip is too short to measure).
Processed clips are cached in <library>/_tts-cache/fx/<sha256 of clip + settings>.wav."""

import hashlib
import json
import os
import tempfile
from pathlib import Path

from . import ff
from .schemas import VoiceFx

CHAIN_VERSION = 2       # bump when the chain below changes: every processed clip is made again
WARM_HZ, WARM_DB = 200, 5.0   # warmth 1.0 at full intensity: this much lower-mid boost
HIGH_HZ, HIGH_DB = 5000, 6.0  # ...and this much cut above HIGH_HZ
RATIO, THRESHOLD, MAKEUP = 3.0, 0.1, 1.5  # compressor at full intensity (threshold is linear: -20 dB)
DRIVE = 0.3             # saturation drive added at full intensity
LIMIT = 0.89            # about -1 dBFS
LOUDNORM = "loudnorm=I=-18:TP=-2:LRA=7"  # the whole voice, once: consistent loudness
SAMPLE_RATE = 24000

# Data-driven presets for the DSP chain in apply_voice_preset(): a new style is a new entry here (plus its id in the
# schemas VoiceFx.preset literal), no code change. No formant shift: the 2.8 kHz presence boost is the "or" alternative
# (ffmpeg's rubberband cannot shift formants alone). Presets of the library (voice_presets catalog) override these.
PRESETS = {
    "in_this_town_deadpan": {
        "name": "In This Town (Deadpan Meme Narration)",
        "compressor": {"threshold_db": -18.0, "ratio": 4.0, "attack_ms": 5.0, "release_ms": 50.0},
        "silence_thresh_db": -38, "silence_min_ms": 100, "max_pause_ms": 300,
        "pitch_flatten_factor": 0.55, "pitch_shift_semitones": -1.0,
        "highpass_hz": 90, "presence_boost_hz": 2800, "presence_boost_db": 3.0,
        "speed_rate": 1.18, "target_lufs": -15.7, "true_peak_db": -2.5,
        "sfx_loop_bpm": 142, "sfx_repeats": 3,
    },
}


def active(fx: VoiceFx | None) -> bool:
    return fx is not None and fx.enabled


def chain(fx: VoiceFx) -> str:
    """the ffmpeg -af string for these settings"""
    k = fx.intensity
    f = []
    pitch, tempo = 2 ** (fx.pitch * k / 12), fx.speed
    if abs(pitch - 1) > 1e-4 or abs(tempo - 1) > 1e-4:
        f.append(f"rubberband=tempo={tempo:.4f}:pitch={pitch:.4f}:formant=preserved:pitchq=quality")
    warm, soft = WARM_DB * fx.warmth * k, HIGH_DB * fx.warmth * k
    if warm > 0.05:
        f += [f"equalizer=f={WARM_HZ}:t=q:w=0.9:g={warm:.2f}", f"treble=g=-{soft:.2f}:f={HIGH_HZ}"]
    if k > 0:
        f += [f"acompressor=threshold={THRESHOLD}:ratio={1 + (RATIO - 1) * k:.2f}:attack=20:release=200:makeup={MAKEUP}"]
        d = 1 + DRIVE * k
        f += [f"volume={d:.3f}", "asoftclip=type=tanh", f"volume={1 / d:.3f}"]
    f += [f"alimiter=limit={LIMIT}:level=false", f"aresample={SAMPLE_RATE}"]
    return ",".join(f)


def preset_of(library, preset_id: str) -> dict | None:
    """the settings of this preset id: the library's voice preset, else the built-in; None for the legacy in_this_town"""
    if library is not None:
        from .io import load_voice_presets  # io imports the stages: late
        for p in load_voice_presets(library).voice_presets:
            if p.id == preset_id:
                return p.model_dump(mode="json", exclude={"id", "voice"})  # the preview voice is no setting of the effect
    return PRESETS.get(preset_id)


def loudnorm(fxs, library=None) -> str:
    """the whole-voice loudness pass of the tts stage: the preset's own target when a preset voice is in use"""
    p = next((preset_of(library, f.preset) for f in fxs if f and preset_of(library, f.preset)), None)
    return f"loudnorm=I={p['target_lufs']}:TP={p['true_peak_db']}:LRA=7" if p else LOUDNORM


def flatten_pitch(src: Path, dst: Path, factor: float) -> None:
    """pull the F0 contour `factor` (0..1) of the way to the speaker's median F0 (Praat overlap-add resynthesis)"""
    import parselmouth
    from parselmouth.praat import call
    snd = parselmouth.Sound(str(src))
    median = call(snd.to_pitch(), "Get quantile", 0, 0, 0.5, "Hertz")
    if median != median:  # NaN: nothing voiced, nothing to flatten
        snd.save(str(dst), "WAV")
        return
    manip = call(snd, "To Manipulation", 0.01, 75, 500)
    tier = call(manip, "Extract pitch tier")
    for i in range(call(tier, "Get number of points"), 0, -1):
        t, f = call(tier, "Get time from index", i), call(tier, "Get value at index", i)
        call(tier, "Remove point", i)
        call(tier, "Add point", t, f + (median - f) * factor)
    call([manip, tier], "Replace pitch tier")
    call(manip, "Get resynthesis (overlap-add)").save(str(dst), "WAV")


def apply_voice_preset(input_audio_path, preset_id: str, output_audio_path, append_sfx_path=None,
                       sfx_loop_bpm: float | None = None, library=None, preset: dict | None = None) -> Path:
    """a WAV through a PRESETS entry: compress, clamp pauses, flatten + shift pitch, EQ, time-stretch, optional SFX
    tail (repeated every 60/bpm s), then loudness. Output is a 24 kHz mono WAV."""
    if not (p := preset or preset_of(library, preset_id)):
        raise ValueError(f"unknown voice preset {preset_id!r}")
    out = Path(output_audio_path)
    c = p["compressor"]
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        a, b = Path(d) / "a.wav", Path(d) / "b.wav"
        ff.run("ffmpeg", "-v", "error", "-y", "-i", input_audio_path, "-af",
               f"acompressor=threshold={10 ** (c['threshold_db'] / 20):.5f}:ratio={c['ratio']}:attack={c['attack_ms']}"
               f":release={c['release_ms']},silenceremove=stop_periods=-1:stop_duration={p['silence_min_ms'] / 1000}"
               f":stop_threshold={p['silence_thresh_db']}dB:stop_silence={p['max_pause_ms'] / 1000}",
               "-ac", "1", "-ar", SAMPLE_RATE, "-c:a", "pcm_s16le", a, fail="the voice effect failed (compress/pauses)")
        flatten_pitch(a, b, p["pitch_flatten_factor"])
        post = (f"highpass=f={p['highpass_hz']},equalizer=f={p['presence_boost_hz']}:t=q:w=1:g={p['presence_boost_db']},"
                f"rubberband=tempo={p['speed_rate']}:pitch={2 ** (p['pitch_shift_semitones'] / 12):.4f}"
                f":formant=preserved:pitchq=quality")
        tail = (f"loudnorm=I={p['target_lufs']}:TP={p['true_peak_db']}:LRA=7,alimiter=limit=0.89:level=false,"
                f"aresample={SAMPLE_RATE}")
        args = ["-i", b]
        if append_sfx_path:
            gap = 60 / (sfx_loop_bpm or p["sfx_loop_bpm"])  # one beat per hit
            n = p["sfx_repeats"]
            args += ["-i", append_sfx_path, "-filter_complex",
                     f"[0:a]{post}[v];[1:a]aresample={SAMPLE_RATE},aformat=channel_layouts=mono,apad=whole_dur={gap:.4f},"
                     f"atrim=0:{gap:.4f},aloop=loop={n - 1}:size={int(gap * SAMPLE_RATE)}[s];"
                     f"[v][s]concat=n=2:v=0:a=1,{tail}"]
        else:
            args += ["-af", f"{post},{tail}"]
        tmp = out.with_suffix(".tmp.wav")
        try:
            ff.run("ffmpeg", "-v", "error", "-y", *args, "-ac", "1", "-ar", SAMPLE_RATE, "-c:a", "pcm_s16le", tmp,
                   fail="the voice effect failed (needs ffmpeg with the rubberband filter)")
            os.replace(tmp, out)
        finally:
            tmp.unlink(missing_ok=True)
    return out


def process(raw: Path, fx: VoiceFx | None, cache: Path, library=None, draft: dict | None = None) -> Path:
    """raw (a 24 kHz mono WAV) through the effect; raw itself when there is none. Cached, written whole."""
    if not active(fx):
        return raw
    preset = draft or preset_of(library, fx.preset)  # draft: unsaved settings (the editor's preview); its settings are in the key: editing a preset makes new clips
    key = hashlib.sha256(json.dumps([raw.stem, fx.model_dump(mode="json"), CHAIN_VERSION, preset]).encode()).hexdigest()
    out = cache / "fx" / f"{key}.wav"
    if out.is_file():
        return out
    if preset:
        return apply_voice_preset(raw, fx.preset, out, library=library, preset=preset)
    if fx.preset != "in_this_town":
        raise ff.StageError(f"unknown voice preset {fx.preset!r}")
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp.wav")
    try:
        ff.run("ffmpeg", "-v", "error", "-y", "-i", raw, "-af", chain(fx), "-ac", "1", "-ar", SAMPLE_RATE,
               "-c:a", "pcm_s16le", tmp, fail="the voice effect failed (needs ffmpeg with the rubberband filter)")
        os.replace(tmp, out)
    finally:
        tmp.unlink(missing_ok=True)
    return out
