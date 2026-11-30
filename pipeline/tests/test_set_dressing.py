"""Set dressing: piece labels, light shafts, cutaway grounds (schema rules; the drawing is engine/test/setdressing.test.mjs)."""

import pytest
from pydantic import ValidationError

from pipeline.scribble.schemas import CustomSet

BASE = {"id": "cell", "name": "Cell", "kind": "indoor", "floor": "#4a4e54", "back": "#5c626a"}
SIGN = {"shape": "box", "at": [0, 2, -2.5], "size": [2, 0.5, 0.05], "color": "#2d6fb3",
        "label": {"text": "CELL BLOCK C", "plate": "#f4efe4"}}


def test_label_shaft_cutaway_round_trip_and_defaults_stay_out_of_old_rows():
    s = CustomSet(**BASE, pieces=[SIGN], shafts=[{"at": [1, 3, -2.5]}], cutaway=6)
    dumped = s.model_dump(mode="json")
    assert dumped["pieces"][0]["label"]["size"] == 0.3 and dumped["shafts"][0]["angle"] == 25 and dumped["cutaway"] == 6
    old = CustomSet(**BASE).model_dump(mode="json")
    assert not {"shafts", "cutaway"} & set(old)  # sets saved before keep their exact bytes


@pytest.mark.parametrize("bad", [
    {"pieces": [{**SIGN, "shape": "cyl", "size": [0.3, 0.3, 1]}]},  # text only on a box
    {"shafts": [{"at": [0, 0, 0]}]},  # a beam starts above the floor
    {"cutaway": 0},
])
def test_rejects(bad):
    with pytest.raises(ValidationError):
        CustomSet(**BASE, **bad)
