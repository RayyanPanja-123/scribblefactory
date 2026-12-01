"""The Great Reset's actions and wardrobe seeds: valid, the reaction actions the Check names exist, the loader adds only."""
import importlib.util
from pathlib import Path

from pipeline.scribble import db, io
from pipeline.scribble.schemas import ActionLibrary, WardrobeLibrary

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "pipeline/scribble/seed"
REACTIONS = {"shock-jump", "double-take", "facepalm", "sigh-slump", "smug-nod", "nervous-fidget", "lean-in", "point-quick"}


def loader():
    spec = importlib.util.spec_from_file_location("seed_aw", ROOT / "scripts/seed_actions_wardrobe.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_seeds_are_valid_and_complete():
    acts = ActionLibrary.model_validate_json((SEED / "actions-library.json").read_bytes()).actions
    wardrobe = WardrobeLibrary.model_validate_json((SEED / "wardrobe-library.json").read_bytes()).wardrobe
    assert REACTIONS <= {a.id for a in acts}
    assert all(a.use_for for a in acts), "every action says when to use it"
    assert len(acts) >= 50 and len(wardrobe) >= 100
    assert {w.slot for w in wardrobe} == {"hair", "facial_hair", "headwear", "top", "legwear", "footwear", "back", "accessory", "face"}


def test_loader_adds_only(tmp_path):
    seed = loader().seed
    first = seed(tmp_path)
    assert first and not seed(tmp_path), "a second run finds nothing to add"
    assert "short_hair" in io.wardrobe_slots(tmp_path) and "shock-jump" in io.custom_actions(tmp_path)
    rows = db.get_catalog(tmp_path, "wardrobe")  # the starter wardrobe was not copied in beside the seed
    assert len(rows) == len(WardrobeLibrary.model_validate_json((SEED / "wardrobe-library.json").read_bytes()).wardrobe)
