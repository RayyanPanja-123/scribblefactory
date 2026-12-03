import json
import shutil
import subprocess

import pytest

from pipeline.scribble import sfx
from pipeline.scribble.stages.runner import StageError
from pipeline.scribble.storycheck import check_story
from pipeline.tests.test_storycheck import setup

ENTRIES = {e.id: e for e in sfx.load_sfx("/nonexistent").sfx}  # the seed


def test_seed_registry():
    assert len(ENTRIES) == 14
    assert ENTRIES["riser"].anchor == ENTRIES["metallic_riser"].anchor == "end_on_line"
    assert ENTRIES["camera_flash"].file == "Camera Flash.mp3" and ENTRIES["camera_flash"].anchor == "start"


def test_parse_directive():
    assert sfx.parse_sfx("riser", 3) == ("riser", None)
    assert sfx.parse_sfx("pop 0.5", 3, ENTRIES) == ("pop", 0.5)
    for bad in ("", "pop loud", "pop 1.5", "pop 0.5 x"):
        with pytest.raises(StageError, match="line 3: @sfx: expected"):
            sfx.parse_sfx(bad, 3)
    with pytest.raises(StageError, match="line 7: @sfx: unknown sound 'boing'"):
        sfx.parse_sfx("boing", 7, ENTRIES)


MD = """# T

@set office
@sfx fahhh
@fx shake
Bob found gold.
Amy laughed.
@sfx riser 0.4
!! It was fake.
"""


def test_directives_belong_to_next_line():
    assert sfx.directives(MD) == [(4, "fahhh", None, 6), (8, "riser", 0.4, 9)]
    assert sfx.directives("Hi.\n@sfx pop\n") == [(2, "pop", None, None)]


def test_line_times_from_phrases():
    words = [{"start": s, "end": round(s + 0.2, 2)} for s in (0.0, 0.3, 0.6, 1.0, 1.4, 2.0, 2.3, 2.6)]  # Bob found gold. Amy laughed. It was fake.
    assert sfx.line_times(MD, words) == {6: (0.0, 0.8), 7: (1.0, 1.6), 9: (2.0, 2.8)}
    assert sfx.line_times(MD, words[:-1]) is None  # stale timing


def test_anchor_timing():
    line = (5.0, 7.5)
    assert sfx.play_at("start", line, 2.0) == (5.0, 0.0)
    assert sfx.play_at("end_on_line", line, 2.0) == (3.0, 0.0)  # ends exactly at the line start
    assert sfx.play_at("after_line", line, 2.0) == (7.5, 0.0)  # once the line has been said
    assert sfx.play_at("end_on_line", (1.0, 2.0), 2.5) == (0.0, 1.5)  # pre-roll before 0 s loses its head
    assert ENTRIES["fahhh"].anchor == "after_line"


STORY = """# T

@set office
Bob counted the money.
@set street
@fx lightning
Amy ran outside.
Bob followed.
Amy stopped.
!! Bob was a traitor all along.
"""


def starts_every(md, step):
    return {no: (i * step, i * step + step / 2) for i, no in enumerate(sorted(sfx.line_words(md)))}


def test_suggestion_rules():
    got = sfx.suggest(STORY, ENTRIES, starts_every(STORY, 3.0), first_part=True)
    # camera_flash (set change) would start with the lightning's bass_impact on line 7: within 1.5 s, so dropped
    # fahhh plays after its line, so the same line's start still has room for money
    assert [(s["line"], s["id"]) for s in got] == [(4, "money"), (4, "fahhh"), (7, "bass_impact"), (10, "riser"), (10, "among_us")]
    calm = STORY.replace("@fx lightning\n", "")
    got = sfx.suggest(calm, ENTRIES, starts_every(calm, 3.0), first_part=True)
    assert (6, "camera_flash") in [(s["line"], s["id"]) for s in got]
    assert all(s["text"] for s in got)
    # not part 1: no hook; the money line gets money instead
    got = sfx.suggest(STORY, ENTRIES, starts_every(STORY, 3.0))
    assert (4, "money") in [(s["line"], s["id"]) for s in got] and "fahhh" not in [s["id"] for s in got]


