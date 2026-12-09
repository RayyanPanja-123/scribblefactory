"""The six shared library catalogs (props, creatures, wardrobe, actions, sets, objects)."""

import inspect
import io
import os
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

from api.core import lib
from api.events import publish
from api.jobs import check_no_jobs
from pipeline.scribble.io import (
    delete_action,
    delete_character,
    delete_creature,
    delete_object,
    delete_prop,
    delete_set,
    delete_voice_preset,
    delete_wardrobe_item,
    delete_world,
    load_actions,
    load_characters,
    load_creatures,
    load_objects,
    load_props,
    load_sets,
    load_voice_presets,
    load_wardrobe,
    load_worlds,
    save_action,
    save_character,
    save_creature,
    save_object,
    save_prop,
    save_set,
    save_voice_preset,
    save_wardrobe_item,
    save_world,
)
from pipeline.scribble.schemas import (
    ACTIONS,
    BUILTIN_CREATURES,
    BUILTIN_SETS,
    BUILTIN_WARDROBE,
    CastMember,
    CreatureRig,
    CustomAction,
    CustomCreature,
    CustomProp,
    CustomSet,
    SetKind,
    Slug,
    VoicePreset,
    VoicePresetId,
    WardrobeId,
    WardrobeItem,
    WardrobeSlotName,
    World,
    WorldObject,
    actions_with,
)

router = APIRouter()


# ---------------- props (library/props.json, shared by every series) ----------------

class PropCatalog(BaseModel):
    custom: list[CustomProp]
    cleared: list[str] = []  # after a save: "<slug>/<cast id>" approvals cleared because the drawing changed


def prop_catalog(cleared=()) -> PropCatalog:
    return PropCatalog(custom=load_props(lib()).props, cleared=list(cleared))


def library_routes(kind: str, one: str, noun: str, catalog, save, delete, model, id_type=Slug) -> None:
    """GET /api/<kind>, PUT and DELETE /api/<kind>/{item_id}: one shared catalog, library/<kind>.json. Every render
    reads it, so nothing changes while a job runs. A save can clear cast approvals (its drawing changed): those
    series hear about it too. one: the route names (put_<one>, remove_<one>); noun: for the 404."""
    response_model = inspect.signature(catalog).return_annotation

    def put(item_id: id_type, body: model):
        if body.id != item_id:
            raise HTTPException(409, f"body id {body.id!r} does not match {item_id!r}")
        check_no_jobs()
        lib().mkdir(parents=True, exist_ok=True)
        try:
            cleared = save(lib(), body) or []
        except ValueError as e:
            raise HTTPException(409, str(e))
        publish(f"{kind}-changed", {"id": item_id})
        for slug in {c.split("/")[0] for c in cleared}:
            publish("series-changed", {"slug": slug})
        return catalog(cleared) if cleared else catalog()

    def remove(item_id: id_type):
        check_no_jobs()
        try:
            delete(lib(), item_id)
        except KeyError:
            raise HTTPException(404, f"no {noun} {item_id!r}")
        except ValueError as e:
            raise HTTPException(409, str(e))
        publish(f"{kind}-changed", {"id": item_id})
        return catalog()

    router.get(f"/api/{kind}", response_model=response_model, name=f"get_{kind}")(lambda: catalog())
    router.put(f"/api/{kind}/{{item_id}}", response_model=response_model, name=f"put_{one}")(put)
    router.delete(f"/api/{kind}/{{item_id}}", response_model=response_model, name=f"remove_{one}")(remove)


library_routes("props", "prop", "custom prop", prop_catalog, save_prop, delete_prop, CustomProp)


# ---------------- creatures (library/creatures.json, shared by every series) ----------------

class BuiltinCreature(BaseModel):
    id: str
    rig: CreatureRig


class CreatureCatalog(BaseModel):
    builtin: list[BuiltinCreature]  # drawn by engine/page/creatures.js BUILTIN (the editor previews them from there)
    custom: list[CustomCreature]
    cleared: list[str] = []  # after a save: "<slug>/<cast id>" approvals cleared because the drawing changed


def creature_catalog(cleared=()) -> CreatureCatalog:
    return CreatureCatalog(builtin=[BuiltinCreature(id=k, rig=v[0]) for k, v in BUILTIN_CREATURES.items()],
                           custom=load_creatures(lib()).creatures, cleared=list(cleared))


library_routes("creatures", "creature", "custom creature", creature_catalog, save_creature, delete_creature,
               CustomCreature)


# ---------------- wardrobe (library/wardrobe.json: clothing, hair, cosmetics, shared by every series) ----------------

class BuiltinWardrobeItem(BaseModel):
    id: str
    name: str
    slot: WardrobeSlotName


class WardrobeCatalog(BaseModel):
    builtin: list[BuiltinWardrobeItem]  # hand-drawn by engine/page/stickman.js: read only
    custom: list[WardrobeItem]
    cleared: list[str] = []  # after a save: "<slug>/<cast id>" approvals cleared because the drawing changed


def wardrobe_catalog(cleared=()) -> WardrobeCatalog:
    return WardrobeCatalog(builtin=[BuiltinWardrobeItem(id=k, slot=v[0], name=v[1]) for k, v in BUILTIN_WARDROBE.items()],
                           custom=load_wardrobe(lib()).wardrobe, cleared=list(cleared))


library_routes("wardrobe", "wardrobe_item", "custom wardrobe item", wardrobe_catalog, save_wardrobe_item,
               delete_wardrobe_item, WardrobeItem, WardrobeId)


