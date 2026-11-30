"""The Olympus seeds (scripts/gen_great_reset.py -> seed/great-reset-*.json) validate, seed add-only into a library, and the
throne can be sat on while the gate opens and the scooter smokes."""
import json
import shutil
from pathlib import Path

from pipeline.scribble import io
from pipeline.scribble.schemas import CustomCreature, CustomProp, WorldObject

SEED = Path(__file__).parents[1] / "scribble" / "seed"
load = lambda k: json.loads((SEED / f"great-reset-{k}.json").read_text(encoding="utf-8"))[k]  # noqa: E731


def test_seeds_validate_with_the_olympus_pieces():
    props, objs, creatures = ([m(**d) for d in load(k)] for k, m in (("props", CustomProp), ("objects", WorldObject), ("creatures", CustomCreature)))
    assert {"pizza-box", "pizza-slice", "phone", "lightning-bolt", "gold-bag", "silver-coin-stack"} == {p.id for p in props}
    by = {o.id: o for o in objs}
    assert "sit" in by["throne"].capabilities and "seat" in by["throne"].anchors
    assert {"closed", "open"} <= set(by["golden-gate"].states) and by["golden-gate"].layer == "back"
    assert "smoking" in by["scooter"].states and by["scooter"].seats
    assert [c.id for c in creatures] == ["cerberus"]


def test_seeding_is_add_only(tmp_path):
    from scripts.seed_great_reset import seed  # noqa: PLC0415
    lib = tmp_path / "lib"
    lib.mkdir()
    assert len(seed(lib)) == 10 and seed(lib) == []
    assert "throne" in io.world_object_kinds(lib)
