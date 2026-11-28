"""@chase: parsing, the chase state, and how a creature runs after its targets (travel shot or not)"""
import pytest

from pipeline.scribble.schemas import Actor
from pipeline.scribble.stages.prep import chase, parse_chase
from pipeline.scribble.stages.runner import StageError
from pipeline.scribble.stages.shots import MIN_GAP, _chasers
from pipeline.scribble.validate import RUN_SPEED, WALK_SPEED

IDS, CREATURES = ["bob", "amy", "rex"], {"rex": "quadruped"}


def test_parse_chase_and_state():
    assert parse_chase("rex: bob, amy", 3, IDS, CREATURES) == ("rex", ("bob", "amy"))
    assert parse_chase("rex: none", 3, IDS, CREATURES) == ("rex", ())
    for arg, msg in [("rex bob", "expected"), ("rex:", "expected"), ("rex: zed", "unknown cast id"),
                     ("bob: amy", "only a creature chases"), ("rex: rex", "itself")]:
        with pytest.raises(StageError, match=msg):
            parse_chase(arg, 3, IDS, CREATURES)
    chases = chase({}, "rex", ("bob",))
    assert chase(chases, "rex", ("amy",)) == {"rex": ("amy",)} and chase(chases, "rex", ()) == {}


def actors(**xs):
    return [Actor(cast_id=c, action="idle", start_pos=(x, 0.0), facing="camera", expression="neutral") for c, x in xs.items()]


def run(xs, way=0, travel_speed=0.0, seconds=1.0):
    acts, pos = actors(**xs), dict(xs)
    out = {a.cast_id: a for a in _chasers(acts, {"rex": ("bob", "amy")}, tuple(xs), (), pos, way, travel_speed, seconds, {}, 1, "s01")}
    return out["rex"], pos


def test_runs_toward_the_nearest_target():
    rex, pos = run({"rex": -2.0, "bob": 2.0, "amy": 1.2})
    assert rex.action == "run" and rex.facing == "right" and rex.end_pos[0] == pos["rex"]
    assert pos["amy"] - pos["rex"] >= MIN_GAP - 1e-9 and 1.8 <= rex.end_pos[0] - rex.start_pos[0] <= 4.0


def test_too_close_to_run_stands_facing_the_target():
    rex, pos = run({"rex": 0.0, "bob": 1.0, "amy": 2.0})
    assert rex.action == "idle" and rex.facing == "right" and rex.end_pos is None and pos["rex"] == 0.0


def test_travel_chaser_runs_behind_and_gains():
    rex, pos = run({"rex": 2.0, "bob": 0.0, "amy": 1.0}, way=1, travel_speed=2.5, seconds=2.0)
    start, end = rex.start_pos[0], rex.end_pos[0]
    assert start < 0.0 and rex.action == "run" and end > start  # behind the rearmost target, gaining
    assert 0.0 - end >= MIN_GAP - 1e-9 and pos["rex"] == end
    assert RUN_SPEED[0] <= 2.5 + (end - start) / 2.0 <= RUN_SPEED[1]


def test_travel_walk_pace_keeps_the_packs_action():
    rex, _ = run({"rex": 2.0, "bob": 0.0, "amy": 1.0}, way=1, travel_speed=1.2, seconds=2.0)
    assert rex.action == "idle" and rex.start_pos[0] == rex.end_pos[0] < 0.0  # the pack's action, in place behind it
    assert WALK_SPEED[0] <= 1.2 <= WALK_SPEED[1]


def test_plan_a_chase_validates():
    """end to end: a cat chases bob down a road (a run, so a travel shot) and across a street (no travel)"""
    from pipeline.scribble.schemas import SeriesModel
    from pipeline.scribble.stages import shots
    from pipeline.scribble.validate import validate
    from pipeline.tests.test_shots import phrases_for
    series = SeriesModel.model_validate({
        "slug": "chase", "title": "Chase", "created_at": "2026-11-16T10:00:00Z", "voice": {"voice_name": "Brian"},
        "style": {"preset": "default"},
        "cast": [{"id": "bob", "name": "Bob", "outfit_color": "#3a7bd5", "eyes": "dots"},
                 {"id": "tom", "name": "Tom", "body": "cat", "outfit_color": "#3a7bd5", "eyes": "dots"}]})
    md = ("# C\n\n@set dirt_road\n@cast bob, tom\n@chase tom: bob\nBob ran down the road as fast as he could go today.\n"
          "@set street\nBob stood there. Then Bob ran.\n@chase tom: none\nTom sat.\n")
    story = shots.plan(md, phrases_for(md), series, 1, widths={"cat": 0.339})
    assert not validate(story, phrases_for(md), {"bob", "tom"})
    tom = [(s.travel is not None, a) for s in story.shots for a in s.actors if a.cast_id == "tom"]
    assert any(t and a.action == "run" for t, a in tom) or any(a.action == "run" for _, a in tom), tom
