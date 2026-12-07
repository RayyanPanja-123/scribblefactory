"""Generic catalog access (rows of the database, db.py): load / put / remove, and the bytes a part's hashes cover."""

import json
import re
from pathlib import Path
from . import db
from .schemas import (ActionLibrary, CreatureLibrary, PropLibrary,
                      SetLibrary, WardrobeLibrary, WorldLibrary, WorldObjectLibrary)
from .io_series import (series_bytes)


# The library's custom items, one catalog per kind (db.CATALOG_KINDS, engine/page/library.js KINDS), still named by
# their old file. A part's stage and render hashes cover only the rows it uses (used_catalog_bytes): a new library
# item changes nothing for the parts that don't name it.
LIBRARY_FILES = ["props.json", "sets.json", "objects.json", "creatures.json", "actions.json", "wardrobe.json", "worlds.json"]


LIBRARY_MODELS = {"props": PropLibrary, "sets": SetLibrary, "objects": WorldObjectLibrary, "creatures": CreatureLibrary,
                  "actions": ActionLibrary, "wardrobe": WardrobeLibrary, "worlds": WorldLibrary}


# ---- the six shared catalogs (props, creatures, wardrobe, actions, sets, objects): catalog_item rows (db.py) ----

def _load_library(library, file: str, model, seed: Path | None = None):
    """the catalog <file> names (props.json: props); no items: the seed when there is one, else an empty catalog"""
    # ponytail: no items reads as "never written", so deleting every wardrobe item brings the starter set back
    kind = file.removesuffix(".json")
    items = db.get_catalog(library, kind)
    if not items and seed:
        return model.model_validate_json(seed.read_bytes())
    return model.model_validate({kind: items})


def _write_library(library, lib, field: str) -> None:
    db.put_catalogs(library, {field: [x.model_dump(mode="json") for x in getattr(lib, field)]})


def catalog_bytes(library, file: str) -> bytes | None:
    """the catalog as its old library/<file> held it, byte for byte (None: no items, as a missing file was), so the
    stage and frame hashes over it stay what they were before the database"""
    kind = file.removesuffix(".json")
    items = db.get_catalog(library, kind)
    if not items:
        return None
    version = LIBRARY_MODELS[kind].model_fields["schema_version"].default  # the rows are model dumps already
    return (json.dumps({"schema_version": version, kind: items}, indent=2, ensure_ascii=False) + "\n").encode()


ID_TOKEN = re.compile(r"[a-z0-9]+(?:[_-][a-z0-9]+)*")  # what a catalog id (Slug, WardrobeId) can be


def used_catalog_bytes(library, file: str, part_dir) -> bytes | None:
    """catalog_bytes cut down to the rows part_dir can use: ids named anywhere in its story.md or its series (cast
    props, bodies, wardrobe; @set, @do, @hold, @item...), plus the World Items a used set places and the props a used
    World Item is held as. A word that only looks like an id keeps that row too (never misses one). None: no row
    is used (an empty catalog too)."""
    kind = file.removesuffix(".json")
    items = db.get_catalog(library, kind)
    if not items:
        return None
    pdir = Path(part_dir)
    text = (pdir / "story.md").read_text(encoding="utf-8") if (pdir / "story.md").is_file() else ""
    words = set(ID_TOKEN.findall(text + (series_bytes(pdir.parent) or b"").decode("utf-8", "replace")))
    for w in db.get_catalog(library, "worlds"):  # a used set is drawn with its world: the world and the sets around it count
        around = {p["set"] for p in w["places"]}
        if around & words:
            words |= around | {w["id"]}
    if kind in ("objects", "props"):  # reached through a used set / a used World Item
        sets = [s for s in db.get_catalog(library, "sets") if s["id"] in words]
        words |= {o["object"] for s in sets for o in s.get("objects", [])}
        if kind == "props":
            words |= {o["prop"] for o in db.get_catalog(library, "objects") if o["id"] in words and o.get("prop")}
    version = LIBRARY_MODELS[kind].model_fields["schema_version"].default
    used = [x for x in items if x["id"] in words]
    if not used:
        return None  # nothing used: as an empty catalog, so a first row it doesn't use changes nothing either
    return (json.dumps({"schema_version": version, kind: used}, indent=2, ensure_ascii=False) + "\n").encode()


def _put(library, file: str, lib, field: str, item):
    """add or replace item (same id) in lib.<field> and save the catalog; returns the item it replaced, or None"""
    items = getattr(lib, field)
    old = next((x for x in items if x.id == item.id), None)
    setattr(lib, field, [item if x.id == item.id else x for x in items] if old is not None else [*items, item])
    _write_library(library, lib, field)
    return old


def _remove(library, file: str, lib, field: str, item_id: str, *blockers) -> None:
    """remove item_id from lib.<field> and save the catalog. KeyError: it is not there. blockers: (verb, users)
    pairs, users() a list of names, tried in order: the first with any refuses (ValueError "<id> is still <verb> ...")"""
    items = getattr(lib, field)
    if not any(x.id == item_id for x in items):
        raise KeyError(item_id)
    for verb, users in blockers:
        if found := users():
            raise ValueError(f"{item_id} is still {verb} " + ", ".join(found))
    setattr(lib, field, [x for x in items if x.id != item_id])
    _write_library(library, lib, field)


def load_props(library) -> PropLibrary:
    """library/props.json (custom props, shared by every series); none yet: an empty library"""
    return _load_library(library, "props.json", PropLibrary)


def prop_kinds(library) -> list[str]:
    """every prop kind a cast member or @do can use: the ids in library/props.json"""
    return [p.id for p in load_props(library).props]
