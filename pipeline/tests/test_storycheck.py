from pipeline.scribble.cli import main as cli
from pipeline.scribble.io import load_series, part_dir_of
import json
import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from pipeline.scribble.io import delete_set, outdoor_sets, save_set, set_kinds
from pipeline.scribble.schemas import BUILTIN_SETS, CustomSet, SetLibrary
from pipeline.scribble.storycheck import check_story
from pipeline.tests.helpers import rendered

STORY = """# Test

@set office
@cast bob, amy
Bob walked in.
@sett room
@cast zed
@set moon
@do bob: give medal amy
@do amy: wave
Amy waved back.
@do fred: lie
Fred is not here.
@do amy: dance
Amy tried.
@cast bob
@car ride
@do bob: wave
They drove off.
The end.
@do bob: lie
"""


def plain(r: dict, short_ok: bool = True) -> dict:
    """a check result without its staging notes (test_staging_report covers those) and, for the deliberately tiny
    fixture stories (short_ok), without the under-45-s runtime warning (test_runtime_warning_outside_45_to_55_seconds)"""
    return {**r, "warnings": [w for w in r["warnings"] if not w["message"].startswith("staging: ")
                              and "is on stage but never" not in w["message"]  # test_idle_cast_warns covers those
                              and not (short_ok and " s under 45 s (" in w["message"])]}


def setup(tmp_path, story, approve=("bob", "amy")):
    lib = str(tmp_path)
    assert cli(["new-series", "demo", "--title", "Demo", "--library", lib]) == 0
    for cid in ("bob", "amy", "fred"):
        assert cli(["cast-add", "demo", cid, "--name", cid.title(), "--color", "#ff0000", "--library", lib]) == 0
    rendered(Path(lib) / "database" / "storage" / "demo")
    for cid in approve:
        assert cli(["approve-cast", "demo", cid, "--library", lib]) == 0
    assert cli(["new-part", "demo", "--library", lib]) == 0
    pdir = part_dir_of(tmp_path / "database" / "storage" / "demo", "part-01")
    (pdir / "story.md").write_text(story, encoding="utf-8")
    return pdir


def test_builtin_sets_match_setlist_js():
    js = (Path(__file__).resolve().parents[2] / "engine" / "page" / "setlist.js").read_text(encoding="utf-8")
    assert re.findall(r'"([a-z_]+)"', re.search(r"export const SETS = \[([^\]]*)\]", js)[1]) == list(BUILTIN_SETS)


KITCHEN = {"id": "kitchen", "name": "Kitchen", "kind": "indoor", "floor": "#d9c7a3", "back": "#f6e7c8",
           "pieces": [{"shape": "box", "at": [-1.8, 0.45, -2.2], "size": [1.6, 0.9, 0.6], "color": "#8a5a32"}]}


def test_custom_set_schema():
    CustomSet.model_validate(KITCHEN)
    for bad in ({"id": "room"}, {"pieces": [{**KITCHEN["pieces"][0], "size": [1, 2]}]},
                {"pieces": [{**KITCHEN["pieces"][0], "at": [0, 0, -99]}]}, {"kind": "space"}):
        with pytest.raises(ValidationError):
            CustomSet.model_validate({**KITCHEN, **bad})
    with pytest.raises(ValidationError, match="unique"):
        SetLibrary.model_validate({"sets": [KITCHEN, KITCHEN]})


