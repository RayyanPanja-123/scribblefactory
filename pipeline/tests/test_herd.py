"""@herd <creature> <N> <action>: parsing, the herd state, and the extras it plans (stand, graze, wander, run, chase),
in a plain shot and a travel shot. The engine draws them as the library creature (engine/page/main.js drawExtras)."""
import pytest

from pipeline.scribble.stages.prep import herd, parse_herd
from pipeline.scribble.stages.runner import StageError
from pipeline.scribble.validate import RUN_SPEED, WALK_SPEED

from .test_extras import planned

BODIES = {"human": ("humanoid", False), "chicken": ("bird", True)}


def herds(s):
    return [e for e in s.extras if e.kind == "herd"]


def test_parse_herd_and_state():
    assert parse_herd("chicken 6 wander", 3, BODIES) == ("chicken", 6, "wander")
    assert parse_herd("chicken 4", 3, BODIES) == ("chicken", 4, "wander")  # wander by default
    assert parse_herd("chicken off", 3, BODIES) == ("chicken", 0, "wander")
    assert parse_herd("off", 3, BODIES) == (None, 0, "wander")
    for arg, msg in [("chicken", "expected"), ("chicken six", "expected"), ("chicken 13", "at most 12"),
                     ("chicken 3 fly", "not a herd action"), ("human 3", "humanoid"), ("dog 3", "unknown creature")]:
        with pytest.raises(StageError, match=msg):
            parse_herd(arg, 3, BODIES)
    state = herd({}, "chicken", 6, "wander")
    assert herd(state, "chicken", 3, "run") == {"chicken": {"n": 3, "action": "run"}}
    assert herd(state, "chicken", 0, "wander") == {} and herd(state, None, 0, "wander") == {}


@pytest.mark.parametrize("action, drawn", [("idle", "idle"), ("graze", "eat"), ("eat", "eat"), ("wander", "walk")])
def test_standing_herd_stays_behind_the_cast_and_validates(action, drawn):
    s = planned(f"# T\n\n@set office\n@cast fred\n@herd chicken 8 {action}\nFred spoke.\n").shots[0]
    h = herds(s)
    assert len(h) == 8 and {e.action for e in h} == {drawn} and all(e.body == "chicken" and e.top for e in h)
    assert all(e.start_pos[1] <= -1.8 for e in h)
    for row in ({e.start_pos[1] > -2.2 for e in h},):
        assert row == {True, False}  # two rows
    if drawn == "walk":
        for e in h:
            speed = abs(e.end_pos[0] - e.start_pos[0]) / ((s.end_frame - s.start_frame) / 30)
            assert WALK_SPEED[0] <= speed <= WALK_SPEED[1]


def test_herd_is_the_same_animals_in_the_same_spots_across_cuts_and_resets_on_a_set_change():
    story = planned("# T\n\n@set office\n@cast fred\n@herd chicken 5 graze\nFred spoke.\n\nFred sat.\n@set room\nFred left.\n")
    assert len(story.shots) >= 2
    assert all(herds(s) == herds(story.shots[0]) for s in story.shots if s.set == "office")
    assert not herds(story.shots[-1])  # a @set clears the herd, like a crowd


def test_herd_directive_changes_and_off():
    story = planned("# T\n\n@set office\n@cast fred\n@herd chicken 4 idle\nFred spoke.\n@herd chicken 2 graze\nFred sat.\n@herd off\nFred left.\n")
    assert len(herds(story.shots[0])) == 4 and len(herds(story.shots[-1])) == 0
    assert {len(herds(s)) for s in story.shots} >= {4, 2, 0}


def test_running_herd_crosses_the_background_at_run_speed():
    s = planned("# T\n\n@set office\n@cast fred\n@herd chicken 6 run\nFred spoke.\n").shots[0]
    h = herds(s)
    assert len(h) == 6 and {e.action for e in h} == {"run"}
    secs = (s.end_frame - s.start_frame) / 30
    for e in h:
        dx = e.end_pos[0] - e.start_pos[0]
        assert abs(e.start_pos[0]) >= 2.0 and e.facing == ("right" if dx > 0 else "left")
        assert RUN_SPEED[0] <= abs(dx) / secs <= RUN_SPEED[1]


def test_chasing_herd_runs_toward_the_cast():
    s = planned("# T\n\n@set office\n@cast fred\n@do fred: wave\n@herd chicken 4 chase\nFred waved.\n").shots[0]
    # fred stands at x 0 or right of it: the herd runs from the left toward him (or the mirror)
    cast_x = sum(a.start_pos[0] for a in s.actors) / len(s.actors)
    for e in herds(s):
        toward = (e.end_pos[0] - e.start_pos[0]) * (cast_x if cast_x else 1)
        assert toward > 0 or cast_x == 0


@pytest.mark.parametrize("action", ["run", "chase"])
def test_running_herd_in_a_travel_shot_runs_the_travel_way(action):
    story = planned(f"# T\n\n@set dirt_road\n@cast fred, amy\n@herd chicken 3 {action}\nFred ran on and on and on.\n", 0.5)
    for s in story.shots:
        assert s.travel is not None and len(herds(s)) == 3
        for e in herds(s):
            assert e.facing == s.actors[0].facing and e.action == "run" and e.start_pos[1] <= -0.6


def test_standing_herd_is_left_out_of_a_travel_shot():
    story = planned("# T\n\n@set dirt_road\n@cast fred, amy\n@herd chicken 3 graze\nFred ran on and on and on.\n", 0.5)
    assert all(s.travel is not None and not herds(s) for s in story.shots)
