"""recording: the word judge, the take report, the cleaner and the compile, on synthetic voices (no browser, no Whisper)."""

import json

import numpy as np
import pytest

from pipeline.scribble import recording as rec
from pipeline.scribble.stages import tts as tts_stage
from pipeline.scribble.stages.runner import StageError
from pipeline.tests.helpers import new_part

SR = rec.SR
STORY = "# The ocean war\nThe emperor marched to the sea.\n@cam wide\n!! And the ocean did not notice.\n"
SCRIPT = "The emperor marched to the sea.\n\nAnd the ocean did not notice.\n"


def voice(seconds=2.0, vibrato=0.0, amp=0.2):
    """a voiced stand-in: four harmonics of ~120 Hz with a slow intonation and a vibrato (semitones, 6 Hz), room tone
    around it"""
    n = round(SR * seconds)
    t = np.arange(n) / SR
    f0 = 120 * 2 ** ((0.8 * np.sin(2 * np.pi * 0.5 * t) + vibrato * np.sin(2 * np.pi * 6 * t)) / 12)
    ph = 2 * np.pi * np.cumsum(f0) / SR
    x = amp * sum(np.sin(k * ph) / k for k in range(1, 5)) / 2
    pad = np.zeros(round(SR * 0.5))
    return np.concatenate([pad, x, pad]).astype(np.float32) + np.random.default_rng(1).normal(0, 0.0005, n + len(pad) * 2).astype(np.float32)


def test_judge_words():
    heard = [("the", 0, 1), ("emperor", 1, 2), ("marched", 2, 3), ("to", 3, 4), ("sea", 4, 5)]
    got = rec.judge_words("The emperor marched to the sea.".split(), heard)
    assert [w["state"] for w in got] == ["ok", "ok", "ok", "ok", "missed", "ok"]
    got = rec.judge_words(["Napoleon", "marched"], [("napoleons", 0, 1), ("walked", 1, 2)])
    assert [w["state"] for w in got] == ["ok", "wrong"]  # a near spelling counts as said, another word does not


def level(r, id_):
    return next(c["level"] for c in r["checks"] if c["id"] == id_)


def test_report_flags_clipping_crackle_noise_and_tremor():
    x = voice()
    ok = rec.report(x, ["a"], None)
    assert [level(ok, i) for i in ("clip", "quiet", "noise", "crackle")] == [0, 0, 0, 0]
    loud = rec.report(np.clip(x * 8, -1, 1), ["a"], None)
    assert level(loud, "clip") == 2 and loud["tip"] == rec.TIPS["clip"]
    spiky = x.copy()
    spiky[::SR // 20 + 7] = 0.9  # a click every 50 ms
    assert level(rec.report(spiky, ["a"], None), "crackle") == 2
    assert level(rec.report(x * 0.002, ["a"], None), "quiet") == 1
    steady, shaky = rec.tremor(x)[0], rec.tremor(voice(vibrato=2.0))[0]
    assert shaky > steady
    assert level(rec.report(voice(vibrato=2.0), ["a"], None), "shaky") >= level(ok, "shaky")


def test_report_names_the_wrong_word():
    r = rec.report(voice(), ["The", "ocean"], [("the", 0, 1), ("sea", 1, 2), ("x", 2, 3)])
    assert [w["state"] for w in r["words"]] == ["ok", "wrong"] and "ocean" in r["tip"]


def test_clean_takes_the_wobble_out(tmp_path):
    src, out = tmp_path / "in.wav", tmp_path / "out.wav"
    rec._wav(voice(3.0, vibrato=2.0), src)
    rec.clean(src, out, "strong")
    assert tmp_path.joinpath("out.wav").is_file()
    assert abs(len(rec.decode(out)) - len(rec.decode(src))) < SR * 0.1
    assert rec.tremor(rec.decode(out))[0] < rec.tremor(rec.decode(src))[0]


@pytest.fixture
def part(tmp_path):
    p = new_part(tmp_path)
    (p / "story.md").write_text(STORY, encoding="utf-8")
    (p / "script-for-tts.txt").write_text(SCRIPT, encoding="utf-8")
    return p


def take(p, line, text, approve=True):
    rec.folder(p).mkdir(exist_ok=True)
    rec._wav(voice(1.5), rec.take_path(p, line))
    s = rec.load_state(p)
    s["lines"][str(line)] = {"sha": rec.sha(text), "status": "approved" if approve else "taken", "duration": 1.5}
    rec.save_state(p, s)


def test_status_and_compile_refuse_until_every_line_is_approved(part):
    assert [r["status"] for r in rec.status(part)] == ["none", "none"]
    take(part, 2, "The emperor marched to the sea.")
    take(part, 4, "And the ocean did not notice.", approve=False)
    assert [r["status"] for r in rec.status(part)] == ["approved", "taken"]
    with pytest.raises(StageError, match="not approved.*4"):
        rec.compile(part)
    s = rec.load_state(part)
    s["lines"]["2"]["sha"] = rec.sha("an older line")
    rec.save_state(part, s)
    assert rec.status(part)[0]["status"] == "changed"  # the words changed since the take


def test_compile_joins_the_lines_and_tts_never_overwrites_it(part):
    take(part, 2, "The emperor marched to the sea.")
    take(part, 4, "And the ocean did not notice.")
    rec.compile(part, progress=lambda m: None)
    m = json.loads((part / tts_stage.MANIFEST).read_text(encoding="utf-8"))
    assert m["source"] == "recorded" and m["mp3_sha256"] == tts_stage.sha(part / "voice.mp3")
    (a, b) = m["lines"]
    assert [a["line"], b["line"]] == [2, 4] and a["end"] <= b["start"] and b["end"] > 2.5
    from pipeline.scribble.io import load_part, save_part
    mod = load_part(part / "part.json")
    mod.voice_source = "tts"
    save_part(part / "part.json", mod)
    before = (part / "voice.mp3").read_bytes()
    with pytest.raises(StageError, match="recorded narration"):
        tts_stage.run(part)
    assert (part / "voice.mp3").read_bytes() == before and not (part / tts_stage.RECORDED).exists()