def test_suggestion_limit_spacing_and_rejections():
    # lines 0.5 s apart: the riser (2 s pre-roll) and the twist hit are the only ones far enough apart
    got = sfx.suggest(STORY, ENTRIES, starts_every(STORY, 0.5), first_part=True)
    ats = sorted(s["at"] for s in got)
    assert all(b - a >= sfx.MIN_GAP_S for a, b in zip(ats, ats[1:]))
    # written ones count toward the limit of 5
    written = STORY.replace("Bob followed.", "@sfx pop\nBob followed.").replace("Amy stopped.", "@sfx click\n@sfx wrong\n@sfx core\nAmy stopped.")
    assert len(sfx.suggest(written, ENTRIES, starts_every(written, 3.0), first_part=True)) == 1
    # a line that already has an sfx gets none; rejected ones never come back
    got = sfx.suggest(STORY, ENTRIES, starts_every(STORY, 3.0), first_part=True, rejected={"fahhh|Bob counted the money."})
    assert "fahhh" not in [s["id"] for s in got]


def test_insert():
    out = sfx.insert(STORY, 8, "Bob followed.", "pop")
    assert out.split("\n")[7:9] == ["@sfx pop", "Bob followed."]
    with pytest.raises(ValueError, match="changed"):
        sfx.insert(STORY, 8, "Amy stopped.", "pop")


def test_mix_cmd():
    clips = [{"path": "a.mp3", "delay": 1.25, "trim": 0.0, "gain": 0.5},
             {"path": "b.mp3", "delay": 0.0, "trim": 0.4, "gain": 1.0}]
    cmd = sfx.mix_cmd(clips, "voice.wav", "out.wav")
    assert cmd[cmd.index("-i") + 1] == "voice.wav" and cmd[-1] == "out.wav"
    graph = cmd[cmd.index("-filter_complex") + 1]
    assert "[1:a]asetpts" in graph and "volume=0.5000,adelay=1250|1250[s1]" in graph
    assert "[2:a]atrim=start=0.400," in graph and "adelay=0|0[s2]" in graph
    assert "[s1][s2]amix=inputs=2:normalize=0" in graph
    assert "[sfx][key]sidechaincompress" in graph and cmd[cmd.index("-map") + 1] == "[out]"
    one = sfx.mix_cmd(clips[:1], "v.wav", "o.wav")
    assert "[s1]anull[sfx]" in one[one.index("-filter_complex") + 1]


def test_missing_files_warn_not_crash(tmp_path):
    assert len(sfx.missing_files(tmp_path)) == 14
    (tmp_path / "sfx").mkdir()
    (tmp_path / "sfx" / "Pop.mp3").write_bytes(b"x")
    assert not any("Pop.mp3" in w for w in sfx.missing_files(tmp_path))


def test_check_story(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob, amy\n@sfx pop\n@sfx boing\nBob waved.\n" + "@sfx click\n" * 12
                 + "Amy waved.\n@sfx pop\n")
    r = check_story(pdir)
    msgs = [(p["line"], p["message"]) for p in r["problems"]]
    assert (6, "@sfx: unknown sound 'boing' (sounds: " + ", ".join(ENTRIES) + ")") in msgs
    assert any(line == 19 and "at most 12 per part" in m for line, m in msgs)
    assert (21, "@sfx has no narration line after it to play on") in msgs
    assert any(w["line"] == 5 and "Pop.mp3 is missing" in w["message"] for w in r["warnings"])


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not on PATH")
def test_stem_mixes_under_the_voice(tmp_path):
    import numpy as np
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob\nBob waved.\n@sfx pop\nAmy waved.\n")
    tone = lambda f, s, out: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",  # noqa: E731
                                             f"sine=frequency={f}:duration={s}", "-ar", "48000", "-ac", "2", str(out)], check=True)
    tone(220, 3, pdir / "voice-tight.wav")
    (tmp_path / "sfx").mkdir()
    tone(880, 0.3, tmp_path / "sfx" / "Pop.mp3")
    (pdir / "phrases.json").write_text(json.dumps({"words": [{"start": s, "end": s + 0.4} for s in (0.0, 0.5, 2.0, 2.5)]}))
    from pipeline.scribble.stages.audio import decode
    voice = decode(pdir / "voice-tight.wav")
    x = sfx.stem(pdir, voice)
    assert x.shape == voice.shape
    assert np.abs(x[:int(1.9 * 48000)]).max() < 1e-3          # silent before its line
    assert 0 < np.abs(x[int(2.0 * 48000):]).max() < np.abs(voice).max()  # plays at 2 s, under the voice peak


def test_package_validates_sfx_ids(tmp_path):
    from pipeline.scribble import package
    from pipeline.tests.test_package import pkg, script
    good = script("Part 1", "x").replace("@cast ava, ben", "@cast ava, ben\n@sfx fahhh")
    r = package.parse(pkg(script1=good), tmp_path)
    assert r["ok"], r["errors"]
    assert any("FAHHH.mp3 is missing" in w["message"] for w in r["warnings"])
    text = pkg(script1=good.replace("@sfx fahhh", "@sfx boing"))
    e = next(e for e in package.parse(text, tmp_path)["errors"] if "boing" in e["message"])
    assert e["section"] == "PART 1 SCRIPT" and text.split("\n")[e["line"] - 1] == "@sfx boing"


