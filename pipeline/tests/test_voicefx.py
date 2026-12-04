"""The "In This Town" voice effect (voicefx.py) on a real ffmpeg run; skipped without the rubberband filter."""
import importlib.util
import math
import shutil
import struct
import subprocess
import wave

import pytest

from pipeline.scribble import voicefx
from pipeline.tests.test_tts import server  # noqa: F401 (fixture)
from pipeline.scribble.schemas import TtsVoice, VoiceFx

HAS = shutil.which("ffmpeg") and b"rubberband" in subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True).stdout


def tone(path, hz=130, secs=1.0, amp=0.6):
    n = int(24000 * secs)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(24000)
        w.writeframes(b"".join(struct.pack("<h", int(32767 * amp * math.sin(2 * math.pi * hz * i / 24000))) for i in range(n)))


def info(path):
    with wave.open(str(path)) as w:
        raw = w.readframes(w.getnframes())
        return w.getframerate(), w.getnchannels(), w.getnframes() / w.getframerate(), max(abs(v) for v in struct.unpack(f"<{len(raw) // 2}h", raw))


def test_off_means_the_raw_clip(tmp_path):
    raw = tmp_path / "a.wav"
    assert voicefx.process(raw, None, tmp_path) == raw
    assert voicefx.process(raw, VoiceFx(enabled=False), tmp_path) == raw


def test_fx_is_left_out_of_a_plain_voice():
    assert "fx" not in TtsVoice(id="am_adam").model_dump(mode="json")
    assert TtsVoice(id="am_adam", fx=VoiceFx()).model_dump(mode="json")["fx"]["pitch"] == -1.5


@pytest.mark.skipif(not HAS, reason="ffmpeg with rubberband not found")
def test_slower_same_format_no_clipping_cached(tmp_path):
    raw = tmp_path / "a.wav"
    tone(raw, amp=0.95)
    out = voicefx.process(raw, VoiceFx(), tmp_path)
    rate, ch, secs, peak = info(out)
    assert (rate, ch) == (24000, 1)
    assert 1.0 / 0.94 * 0.95 < secs < 1.0 / 0.94 * 1.08  # 0.94x tempo: about 6 % longer
    assert peak < 32767 * 0.92  # limited, never clipped
    assert voicefx.process(raw, VoiceFx(), tmp_path) == out  # the cache, not a second run
    assert voicefx.process(raw, VoiceFx(pitch=-3), tmp_path) != out  # other settings, other clip


# --- in_this_town_deadpan (apply_voice_preset) ---

SAMPLE_TEXT = ("In this town everyone goes out to party on Friday night except me because I stay inside and practice "
               "my dribbling. Huss. Huss. Huss.")  # what the TTS clip would say; the tests use a synthetic stand-in
HAS_PRAAT = importlib.util.find_spec("parselmouth") is not None
needs = pytest.mark.skipif(not (HAS and HAS_PRAAT), reason="ffmpeg with rubberband and praat-parselmouth needed")


def speechlike(path, gap=0.6):
    """two voiced bursts (gliding 120-160 Hz, with harmonics) around a silent gap: stands in for a spoken line"""
    n, ph, out = 24000, 0.0, []
    for part in (0, 1):
        for i in range(int(24000 * 1.0)):
            hz = 120 + 40 * math.sin(2 * math.pi * 1.5 * i / n)
            ph += 2 * math.pi * hz / n
            out.append(int(32767 * 0.5 * (math.sin(ph) + 0.5 * math.sin(2 * ph) + 0.25 * math.sin(3 * ph)) / 1.75))
        if part == 0:
            out += [0] * int(24000 * gap)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(24000)
        w.writeframes(struct.pack(f"<{len(out)}h", *out))


def test_preset_values():
    p = voicefx.PRESETS["in_this_town_deadpan"]
    assert p["name"] == "In This Town (Deadpan Meme Narration)"
    assert (p["speed_rate"], p["max_pause_ms"], p["silence_thresh_db"], p["pitch_shift_semitones"]) == (1.18, 300, -38, -1.0)
    assert (p["pitch_flatten_factor"], p["highpass_hz"]) == (0.55, 90)
    assert (p["presence_boost_hz"], p["presence_boost_db"], p["target_lufs"]) == (2800, 3.0, -15.7)
    assert VoiceFx(preset="in_this_town_deadpan").preset == "in_this_town_deadpan"
    assert "loudnorm=I=-15.7" in voicefx.loudnorm([VoiceFx(preset="in_this_town_deadpan")])


