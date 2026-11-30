"""Add the Great Reset's custom actions and wardrobe (pipeline/scribble/seed/actions-library.json, wardrobe-library.json) to a
library. Add only: an id that already exists is left alone. Usage (project venv): python scripts/seed_actions_wardrobe.py <library dir>
(rebuild the seeds with scripts/build_actions_seed.py and scripts/build_wardrobe_seed.py)"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.scribble import db  # noqa: E402
from pipeline.scribble.schemas import ActionLibrary, WardrobeLibrary  # noqa: E402

SEED = ROOT / "pipeline/scribble/seed"


def seed(library) -> list[str]:
    """read the real catalog rows (io.save_wardrobe_item would first copy the starter wardrobe into an empty catalog)"""
    added = []
    for kind, field, model, file in (("actions", "actions", ActionLibrary, "actions-library.json"), ("wardrobe", "wardrobe", WardrobeLibrary, "wardrobe-library.json")):
        rows = db.get_catalog(library, kind)
        have = {r["id"] for r in rows}
        new = [x for x in getattr(model.model_validate_json((SEED / file).read_bytes()), field) if x.id not in have]
        if new:
            db.put_catalogs(library, {kind: rows + [x.model_dump(mode="json") for x in new]})
        added += [f"{kind} {x.id}" for x in new]
    return added


if __name__ == "__main__":
    out = seed(Path(sys.argv[1]))
    print(f"{len(out)} added" if out else "nothing to add")