def test_custom_set_in_a_story(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@set beach\nBob walked in.\n")
    assert any("unknown set 'beach'" in p["message"] for p in check_story(pdir)["problems"])
    save_set(tmp_path, CustomSet.model_validate({**KITCHEN, "id": "beach", "kind": "outdoor"}))
    assert set_kinds(tmp_path)["beach"] == "outdoor" and "beach" in outdoor_sets(tmp_path)
    assert not any("set" in p["message"] for p in check_story(pdir)["problems"])
    with pytest.raises(ValueError, match="demo/part-01"):
        delete_set(tmp_path, "beach")
    (pdir / "story.md").write_text("# T\n\nBob walked in.\n", encoding="utf-8")
    delete_set(tmp_path, "beach")
    assert "beach" not in set_kinds(tmp_path)


def test_problems_with_line_numbers(tmp_path, capsys):
    pdir = setup(tmp_path, STORY)
    r = check_story(pdir)
    got = {(p["line"], p["message"].split(" (")[0]) for p in r["problems"]}
    assert (6, "unknown directive @sett") in got
    assert (7, "unknown cast id zed") in got
    assert (8, "unknown set 'moon'") in got
    # lines 9 and 10 (give medal amy, amy: wave) both apply to the next line: amy can't take the medal and wave
    assert (9, "@do: amy is the target of give and has its own action too") in got
    assert (12, "@do: fred is not on stage on this line") in got
    assert (14, "@do: unknown action 'dance'") in got
    assert (17, "@car is gone: a car is a World Item now") in got
    assert (21, "@do has no text line after it to apply to") in got
    assert len(got) == 8 and not r["ok"] and r["words"] == 17
    assert cli(["check-story", "demo", "part-01", "--library", str(tmp_path)]) == 1
    out = capsys.readouterr().out
    assert "problem: line 8: I don't know a place called 'moon'" in out and out.rstrip().endswith("problems")


def test_missing_items_are_tagged(tmp_path):
    story = ("# T\n\n@set moon\n@cast bob, zed, kim\nBob looked.\n@do bob: give trident amy\nBob gave.\n"
             "@do bob: dance\nBob danced.\n@look bob: crown\nBob shone.\n@sfx boing\nBob jumped.\n"
             "@item box: ghost\nBob stared.\n")
    got = [(p["line"], p.get("missing")) for p in check_story(setup(tmp_path, story))["problems"] if p.get("missing")]
    assert (3, {"kind": "set", "ids": ["moon"], "owner": None}) in got
    assert (4, {"kind": "cast", "ids": ["zed", "kim"], "owner": None}) in got
    assert (6, {"kind": "prop", "ids": ["trident"], "owner": None}) in got
    assert (8, {"kind": "action", "ids": ["dance"], "owner": None}) in got
    assert (10, {"kind": "look", "ids": ["crown"], "owner": "bob"}) in got
    assert (12, {"kind": "sound", "ids": ["boing"], "owner": None}) in got
    assert (14, {"kind": "item", "ids": ["ghost"], "owner": None}) in got


def test_ready_story_and_cast_approvals(tmp_path, capsys):
    pdir = setup(tmp_path, "# T\n\n@cast bob, fred\nBob met Fred.\n", approve=("bob",))
    r = check_story(pdir)
    assert [(p["line"], p["message"].split(" (")[0]) for p in r["problems"]] == [(4, "cast fred is not approved yet")]
    assert cli(["approve-cast", "demo", "fred", "--library", str(tmp_path)]) == 0
    assert plain(check_story(pdir)) == {"ok": True, "problems": [], "warnings": [], "words": 3, "seconds": 4.0,
                                 "wps": 2.6}  # 3 words / 2.6 per s + 0.3 s tail + 2.5 s end screen
    assert cli(["check-story", "demo", "part-01", "--library", str(tmp_path)]) == 0  # thin staging is a warning, never a problem


def test_changed_words_against_the_recorded_script(tmp_path):
    pdir = setup(tmp_path, "# T\n\nBob met Amy.\n\n@set office\nThey sat down.\n")
    (pdir / "script-for-tts.txt").write_text("Bob met Amy.\n\nThey stood up.\n", encoding="utf-8")
    r = check_story(pdir)  # no voice yet: prep just rewrites the script
    assert r["ok"] and [w["line"] for w in plain(r)["warnings"]] == [6]
    (pdir / "voice.mp3").write_bytes(b"ID3")
    r = check_story(pdir)
    assert [(p["line"], p["message"]) for p in r["problems"]] == [
        (6, "changed since voice.mp3 was recorded: word 5: 'stood up.' -> 'sat down.' "
            "(re-record the voice, or undo the edit)")]


def test_missing_story_and_empty_body(tmp_path):
    pdir = setup(tmp_path, "# Only a title\n")
    assert [p["message"] for p in check_story(pdir)["problems"]] == ["story.md has no body text (only a title?)"]
    (pdir / "story.md").unlink()
    assert check_story(pdir)["problems"] == [{"line": None, "message": "story.md not found"}]


def test_too_many_on_stage(tmp_path):
    pdir = setup(tmp_path, "# T\n\nBob sat.\n")
    extra = [f"c{i}" for i in range(4, 14)]
    for cid in extra:
        assert cli(["cast-add", "demo", cid, "--name", cid, "--color", "#00ff00", "--library", str(tmp_path)]) == 0
    (pdir / "story.md").write_text("# T\n\n@cast bob, amy, fred, " + ", ".join(extra) + "\nThey met.\n", encoding="utf-8")
    msgs = [(p["line"], p["message"].split(" (")[0]) for p in check_story(pdir)["problems"]]
    assert (3, "@cast: 13 on stage, at most 12 fit") in msgs


# --- runtime estimate and hook ---

def test_duration_estimate_uses_measured_words_per_second(tmp_path):
    from pipeline.scribble.storycheck import FALLBACK_WPS, estimate_runtime, measured_wps
    assert measured_wps(tmp_path) == FALLBACK_WPS  # nothing finished yet
    assert estimate_runtime(130, FALLBACK_WPS) == 52.8  # 130 / 2.6 + the 0.3 s tail + the 2.5 s end screen
    lib = ["--library", str(tmp_path)]
    assert cli(["new-series", "demo", "--title", "Demo", *lib]) == 0
    for _ in range(3):
        assert cli(["new-part", "demo", *lib]) == 0
    for n, (words, speech) in enumerate([(120, 40.0), (180, 60.0)], 1):  # 300 words in 100 s: 3 per s
        d = part_dir_of(tmp_path / "database" / "storage" / "demo", f"part-0{n}")
        (d / "qa.json").write_text(json.dumps({"runtime": {"seconds": speech + 1, "words": words,
                                                            "speech_seconds": speech}}), encoding="utf-8")
    (part_dir_of(tmp_path / "database" / "storage" / "demo", "part-03") / "qa.json").write_text("{}", encoding="utf-8")  # older qa.json: ignored
    assert measured_wps(tmp_path) == 3.0


def test_runtime_warning_outside_45_to_55_seconds(tmp_path):
    pdir = setup(tmp_path, "# T\n\n" + "Bob met Amy. " * 48 + "\n")  # 144 words / 2.6 + 2.8 = 58.2 s
    r = check_story(pdir)
    assert r["ok"] and r["seconds"] == 58.2
    assert [w["message"] for w in plain(r, short_ok=False)["warnings"]] == [
        "estimated 58.2 s is 3.2 s over 55 s (144 words at 2.60 words/s): cut about 8 words"]
    (pdir / "story.md").write_text("# T\n\n" + "Bob met Amy. " * 40 + "\n", encoding="utf-8")  # 120 words: 48.9 s
    assert plain(check_story(pdir), short_ok=False)["warnings"] == []
    (pdir / "story.md").write_text("# T\n\n" + "Bob met Amy. " * 30 + "\n", encoding="utf-8")  # 90 words: 37.4 s
    assert [w["message"] for w in plain(check_story(pdir), short_ok=False)["warnings"]] == [
        "estimated 37.4 s is 7.6 s under 45 s (90 words at 2.60 words/s): add about 20 words"]


@pytest.mark.parametrize("first,slow", [
    ("In nineteen twenty-five, Victor sold the Eiffel Tower.", True),
    ("In twenty twelve, a man walked in.", True),
    ("Once upon a time, a man sold a tower.", True),
    ("!! In July of fifteen eighteen, a woman began to dance.", True),
    ("A man sold the Eiffel Tower. Twice.", False),
    ("Inside the tower, nobody noticed.", False),
])
def test_hook_check(tmp_path, first, slow):
    from pipeline.scribble.storycheck import slow_open
    md = f"# T\n\n@set office\n@cast bob\n{first}\nIt was nineteen twenty-five.\n"
    assert slow_open(md) == ((5, first.removeprefix("!! ")) if slow else None)


def test_hook_warning_in_check_story(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@cast bob\nOnce upon a time Bob met Amy.\n")
    assert [(w["line"], w["message"].split(":")[0]) for w in plain(check_story(pdir))["warnings"]] == [
        (4, "the first line opens on a date or backstory")]


def test_face_directive(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob, amy\n@face bob: angry\nBob sat.\n@face zed: sad\nAmy sat.\n@face amy: happy\n")
    msgs = [(p["line"], p["message"]) for p in check_story(pdir)["problems"]]
    assert not any(line == 5 for line, _ in msgs)
    assert any(line == 7 and "unknown cast id 'zed'" in m for line, m in msgs)
    assert (9, "@face has no narration line after it") in msgs


def test_staging_report(tmp_path):
    from pipeline.scribble.io import load_series, save_series
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob, amy\nBob sat down.\nAmy laughed.\nBob read.\n")
    f = tmp_path / "database" / "storage" / "demo" / "series.json"
    s = load_series(f)
    s.cast[0] = type(s.cast[0]).model_validate({**s.cast[0].model_dump(), "default_expression": "cheeky",
                                                "looks": {"party": {"props": []}}})
    save_series(f, s)
    warn = [w["message"] for w in check_story(pdir)["warnings"] if w["message"].startswith("staging: ")]
    assert any("directives besides @set and @cast" in w for w in warn)
    assert any(w.startswith("staging: 0 @do in 3 narration lines") for w in warn)
    assert any("lines 5, 7: no mood word" in w and "bob (cheeky)" in w for w in warn)  # Amy laughed: has a mood
    assert any("no @sfx" in w for w in warn)
    assert any("looks never switched on in this series: bob: party" in w for w in warn)
    # an emotional @do or @face covers its line; staging notes are warnings only, never problems
    pdir.joinpath("story.md").write_text("# T\n\n@set office\n@cast bob, amy\n@face bob: sad\nBob sat down.\n"
                                         "@do bob: angry\nBob read.\n", encoding="utf-8")
    r = check_story(pdir)
    assert r["ok"] and not any("no mood word" in w["message"] for w in r["warnings"])


def test_staging_wants_reactions_and_props(tmp_path):
    from pipeline.scribble.storycheck import staging
    from pipeline.scribble.io import load_series
    setup(tmp_path, "# T\n\nBob sat.\n")
    s = load_series(tmp_path / "database" / "storage" / "demo" / "series.json")
    bare = "# T\n\n@cast bob\n" + "Bob sat down.\n" * 8
    msgs = [w["message"] for w in staging(bare, s, tmp_path, "part-01")]
    assert any("0 reaction actions" in m for m in msgs) and any("no @hold or @item" in m for m in msgs)
    rich = bare.replace("Bob sat down.\n", "@do bob: shock-jump, bob: double-take\n@hold bob: shovel\nBob sat down.\n", 2)
    msgs = [w["message"] for w in staging(rich, s, tmp_path, "part-01")]
    assert not any("reaction actions" in m or "no @hold or @item" in m for m in msgs)


def test_staging_pacing_flags_a_long_still_run(tmp_path):
    from pipeline.scribble.storycheck import staging
    from pipeline.scribble.io import load_series
    setup(tmp_path, "# T\n\nBob sat.\n")
    s = load_series(tmp_path / "database" / "storage" / "demo" / "series.json")
    still = "# T\n\n@cast bob\n" + "Bob sat down and thought about the weather again today.\n" * 6
    msgs = [w["message"] for w in staging(still, s, tmp_path, "part-01")]
    assert any(m.startswith("staging: pacing: lines 4-9") for m in msgs)
    lively = "# T\n\n@cast bob\n" + "@do bob: shock-jump\nBob sat down and thought about the weather again today.\n" * 6
    assert not any("pacing" in w["message"] for w in staging(lively, s, tmp_path, "part-01"))


def test_voice_speed_directive():
    from pipeline.scribble.stages.prep import voice_speed
    from pipeline.scribble.stages.runner import StageError
    assert voice_speed("# T\n\nBob sat.\n") == 1.0
    assert voice_speed("# T\n\n@voice-speed 0.85\nBob sat.\n@voice-speed 0.9\nAmy ran.\n") == 0.9  # the last one wins
    for bad in ("0.3", "2", "slow", ""):
        with pytest.raises(StageError, match="@voice-speed"):
            voice_speed(f"# T\n\n@voice-speed {bad}\nBob sat.\n")


def test_spoken_sign_off_warns(tmp_path):
    from pipeline.scribble.storycheck import spoken_sign_off
    pdir = setup(tmp_path, "# T\n\nBob met Amy.\nPart two is on my profile.\n")
    assert [w["line"] for w in plain(check_story(pdir))["warnings"] if "sign-off" in w["message"]] == [4]
    assert spoken_sign_off("Bob sat.\nTo be continued.") == (2, "To be continued.")
    assert spoken_sign_off("Bob sat.\n@fx pop\n!! Amy took the crown.") is None  # a twist ending is fine
    assert spoken_sign_off("He ran to the part of town that was up north.") is None


def test_look_on_a_creature(tmp_path):
    """a creature wears custom headwear / face / accessory / back items only: a crown look passes, trousers fail"""
    pdir = setup(tmp_path, "# T\n\n@cast bob, amy\n@look amy: pants\nAmy sat.\n@look amy: hat\nAmy sat.\n@look amy: wig\nAmy sat.\n")
    f = tmp_path / "database" / "storage" / "demo" / "series.json"
    s = load_series(f).model_dump(mode="json")
    amy = next(c for c in s["cast"] if c["id"] == "amy")
    amy.update(body="cat", headwear={"kind": "crown"}, legwear={"kind": "trousers"},
               looks={"hat": {"headwear": {"kind": "crown"}}, "pants": {"legwear": {"kind": "trousers"}}})
    f.write_text(json.dumps(s), encoding="utf-8")
    r = check_story(pdir)
    looks = {p["line"]: p["message"] for p in r["problems"] if "@look" in p["message"]}
    assert set(looks) == {4, 8} and "look 'pants' puts on legwear trousers" in looks[4] and "back items)" in looks[8]
    warn = [w["message"] for w in r["warnings"] if "not a humanoid" in w["message"]]
    assert len(warn) == 2 and "its own look puts on legwear trousers, " in warn[0] and "crown" not in " ".join(warn)


def test_flame_look_on_a_creature(tmp_path):
    """flame is a creature's look: @look horse: blazing passes; on a humanoid it warns (not drawn); a bad level is refused"""
    pdir = setup(tmp_path, "# T\n\n@cast bob, amy\n@look amy: blazing\nAmy rode.\n@look amy: default\nAmy rested.\n")
    f = tmp_path / "database" / "storage" / "demo" / "series.json"
    s = load_series(f).model_dump(mode="json")
    amy = next(c for c in s["cast"] if c["id"] == "amy")
    bob = next(c for c in s["cast"] if c["id"] == "bob")
    amy.update(body="horse", looks={"blazing": {"flame": "high", "flame_color": "#3a7bff"}, "embers": {"flame": "low"}})
    bob.update(flame="low")
    f.write_text(json.dumps(s), encoding="utf-8")
    r = check_story(pdir)
    assert not [p for p in r["problems"] if "@look" in p["message"]]
    warn = [w["message"] for w in r["warnings"] if "sets a flame" in w["message"]]
    assert warn == ["bob is a humanoid: its own look sets a flame, which is only drawn on creatures (horse, cat...)"]
    amy["looks"]["blazing"]["flame"] = "huge"
    f.write_text(json.dumps(s), encoding="utf-8")
    with pytest.raises(ValueError, match="flame"):  # rejected on load (the editor and API never save one)
        check_story(pdir)


def test_hold_in_check_story(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@cast bob, amy\n@hold bob: medal\nBob won.\n@hold amy: trident\nAmy too.\n")
    r = check_story(pdir)
    holds = [(p["line"], p["message"], p.get("missing")) for p in r["problems"] if "@hold" in p["message"]]
    assert holds == [(6, "@hold: unknown prop 'trident' (props: " + holds[0][1].split("(props: ")[1],
                      {"kind": "prop", "ids": ["trident"], "owner": None})]


def test_unused_custom_actions_counts_every_series_and_the_gallery(tmp_path):
    from pipeline.scribble.storycheck import unused_custom_actions
    from pipeline.tests.test_actions import SALUTE
    ids = ["wave-a", "wave-b", "wave-c"]
    (tmp_path / "actions.json").write_text(json.dumps({"actions": [{**SALUTE, "id": i} for i in ids]}), encoding="utf-8")
    assert cli(["new-series", "a", "--title", "A", "--library", str(tmp_path)]) == 0
    assert cli(["new-part", "a", "--library", str(tmp_path)]) == 0
    a = part_dir_of(tmp_path / "database" / "storage" / "a", "part-01").relative_to(tmp_path).as_posix()
    for story, action in [(a, ids[0]), ("_gallery/b/part-01", ids[1])]:
        (tmp_path / story).mkdir(parents=True, exist_ok=True)
        (tmp_path / story / "story.md").write_text(f"# T\n\n@do bob: {action}\nBob moved.\n", encoding="utf-8")
    assert unused_custom_actions(tmp_path) == ids[2:]


def test_ascend_needs_descend(tmp_path):
    story = """# Test

@set countryside
@cast bob
@cam wide ascend epic
Bob looked up.
Bob stood still.
@cam wide ascend big
Bob looked up again.
@cam wide descend epic
Bob came down.
@cam wide ascend epic
Bob went up once more.
@cam close push_in
Bob sat down.
@cam wide ascend epic
Bob soared.
@cam wide descend epic
Bob landed.
@cam wide ascend on world
Bob rose over the map.
@cam wide descend on world
Bob dropped back.
@cam wide ascend on world
Bob rose again.
@cam wide descend epic
Bob dropped, but not to the same pose.
"""
    msgs = {(w["line"], w["message"]) for w in plain(check_story(setup(tmp_path, story)))["warnings"]}
    ours = {(line, m.split(":")[0]) for line, m in msgs if "ascend" in m}
    # line 5: nothing on the next line, it snaps back; line 10: climbed big (2x) and came down epic (3x), the cut jumps;
    # the epics on lines 12 (a push_in follows) and 16 (a matching descend follows) are fine
    assert ours == {(5, "@cam ascend big / epic / on world"), (10, "@cam descend"), (26, "@cam descend")}  # 26: on world up, plain down


def test_cam_checks(tmp_path):
    story = """# Test

@set office
@cast bob
@cam close
Bob walked in.
@cam over_shoulder
Bob sat down.
@cam medium hold fast
Bob stood up.
@cam spin
Bob left.
@cam dutch 40
Bob came back.
@cam low
@cam high
Bob waved.
@cast bob, amy
@cam close push_in fast shake
Amy waved.
@cam over_shoulder
!! Amy was a spy.
@cam fast
Bob gasped.
@cam wide
"""
    r = check_story(setup(tmp_path, story))
    problems = {(p["line"], p["message"].split(" (")[0]) for p in r["problems"]}
    assert (11, "@cam: unknown 'spin'") in problems
    assert (13, "@cam: dutch 40 is outside -25..25") in problems
    assert (15, "@cam is replaced by the @cam on line 16 before any text line uses it") in problems
    assert (25, "@cam has no narration line after it") in problems
    assert len([p for p in problems if "@cam" in p[1]]) == 4
    warns = {(w["line"], w["message"]) for w in plain(r)["warnings"]}
    assert (5, "@cam close replaces the establishing wide of this set's first line") in warns
    assert (7, "@cam over_shoulder needs two on stage (@cast bob): the planner picks the angle instead") in warns
    assert (9, "@cam fast has no move (give one, e.g. push_in): fast is ignored") in warns
    assert (23, "@cam fast has no move (give one, e.g. push_in): fast is ignored") in warns
    cam_warns = {w for w in warns if "@cam" in w[1]}
    assert len(cam_warns) == 4  # line 19 (fast with a move) and 21 (two on stage, a twist) are fine


def test_cam_repeated_angle_warning_once_timed(tmp_path):
    from pipeline.tests.test_shots import phrases_for
    story = "# Test\n\n@set office\n@cast bob, amy\nBob walked in.\n@cam close\nAmy sat down.\n@cam close\nBob waved.\n"
    pdir = setup(tmp_path, story)
    msg = "@cam: same angle as previous shot (close), may look like a missed cut"
    assert not [w for w in check_story(pdir)["warnings"] if msg in w["message"]]  # not timed yet: no plan, no warning
    (pdir / "phrases.json").write_text(phrases_for(story).model_dump_json(), encoding="utf-8")
    hits = [(w["line"], w["message"]) for w in check_story(pdir)["warnings"] if "missed cut" in w["message"]]
    assert hits == [(8, msg)]  # the second close; the first follows a wide


def test_idle_cast_warns(tmp_path):
    pdir = setup(tmp_path, "# T\n\n@set office\n@cast bob, amy\nBob sat.\n")
    idle = [w for w in check_story(pdir)["warnings"] if "is on stage but never" in w["message"]]
    assert [w["message"].split()[0] for w in idle] == ["amy"]


def test_plain_and_beat_stories_get_no_staging_warnings(tmp_path):
    for i, md in enumerate(("# T" + NL + NL + "Bob sat down. Amy laughed." + NL,
               "# T" + NL + NL + "@beat tense bob" + NL + "Bob sat down." + NL + "Amy laughed." + NL)):
        pdir = setup(tmp_path / str(i), md)
        assert not [w for w in check_story(pdir, strict=True)["warnings"] if w["message"].startswith("staging: ")]


NL = chr(10)


def test_go_checks(tmp_path):
    from pipeline.scribble import io
    from pipeline.scribble.schemas import World
    story = """# Test

@set countryside
@cast bob
@go orchard via high-road
Bob set out.
@set orchard
Bob arrived.
@go stadium
Bob set out again.
Bob walked on.
@go nowhere
Bob lost his way.
@go orchard via sea-lane
Bob tried the sea.
"""
    pdir = setup(tmp_path, story)
    io.save_world(tmp_path, World(id="plains", name="Plains", places=[{"set": "countryside", "at": [0, 0]}, {"set": "orchard", "at": [90, 0]}],
                                  routes=[{"id": "high-road", "start": "countryside", "end": "orchard", "surface": "road", "width": 4}]))
    r = plain(check_story(pdir))
    probs = {(p["line"], p["message"].split(":")[0]) for p in r["problems"]}
    # line 9: stadium is no place of this world; 14: nowhere; 16: no such route (and nothing follows line 6's @go but the @set: fine)
    assert (9, "@go") in probs and (14, "@go") in probs


def test_new_directive_names_check_like_the_old(tmp_path):
    old = "# T\n\n@set office\n@cast bob, amy\n@face bob: angry\n@do amy: wave\nBob sat.\n@face zed: sad\nAmy sat.\n"
    new = old.replace("@set", "@place").replace("@face", "@expression").replace("@do", "@action")
    a = check_story(setup(tmp_path / "a", old))
    b = check_story(setup(tmp_path / "b", new))
    assert (a["problems"], a["warnings"]) == (b["problems"], b["warnings"])


def test_plain_messages(tmp_path):
    from pipeline.scribble.storycheck import check_story_plain
    pdir = setup(tmp_path, "# T\n\n@sett office\n@set mars\n@cast bob, zed\n@do bob: wave\n@face bob: sad\n")
    msgs = [p["message"] for p in check_story_plain(pdir)["problems"]]
    assert any(m.startswith("@sett is not a directive I know. Did you mean @set") or "Did you mean @place" in m for m in msgs)
    assert any("I don't know a place called 'mars'" in m for m in msgs)
    assert any("There is no character called 'zed'" in m for m in msgs)
    assert any(m.startswith("@expression is the last thing in the story") for m in msgs)
    assert not any(re.search(r"@(face|do)(?![\w-])", m) for m in msgs)
