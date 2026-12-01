"""Add the Great Reset seeds (pipeline/scribble/seed/great-reset-{props,objects,creatures}.json, built by
scripts/gen_great_reset.py) to a library. Add only: an id that already exists is left alone.
Usage: python scripts/seed_great_reset.py <library dir>   (try it on a copy of the library first)"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomCreature, CustomProp, WorldObject  # noqa: E402

SEED = Path(__file__).resolve().parents[1] / "pipeline/scribble/seed"


def seed(library) -> list[str]:
    load = lambda k: json.loads((SEED / f"great-reset-{k}.json").read_text(encoding="utf-8"))[k]
    added = []
    for key, have, model, save in (("props", set(io.prop_kinds(library)), CustomProp, io.save_prop),
                                   ("objects", set(io.world_object_kinds(library)), WorldObject, io.save_object),
                                   ("creatures", {c.id for c in io.load_creatures(library).creatures}, CustomCreature, io.save_creature)):
        for d in load(key):
            if d["id"] not in have:
                save(library, model(**d))
                added.append(f"{key[:-1]} {d['id']}")
    return added


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))) or "nothing to add")