# ---------------- actions (library/actions.json: custom moves, shared by every series) ----------------

class ActionCatalog(BaseModel):
    builtin: list[str]  # code in the engine (schemas ACTIONS); @do may ask for those with the "do" trait
    do: list[str]       # the built-ins @do accepts
    custom: list[CustomAction]


def action_catalog() -> ActionCatalog:
    return ActionCatalog(builtin=list(ACTIONS), do=sorted(actions_with("do")), custom=load_actions(lib()).actions)


library_routes("actions", "action", "custom action", action_catalog, save_action, delete_action, CustomAction)


# ---------------- sets (library/sets.json, shared by every series) ----------------

class BuiltinSet(BaseModel):
    id: str
    kind: SetKind


class SetCatalog(BaseModel):
    builtin: list[BuiltinSet]
    custom: list[CustomSet]


def set_catalog() -> SetCatalog:
    return SetCatalog(builtin=[BuiltinSet(id=k, kind=v) for k, v in BUILTIN_SETS.items()], custom=load_sets(lib()).sets)


library_routes("sets", "set", "custom set", set_catalog, save_set, delete_set, CustomSet)


# ---------------- worlds (library/worlds.json: sets laid out on one map, shared by every series) ----------------

class WorldCatalog(BaseModel):
    worlds: list[World]


def world_catalog() -> WorldCatalog:
    return WorldCatalog(worlds=load_worlds(lib()).worlds)


library_routes("worlds", "world", "world", world_catalog, save_world, delete_world, World)


# ---------------- world objects (library/objects.json, shared by every series) ----------------

class WorldObjectCatalog(BaseModel):
    objects: list[WorldObject]


def object_catalog() -> WorldObjectCatalog:
    return WorldObjectCatalog(objects=load_objects(lib()).objects)


library_routes("objects", "object", "world object", object_catalog, save_object, delete_object, WorldObject)


# pictures of a world object's image shapes: library/images/objects/<id>/<name>; the engine fetches them from here
# (the dashboard preview) or from render.mjs (/lib/objects/<id>/<name>)
MAX_IMAGE_BYTES = 2 * 2**20
IMAGE_FORMATS = {".png": "PNG", ".jpg": "JPEG", ".webp": "WEBP"}


def _image_file(object_id: Slug, name: str) -> Path:
    if not re.fullmatch(r"[a-z0-9]+([_-][a-z0-9]+)*\.(png|jpg|webp)", name) or len(name) > 60:
        raise HTTPException(422, "image name: lowercase letters, digits, - or _, ending .png, .jpg or .webp")
    return lib() / "images" / "objects" / object_id / name


@router.put("/api/objects/{object_id}/images/{name}")
async def put_object_image(object_id: Slug, name: str, request: Request):
    """Raw image body (no multipart dep): png, jpg or webp up to 2 MB, shrunk to fit 1024 px, kept in the name's format."""
    f = _image_file(object_id, name)
    if object_id not in {o.id for o in load_objects(lib()).objects}:
        raise HTTPException(404, f"no world object {object_id!r}")
    data = await request.body()
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, f"image is over {MAX_IMAGE_BYTES // 2**20} MB")
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception:
        raise HTTPException(415, "not an image file")
    fmt = IMAGE_FORMATS[f.suffix]
    img.thumbnail((1024, 1024))
    if fmt == "JPEG":
        img = img.convert("RGB")
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name("." + f.name + ".tmp")
    img.save(tmp, fmt)
    os.replace(tmp, f)
    publish("objects-changed", {"id": object_id})
    return {"name": name}


@router.get("/api/objects/{object_id}/images/{name}")
def get_object_image(object_id: Slug, name: str):
    f = _image_file(object_id, name)
    if not f.is_file():
        raise HTTPException(404, f"no image {name!r} on {object_id!r}")
    return FileResponse(f, headers={"Cache-Control": "no-cache"})


@router.delete("/api/objects/{object_id}/images/{name}")
def remove_object_image(object_id: Slug, name: str):
    f = _image_file(object_id, name)
    obj = next((o for o in load_objects(lib()).objects if o.id == object_id), None)
    used = obj and any(sh.src == name for sh in [*obj.shapes, *(x for v in obj.views.values() for x in v.shapes)])
    if used:
        raise HTTPException(409, f"{name} is still drawn by a shape of {object_id}")
    f.unlink(missing_ok=True)
    publish("objects-changed", {"id": object_id})
    return {"name": name}


# ---------------- voice presets (catalog voice_presets: the effect of a TTS voice, shared by every series) ----------------

class VoicePresetCatalog(BaseModel):
    presets: list[VoicePreset]


def voice_preset_catalog() -> VoicePresetCatalog:
    return VoicePresetCatalog(presets=load_voice_presets(lib()).voice_presets)


library_routes("voice_presets", "voice_preset", "voice preset", voice_preset_catalog, save_voice_preset,
               delete_voice_preset, VoicePreset, id_type=VoicePresetId)


# ---------------- characters (library cast templates: copied into a series with POST /api/series/{slug}/cast) ----------------

class CharacterCatalog(BaseModel):
    custom: list[CastMember]
    cleared: list[str] = []  # always empty: a template is nobody's render (same shape as the other catalogs)


def character_catalog(cleared=()) -> CharacterCatalog:
    return CharacterCatalog(custom=load_characters(lib()), cleared=list(cleared))


library_routes("characters", "character", "library character", character_catalog, save_character, delete_character,
               CastMember)
