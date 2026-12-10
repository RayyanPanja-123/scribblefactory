"""Stage clearance is checked when a set is saved, with the same rule as the renderer (engine/page/builder.js place())."""
import re
from pathlib import Path

import pytest

from pipeline.scribble import io
from pipeline.scribble.schemas import CustomSet
from pipeline.scribble.schemas.sets import STAGE_BEHIND, STAGE_FRONT, STAGE_X, stage_clearance_problems

BASE = {"id": "dunes", "name": "Dunes", "kind": "outdoor", "floor": "#ecd8a0", "back": "#bfe6f7"}
PALM_LEAVES = {"shape": "ball", "at": [-2.5, 2.35, -1.3], "size": [0.55], "color": "#4fa35a"}  # reaches z -0.75: the bug that failed a render


def pieces(*ps):
    return CustomSet(**BASE, pieces=list(ps)).pieces


def test_numbers_match_the_engine():
    js = (Path(__file__).parents[2] / "engine/page/materials.js").read_text(encoding="utf-8")
    m = re.search(r"STAGE = \{ x: ([\d.]+), behind: (-?[\d.]+), front: ([\d.]+) \}", js)
    assert (STAGE_X, STAGE_BEHIND, STAGE_FRONT) == tuple(float(v) for v in m.groups())


def test_reach_not_just_centre_counts():
    assert len(stage_clearance_problems(pieces(PALM_LEAVES))) == 1
    assert not stage_clearance_problems(pieces({**PALM_LEAVES, "at": [-2.5, 2.35, -1.9]}))  # reaches -1.35
    assert not stage_clearance_problems(pieces({**PALM_LEAVES, "at": [-3.4, 2.35, -1.3]}))  # off the stage sides


@pytest.mark.parametrize("ok", [
    {"shape": "box", "at": [0, 0.02, 0], "size": [3, 0.05, 2], "color": "#8d5a4a"},  # a rug: floor decal
    {"shape": "box", "at": [0, -1, 0], "size": [3, 1.5, 2], "color": "#8d5a4a"},  # wholly below the floor
])
def test_exempt(ok):
    assert not stage_clearance_problems(pieces(ok))


def test_in_front_of_the_stage_is_refused_even_off_to_the_side():
    assert stage_clearance_problems(pieces({"shape": "box", "at": [5, 1, 0.5], "size": [1, 2, 1], "color": "#8d5a4a"}))


def test_save_set_refuses_it_with_a_useful_message(tmp_path):
    with pytest.raises(ValueError, match=r"pieces\[0\].*stage clearance.*z -1\.\d\d or further back"):
        io.save_set(tmp_path, CustomSet(**BASE, pieces=[PALM_LEAVES]))
    assert not io.load_sets(tmp_path).sets
    io.save_set(tmp_path, CustomSet(**BASE, pieces=[{**PALM_LEAVES, "at": [-2.5, 2.35, -1.9]}]))
    assert [s.id for s in io.load_sets(tmp_path).sets] == ["dunes"]