def test_mix_cmd_loops_an_ambience_bed():
    cmd = sfx.mix_cmd([{"path": "fire.mp3", "delay": 2.0, "trim": 0.0, "gain": 0.3, "loop_for": 10.0}], "voice.wav", "out.wav")
    i = cmd.index("fire.mp3")
    assert cmd[i - 3:i + 1] == ["-stream_loop", "-1", "-i", "fire.mp3"]
    graph = cmd[cmd.index("-filter_complex") + 1]
    assert "atrim=duration=10.000," in graph and "afade=t=in:st=0:d=0.750" in graph and "afade=t=out:st=9.250:d=0.750" in graph
    assert "adelay=2000|2000" in graph


def test_ambience_runs_and_hash_input(tmp_path):
    from pipeline.scribble.io import save_set
    from pipeline.scribble.schemas.library import Ambience, CustomSet
    story = {"shots": [{"set": "forge", "start_frame": 0, "end_frame": 60}, {"set": "forge", "start_frame": 60, "end_frame": 90},
                       {"set": "office", "start_frame": 90, "end_frame": 150}]}
    assert sfx.ambience_runs(story) == [("forge", 0.0, 3.0), ("office", 3.0, 5.0)]
    part = tmp_path / "database" / "storage" / "demo" / "part-01"
    part.mkdir(parents=True)
    (part / "story.json").write_text(json.dumps(story))
    assert sfx.sound_inputs(part) is None  # no set has ambience: the audio stage hashes as before
    save_set(tmp_path, CustomSet(id="forge", name="Forge", kind="indoor", floor="#333333", back="#444444", ambience=[Ambience(sound="pop", volume=0.4)]))
    assert sfx.sound_inputs(part) == {"ambience": {"forge": [["pop", 0.4]]}}
    assert "ambience" not in CustomSet(id="barn", name="Barn", kind="indoor", floor="#333333", back="#444444").model_dump(mode="json")


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not on PATH")
def test_stem_adds_the_set_ambience(tmp_path):
    import numpy as np
    from pipeline.scribble.io import save_set
    from pipeline.scribble.schemas.library import Ambience, CustomSet
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob\nBob waved.\nAmy waved.\n")
    tone = lambda f, s, out: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",  # noqa: E731
                                             f"sine=frequency={f}:duration={s}", "-ar", "48000", "-ac", "2", str(out)], check=True)
    tone(220, 4, pdir / "voice-tight.wav")
    (tmp_path / "sfx").mkdir()
    tone(880, 0.5, tmp_path / "sfx" / "Pop.mp3")  # shorter than the bed: it has to loop
    (pdir / "story.json").write_text(json.dumps({"duration_frames": 120, "shots": [{"set": "forge", "start_frame": 0, "end_frame": 60}, {"set": "office", "start_frame": 60, "end_frame": 120}]}))
    save_set(tmp_path, CustomSet(id="forge", name="Forge", kind="indoor", floor="#333333", back="#444444", ambience=[Ambience(sound="pop", volume=1.0)]))
    from pipeline.scribble.stages.audio import decode
    voice = decode(pdir / "voice-tight.wav")
    x = sfx.stem(pdir, voice)
    assert x.shape == voice.shape
    assert np.abs(x[int(0.5 * 48000):int(1.8 * 48000)]).max() > 1e-3  # the bed plays (looped past its 0.5 s) under the forge
    assert np.abs(x[int(3.0 * 48000):]).max() < 1e-3                  # and stops after the set changes


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not on PATH")
def test_action_sounds_land_on_every_pass(tmp_path):
    import numpy as np
    from pipeline.scribble.io import save_action
    from pipeline.scribble.schemas.library import ActionSound, CustomAction
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob\nBob waved.\nAmy waved.\n")
    tone = lambda f, s, out: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",  # noqa: E731
                                             f"sine=frequency={f}:duration={s}", "-ar", "48000", "-ac", "2", str(out)], check=True)
    tone(220, 5, pdir / "voice-tight.wav")
    (tmp_path / "sfx").mkdir()
    tone(880, 0.1, tmp_path / "sfx" / "Pop.mp3")
    shot = {"set": "office", "start_frame": 30, "end_frame": 150, "actors": [{"action": "hammer"}, {"action": "hammer"}]}
    (pdir / "story.json").write_text(json.dumps({"duration_frames": 150, "shots": [shot]}))
    save_action(tmp_path, CustomAction(id="hammer", name="Hammer", duration=1.0, loop=True, keys=[{"t": 0}, {"t": 0.5}],
                                       sounds=[ActionSound(at=0.5, sound="pop")]))
    assert sfx.sound_inputs(pdir) == {"actions": {"hammer": [1.0, True, [[0.5, "pop", 1.0]]]}}
    cues = sfx.action_clips(pdir, 1.0)
    assert [c["delay"] for c in cues] == [1.5, 2.5, 3.5, 4.5]  # the shot starts at 1 s: one cue per second pass, shared by both actors
    from pipeline.scribble.stages.audio import decode
    voice = decode(pdir / "voice-tight.wav")
    x = sfx.stem(pdir, voice)
    assert np.abs(x[int(1.6 * 48000):int(2.4 * 48000)]).max() < 1e-3 and np.abs(x[int(1.5 * 48000):int(1.62 * 48000)]).max() > 1e-3


