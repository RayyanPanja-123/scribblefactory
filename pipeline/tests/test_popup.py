import pytest

from pipeline.scribble.stages.prep import parse_stage_fx
from pipeline.scribble.stages.runner import StageError


def test_popup_parses_color_pos_text_and_duration():
    fx = parse_stage_fx("popup green top LOAN APPROVED for 1.5", 7)
    assert fx == {"kind": "popup", "frames": 45, "color": "green", "pos": "top", "text": "LOAN APPROVED"}
    assert parse_stage_fx("popup CREDIT SCORE: 142", 1)["color"] == "red"


@pytest.mark.parametrize("arg", ["popup", "popup red", "popup hi for", "popup hi for 99", "popup " + "x" * 61])
def test_popup_rejects_bad_input(arg):
    with pytest.raises(StageError):
        parse_stage_fx(arg, 3)