@needs
def test_deadpan_shorter_same_format(tmp_path):
    raw = tmp_path / "in.wav"
    speechlike(raw)
    out = voicefx.apply_voice_preset(raw, "in_this_town_deadpan", tmp_path / "out.wav")
    rate, ch, secs, peak = info(out)
    assert out.stat().st_size > 0
    assert (rate, ch) == (24000, 1)
    assert secs < info(raw)[2] / 1.18 * 1.05  # the 0.6 s gap cut to 0.3 s and 1.18x faster: shorter than 2.6 s
    assert secs < 2.1 and peak < 32767


@needs
def test_deadpan_through_process_and_sfx_tail(tmp_path):
    raw, sfx = tmp_path / "in.wav", tmp_path / "huss.wav"
    speechlike(raw)
    tone(sfx, hz=900, secs=0.1, amp=0.3)
    fx = VoiceFx(preset="in_this_town_deadpan")
    plain = voicefx.process(raw, fx, tmp_path)
    assert voicefx.process(raw, fx, tmp_path) == plain  # cached
    tail = voicefx.apply_voice_preset(raw, "in_this_town_deadpan", tmp_path / "tail.wav", append_sfx_path=sfx)
    assert info(tail)[2] > info(plain)[2] + 3 * 60 / 142 * 0.8  # three beats of 60/142 s appended


def test_unknown_preset(tmp_path):
    with pytest.raises(ValueError):
        voicefx.apply_voice_preset(tmp_path / "a.wav", "nope", tmp_path / "b.wav")


def test_library_preset_overrides_and_keys_the_cache(tmp_path):
    from pipeline.scribble import io
    from pipeline.scribble.schemas import VoicePreset
    lib = tmp_path / "lib"
    assert voicefx.preset_of(lib, "mine") is None and voicefx.preset_of(lib, "in_this_town_deadpan")["speed_rate"] == 1.18
    io.save_voice_preset(lib, VoicePreset(id="mine", name="Mine", speed_rate=1.3))
    assert voicefx.preset_of(lib, "mine")["speed_rate"] == 1.3
    io.save_voice_preset(lib, VoicePreset(id="in_this_town_deadpan", name="Mine", speed_rate=1.1))  # the library wins
    assert voicefx.preset_of(lib, "in_this_town_deadpan")["speed_rate"] == 1.1
    assert "I=-14.0" in voicefx.loudnorm([VoiceFx(preset="mine")], lib)
    with pytest.raises(Exception, match="unknown voice preset"):
        voicefx.process(tmp_path / "a.wav", VoiceFx(preset="nope"), tmp_path, lib)


@needs
def test_draft_settings_make_a_new_clip(tmp_path):
    raw = tmp_path / "in.wav"
    speechlike(raw)
    fx, mine = VoiceFx(preset="in_this_town_deadpan"), dict(voicefx.PRESETS["in_this_town_deadpan"])
    saved = voicefx.process(raw, fx, tmp_path)
    draft = voicefx.process(raw, fx, tmp_path, draft={**mine, "speed_rate": 1.5})
    assert draft != saved and info(draft)[2] < info(saved)[2]  # the unsaved settings are what is heard
    assert voicefx.process(raw, fx, tmp_path, draft={**mine, "speed_rate": 1.5}) == draft  # the same draft: cached


def test_preview_voice_is_no_effect_setting(tmp_path):
    from pipeline.scribble import io
    from pipeline.scribble.schemas import VoicePreset
    io.save_voice_preset(tmp_path / "lib", VoicePreset(id="mine", name="Mine", voice="am_puck"))
    assert io.load_voice_presets(tmp_path / "lib").voice_presets[0].voice == "am_puck"
    assert "voice" not in voicefx.preset_of(tmp_path / "lib", "mine")  # so changing it does not make voices stale


def test_voice_test_command_speaks_with_the_chosen_voice(tmp_path, server):  # noqa: F811
    import argparse
    from pipeline.scribble import cli, db
    lib, (url, _) = tmp_path / "lib", server
    db.put_settings(lib, {"tts_url": url})
    args = argparse.Namespace(library=str(lib), preset="off", voice="am_adam", speed=1.0, text="Hello there.", out=str(tmp_path / "o.wav"))
    assert cli.cmd_voice_test(args) == 0
    assert info(tmp_path / "o.wav")[2] > 0