def test_item_sound_rules():
    from pipeline.scribble.schemas.library import ItemSound, WorldObject
    with pytest.raises(Exception, match="burst: needs every"):
        ItemSound(sound="pop", burst="sparks")
    with pytest.raises(Exception, match="unknown state"):
        WorldObject(id="forge", name="Forge", look="card", draw="saucer", states=["lit", "out"], sounds=[{"sound": "pop", "when": ["cold"]}])
    plain = WorldObject(id="forge", name="Forge", look="card", draw="saucer").model_dump(mode="json")
    assert "sounds" not in plain  # rows saved before item sounds keep their bytes


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not on PATH")
def test_item_sounds_bed_and_cues(tmp_path):
    import numpy as np
    from pipeline.scribble.io import save_object
    from pipeline.scribble.schemas.library import WorldObject
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob\nBob waved.\nAmy waved.\n")
    tone = lambda f, s, out: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",  # noqa: E731
                                             f"sine=frequency={f}:duration={s}", "-ar", "48000", "-ac", "2", str(out)], check=True)
    tone(220, 6, pdir / "voice-tight.wav")
    (tmp_path / "sfx").mkdir()
    tone(880, 0.1, tmp_path / "sfx" / "Pop.mp3")
    save_object(tmp_path, WorldObject(id="forge", name="Forge", look="card", draw="saucer", states=["lit", "out"], sounds=[
        {"sound": "pop", "volume": 0.5, "when": ["lit"]}, {"sound": "pop", "every": 1.0, "burst": "sparks", "when": ["lit"]}]))
    item = lambda sw=None: {"id": "f1", "object": "forge", "state": "lit", **({"switch": sw} if sw else {})}  # noqa: E731
    # shot 1: frames 30-120 (lit, goes out at frame 90); shot 2: frames 120-180 (out): cues at 1, 2 s (not 3 s: out), bed to 3 s
    shots = [{"set": "office", "start_frame": 30, "end_frame": 120, "actors": [], "items": [item({"frame": 90, "to": "out"})]},
             {"set": "office", "start_frame": 120, "end_frame": 180, "actors": [], "items": [{"id": "f1", "object": "forge", "state": "out"}]}]
    (pdir / "story.json").write_text(json.dumps({"duration_frames": 180, "shots": shots}))
    assert sfx.sound_inputs(pdir)["items"] == {"forge": [["pop", 0.5, ["lit"], None, None], ["pop", 0.6, ["lit"], 1.0, "sparks"]]}
    cs = sfx.item_clips(pdir, 1.0)
    cues = sorted(c["delay"] for c in cs if "loop_for" not in c)
    assert cues == [1.0, 2.0]  # every 1 s from the shot's start (1 s), while lit (until 3 s)
    bed = [c for c in cs if "loop_for" in c]
    assert len(bed) == 1 and abs(bed[0]["delay"] - 0.625) < 1e-3 and abs(bed[0]["delay"] + bed[0]["loop_for"] - 3.375) < 1e-3
    from pipeline.scribble.stages.audio import decode
    x = sfx.stem(pdir, decode(pdir / "voice-tight.wav"))
    assert np.abs(x[int(1.0 * 48000):int(2.0 * 48000)]).max() > 1e-3 and np.abs(x[int(4.0 * 48000):]).max() < 1e-3


def _world(places, high=()):
    from pipeline.scribble.schemas.library import Ambience, World, WorldPlace
    return World(id="w", name="W", places=[WorldPlace(set=s, at=at) for s, at in places], high_ambience=[Ambience(sound=s) for s in high])


