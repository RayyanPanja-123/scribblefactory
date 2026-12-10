"""library sets, World Items, voice presets and worlds: load, save, delete, and who uses them."""

from . import db
from .schemas.sets import stage_clearance_problems
from .schemas import (BUILTIN_SETS, CustomSet, SetLibrary, VoicePreset, VoicePresetLibrary, World, WorldLibrary, WorldObject, WorldObjectLibrary)
from .io_catalog import (_load_library, _put, _remove, prop_kinds)
from .io_series import (SERIES_FILE, _stories_with, load_series, series_dirs)


def load_sets(library) -> SetLibrary:
    """library/sets.json (custom sets, shared by every series); none yet: an empty library"""
    return _load_library(library, "sets.json", SetLibrary)


def load_objects(library) -> WorldObjectLibrary:
    """library/objects.json: reusable geometry and capabilities for large scene objects."""
    return _load_library(library, "objects.json", WorldObjectLibrary)


def world_object_kinds(library) -> dict[str, WorldObject]:
    """World Object definitions by id; set instances are validated against this catalog by callers."""
    return {o.id: o for o in load_objects(library).objects}


def save_object(library, obj: WorldObject) -> None:
    """add or replace a world object; ValueError when the prop it is held as (pickup) is no prop"""
    if obj.prop and obj.prop not in prop_kinds(library):
        raise ValueError(f"prop {obj.prop!r} (held after pickup) is not a prop on the Props page")
    _put(library, "objects.json", load_objects(library), "objects", obj)


def object_users(library, object_id: str) -> list[str]:
    """"<slug>/<part id>" for every story.md with an "@item <tag>: <object_id> ..." line, and "set <id>" for every
    custom set placing it"""
    def places(line: str) -> bool:
        head, sep, rest = line.partition(":")
        return line.startswith("@item ") and bool(sep) and rest.split()[:1] == [object_id]
    return _stories_with(library, places) + [f"set {s.id}" for s in load_sets(library).sets
                                             if any(i.object == object_id for i in s.objects)]


def delete_object(library, object_id: str) -> None:
    """remove a World Item; refused (ValueError) while any story's @item or any set places it"""
    _remove(library, "objects.json", load_objects(library), "objects", object_id,
            ("used by", lambda: object_users(library, object_id)))


def load_voice_presets(library) -> VoicePresetLibrary:
    """library voice presets (catalog voice_presets); not in LIBRARY_FILES: no stage hashes it, tts.extra_inputs does"""
    return VoicePresetLibrary.model_validate({"voice_presets": db.get_catalog(library, "voice_presets")})


def save_voice_preset(library, preset: VoicePreset) -> None:
    """add or replace a voice preset"""
    _put(library, "voice_presets.json", load_voice_presets(library), "voice_presets", preset)


def voice_preset_users(library, preset_id: str) -> list[str]:
    """"<series>" (narrator) or "<series>/<cast id>" for every voice whose fx uses this preset"""
    used = []
    for d in series_dirs(library):
        s = load_series(d / SERIES_FILE)
        if s.voice.tts and s.voice.tts.fx and s.voice.tts.fx.preset == preset_id:
            used.append(d.name)
        used += [f"{d.name}/{c.id}" for c in s.cast if c.voice and c.voice.fx and c.voice.fx.preset == preset_id]
    return used


def delete_voice_preset(library, preset_id: str) -> None:
    """remove a voice preset; refused (ValueError) while a series' narrator or a cast voice uses it"""
    _remove(library, "voice_presets.json", load_voice_presets(library), "voice_presets", preset_id,
            ("used by", lambda: voice_preset_users(library, preset_id)))


def set_kinds(library) -> dict[str, str]:
    """every name @set can use -> "indoor" | "outdoor": the built-ins, then the library's custom sets"""
    return {**BUILTIN_SETS, **{s.id: s.kind for s in load_sets(library).sets}}


def set_weather(library) -> dict:
    """custom set id -> its default_weather (Weather or None); built-in sets start clear"""
    return {s.id: s.default_weather for s in load_sets(library).sets}


def set_trails(library) -> dict:
    """custom set id -> its Trail (only the sets that have one): what `@do climb` follows"""
    return {s.id: s.trail for s in load_sets(library).sets if s.trail}


def outdoor_sets(library) -> set[str]:
    """the sets that can scroll (travel shots)"""
    return {k for k, v in set_kinds(library).items() if v == "outdoor"}


def set_users(library, set_id: str) -> list[str]:
    """"<slug>/<part id>" for every story.md in the library with an @set <set_id> line"""
    return _stories_with(library, lambda line: line == f"@set {set_id}")


def save_set(library, custom: CustomSet) -> None:
    """add or replace a custom set; ValueError when a piece breaks the engine's stage clearance (it would fail to render)"""
    if problems := stage_clearance_problems(custom.pieces):
        raise ValueError(f"set {custom.id!r}: " + "; ".join(problems))
    _put(library, "sets.json", load_sets(library), "sets", custom)


def delete_set(library, set_id: str) -> None:
    """remove a custom set; refused (ValueError) while any story uses it or a world places it"""
    _remove(library, "sets.json", load_sets(library), "sets", set_id, ("used by", lambda: set_users(library, set_id)),
            ("placed in world", lambda: [w.id for w in load_worlds(library).worlds if any(p.set == set_id for p in w.places)]))


def load_worlds(library) -> WorldLibrary:
    """worlds (library/worlds.json): places on one map, shared by every series; none yet: an empty library"""
    return _load_library(library, "worlds.json", WorldLibrary)


def world_of_set(library, set_id: str) -> World | None:
    """the first world that places this set, or None (a set may be a place of several worlds)"""
    return next((w for w in load_worlds(library).worlds if any(p.set == set_id for p in w.places)), None)


def save_world(library, world: World) -> None:
    """add or replace a world; ValueError when a place's set is unknown. The same set may be a place of other worlds;
    the schema still rejects it twice inside this one."""
    known = set_kinds(library)
    if missing := [p.set for p in world.places if p.set not in known]:
        raise ValueError(f"unknown set {missing[0]!r} (sets: {', '.join(known)})")
    _put(library, "worlds.json", load_worlds(library), "worlds", world)


def delete_world(library, world_id: str) -> None:
    """remove a world; its sets stay (and draw alone again)"""
    _remove(library, "worlds.json", load_worlds(library), "worlds", world_id)