def test_distance_mix_follows_the_camera():
    from pipeline.scribble import worldmix as wm
    w = _world([("forge", (0, 0)), ("harbour", (120, 0))], high=("pop",))
    ground = {"set": "forge", "camera": {"move": "hold"}}
    x, z, h, a = wm.pose(ground, w, 0.5)
    near, far = wm.gain_at((x, z, h), (0, 0)), wm.gain_at((x, z, h), (120, 0))
    assert near > 0.9 and far < 0.25 and a == 0  # on the ground the forge is loud, the harbour a far-off murmur
    up = {"set": "forge", "camera": {"move": "ascend", "on": "world"}}
    x, z, h, a = wm.pose(up, w, 1.0)
    assert a == 1 and h > 100 and wm.gain_at((x, z, h), (0, 0)) < 0.25  # from the top neither is close
    assert wm.pose({**up, "camera": {"move": "descend", "on": "world"}}, w, 0.0)[3] == 1  # a descent starts up there
    walk = {"set": "forge", "camera": {"move": "hold"}, "travel": {"go": {"to": "harbour", "p0": 0.0, "p1": 1.0}}}
    assert wm.gain_at(wm.pose(walk, w, 1.0)[:3], (120, 0)) > wm.gain_at(wm.pose(walk, w, 0.0)[:3], (120, 0))  # walking there brings it up


def test_mixed_worlds_and_envelopes():
    from pipeline.scribble import worldmix as wm
    w = _world([("forge", (0, 0)), ("harbour", (120, 0))])
    assert wm.mixed_worlds([w], {"forge"}, {}) == []  # no ambience anywhere: the plain beds (none)
    assert wm.mixed_worlds([w], {"forge"}, {"forge": [1]}) == [w] and wm.mixed_worlds([w], {"office"}, {"forge": [1]}) == []
    one = _world([("forge", (0, 0))])
    assert wm.mixed_worlds([one], {"forge"}, {"forge": [1]}) == []  # a world of one place is today's per-set bed
    story = {"duration_frames": 120, "shots": [{"set": "forge", "start_frame": 0, "end_frame": 60, "camera": {"move": "hold"}},
                                               {"set": "office", "start_frame": 60, "end_frame": 120, "camera": {"move": "hold"}}]}
    e = wm.envelopes(story, w, {"forge": (0, 0)})["forge"]
    assert e[10] > 0.9 and e[int(3.0 / wm.STEP_S)] == 0  # loud while filming the forge, silent in a shot of no place of the world


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not on PATH")
def test_stem_world_distance_mix(tmp_path):
    import numpy as np
    from pipeline.scribble.io import save_set, save_world
    from pipeline.scribble.schemas.library import Ambience, CustomSet
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob\nBob waved.\nAmy waved.\n")
    tone = lambda f, s, out: subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",  # noqa: E731
                                             f"sine=frequency={f}:duration={s}", "-ar", "48000", "-ac", "2", str(out)], check=True)
    tone(220, 6, pdir / "voice-tight.wav")
    (tmp_path / "sfx").mkdir()
    tone(880, 0.5, tmp_path / "sfx" / "Pop.mp3")
    for sid in ("forge", "harbour"):
        save_set(tmp_path, CustomSet(id=sid, name=sid.title(), kind="outdoor", floor="#333333", back="#444444", ambience=[Ambience(sound="pop", volume=1.0)] if sid == "forge" else []))
    w = _world([("forge", (0, 0)), ("harbour", (120, 0))])
    save_world(tmp_path, w)
    shots = [{"set": "forge", "start_frame": 0, "end_frame": 90, "actors": [], "camera": {"move": "hold"}},
             {"set": "forge", "start_frame": 90, "end_frame": 180, "actors": [], "camera": {"move": "ascend", "on": "world"}}]
    (pdir / "story.json").write_text(json.dumps({"duration_frames": 180, "shots": shots}))
    assert "worlds" in sfx.sound_inputs(pdir)
    assert not sfx.ambience_clips(pdir, 1.0)  # the plain bed steps aside: the distance mix plays the forge
    from pipeline.scribble.stages.audio import decode
    voice = decode(pdir / "voice-tight.wav")
    x = sfx.stem(pdir, voice)
    ground, top = np.abs(x[int(0.5 * 48000):int(2.5 * 48000)]).max(), np.abs(x[int(5.0 * 48000):int(5.9 * 48000)]).max()
    assert ground > 1e-3 and top < ground * 0.5  # the forge fades as the camera climbs away
    assert not list((pdir / "audio").glob(".world-*"))  # temp files are gone
