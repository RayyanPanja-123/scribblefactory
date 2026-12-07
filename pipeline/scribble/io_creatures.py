"""library creatures, wardrobe items and characters: load, save, delete, body widths, and cast checks against them."""

from pathlib import Path
from . import db
from .schemas import (BUILTIN_CREATURES, BUILTIN_WARDROBE, CastMember,
                      JOINT_OF, CreatureLibrary, CustomCreature, WardrobeItem, WardrobeLibrary, worn)
from .io_catalog import (_load_library, _put, _remove)
from .io_series import (_cast_names, _cast_using, _clear_approvals)


def load_creatures(library) -> CreatureLibrary:
    """library/creatures.json (custom cast bodies, shared by every series); none yet: an empty library"""
    return _load_library(library, "creatures.json", CreatureLibrary)


def creature_bodies(library) -> dict[str, tuple[str, bool]]:
    """every creature a cast member can be: id -> (rig, has a stump); built-ins first, then library/creatures.json"""
    return {**BUILTIN_CREATURES, **{c.id: (c.rig, bool(c.parts.get("stump"))) for c in load_creatures(library).creatures}}


PX_WORLD = 1.6 / 1024  # world units per card canvas px (engine main.js CARD_H / CH)


# engine/page/creatures.js measure(def).half * PX_WORLD for the built-in creatures: half their width in world units
BUILTIN_CREATURE_HALF = {"chicken": 0.325, "cat": 0.339, "horse": 0.723, "monkey": 0.25, "snake": 0.602}


def creature_halves(library) -> dict[str, float]:
    """creature id -> half its width in world units (its widest reach from the centre line, any part), for stage
    spacing; humanoids are left out (the stickman's width)"""
    out = dict(BUILTIN_CREATURE_HALF)
    for c in load_creatures(library).creatures:
        if c.rig == "humanoid":
            continue
        reach = 0.0
        for part, shapes in c.parts.items():
            jx = 0.0 if part == "body" else c.joints.get(JOINT_OF[part], (0.0, 0.0))[0]
            for s in shapes:
                if s.shape in ("circle", "ellipse"):
                    m = max(s.r or 0, s.ry or 0)
                    xs = [s.pts[0][0] - m, s.pts[0][0] + m]
                else:
                    xs = [q[0] for q in s.pts]
                reach = max(reach, *(abs(x + jx) for x in xs))
        out[c.id] = round(reach * PX_WORLD, 3)
    return out


def cast_body_problems(cast, library, extra_wardrobe=()) -> list[str]:
    """'<cast id>: <problem>' for each body that is not built in or in library/creatures.json, each headless cast
    member whose creature has no stump, and each wardrobe problem (cast_wardrobe_problems). extra_wardrobe: items
    about to be added (a story package's)"""
    bodies, out = creature_bodies(library), []
    for c in cast:
        if c.body not in bodies:
            out.append(f"{c.id}: unknown body {c.body!r} ({', '.join(bodies)})")
        elif c.headless and c.body in bodies and not bodies[c.body][1]:
            out.append(f"{c.id}: headless, but creature {c.body!r} has no stump part")
    return out + cast_wardrobe_problems(cast, library, extra_wardrobe)


# the slots a creature can wear (custom items only: built-in hats are drawn for the stickman's head); keep equal to
# engine/page/creatures.js CREATURE_SLOTS
CREATURE_SLOTS = ("headwear", "face", "accessory", "back")


CREATURE_HINT = (f"a creature wears only custom {', '.join(CREATURE_SLOTS)} items (no top, legwear, footwear, hair, "
                 "facial hair or built-in hat); use @face or @do instead, or design a creature with it drawn in "
                 "(Creatures page)")


def creature_wardrobe(cast, bodies) -> dict[str, tuple[str, dict[str | None, list[str]]]]:
    """cast id -> (rig, {look name, None for its own: ["<slot> <id>", ...]}) for each cast member whose body is not a
    humanoid, listing only what the engine leaves out: every slot but CREATURE_SLOTS, and built-in items. bodies:
    creature_bodies(). A plain top is every member's default (its colour paints the creature): not listed."""
    out = {}
    for c in cast:
        rig = bodies.get(c.body, ("humanoid",))[0]
        if rig != "humanoid":
            out[c.id] = (rig, {k: [f"{s} {w}" for s, w in worn(m) if (s, w) != ("top", "plain")
                                   and (s not in CREATURE_SLOTS or w in BUILTIN_WARDROBE)]
                               for k, m in [(None, c), *c.looks.items()]})
    return out


def cast_wardrobe_problems(cast, library, extra_wardrobe=()) -> list[str]:
    """'<cast id>: <problem>' for each worn wardrobe id (own or a look's) that is unknown or in the wrong slot"""
    items, out = {**wardrobe_slots(library), **{w.id: w.slot for w in extra_wardrobe}}, []
    for c in cast:
        for slot, wid in dict.fromkeys(c.wardrobe()):
            if wid not in items:
                choices = [k for k, v in items.items() if v == slot]
                out.append(f"{c.id}: unknown {slot} {wid!r} ({', '.join(choices) or 'none in the wardrobe yet'})")
            elif items[wid] != slot:
                out.append(f"{c.id}: {wid!r} is a {items[wid]}, not a {slot}")
    return out


# the starter wardrobe (hair, beards, crowns, robes...): a library without its own wardrobe.json uses it; the first
# save writes it into the library, where it can be edited like any custom item (engine/render.mjs falls back too)
WARDROBE_SEED = Path(__file__).parent / "seed" / "wardrobe.json"


def load_wardrobe(library) -> WardrobeLibrary:
    """library/wardrobe.json (custom clothing, hair and cosmetics, shared by every series); none yet: the seed"""
    return _load_library(library, "wardrobe.json", WardrobeLibrary, WARDROBE_SEED)


def wardrobe_slots(library) -> dict[str, str]:
    """every wardrobe id a cast slot can use -> its slot: the built-ins, then library/wardrobe.json"""
    return {**{k: v[0] for k, v in BUILTIN_WARDROBE.items()}, **{w.id: w.slot for w in load_wardrobe(library).wardrobe}}


def wardrobe_wearers(library, item_id: str) -> list[tuple[Path, str]]:
    """(series.json, cast id) for every cast member, in every series of the library, wearing this item in any look"""
    return _cast_using(library, "wardrobe", item_id)


# ---- characters: library cast templates (catalog kind "characters"), copied into a series with its cast route ----

def load_characters(library) -> list[CastMember]:
    return [CastMember.model_validate(x) for x in db.get_catalog(library, "characters")]


def save_character(library, c: CastMember) -> None:
    """add or replace a template; an approval is a series' own, so a template never carries one"""
    c = c.model_copy(update={"approved_at": None})
    items = load_characters(library)
    items = [c if x.id == c.id else x for x in items] if any(x.id == c.id for x in items) else [*items, c]
    db.put_catalogs(library, {"characters": [x.model_dump(mode="json") for x in items]})


def delete_character(library, item_id: str) -> None:
    items = load_characters(library)
    if not any(x.id == item_id for x in items):
        raise KeyError(item_id)
    db.put_catalogs(library, {"characters": [x.model_dump(mode="json") for x in items if x.id != item_id]})


def save_wardrobe_item(library, item: WardrobeItem) -> list[str]:
    """add or replace a custom wardrobe item. A changed drawing changes the look of everyone wearing it: their cast
    approvals are cleared. Returns "<slug>/<cast id>" for each approval cleared."""
    lib = load_wardrobe(library)
    old = next((w for w in lib.wardrobe if w.id == item.id), None)
    if old and old.slot != item.slot and (worn := wardrobe_wearers(library, item.id)):
        raise ValueError(f"{item.id} is worn as a {old.slot} by {', '.join(cid for _, cid in worn)}: keep its slot")
    _put(library, "wardrobe.json", lib, "wardrobe", item)
    return _clear_approvals(wardrobe_wearers(library, item.id)) if old and old != item else []


def delete_wardrobe_item(library, item_id: str) -> None:
    """remove a custom wardrobe item; refused (ValueError) while any cast member wears it"""
    _remove(library, "wardrobe.json", load_wardrobe(library), "wardrobe", item_id,
            ("worn by", lambda: _cast_names(wardrobe_wearers(library, item_id))))


def creature_users(library, creature_id: str) -> list[tuple[Path, str]]:
    """(series.json, cast id) for every cast member, in every series of the library, with this body"""
    return _cast_using(library, "creatures", creature_id)


def save_creature(library, creature: CustomCreature) -> list[str]:
    """add or replace a creature. A changed drawing changes the look of every cast member with that body, so their
    approvals are cleared (like save_prop). Returns "<slug>/<cast id>" for each approval cleared."""
    old = _put(library, "creatures.json", load_creatures(library), "creatures", creature)
    changed = old and old.model_dump(exclude={"name"}) != creature.model_dump(exclude={"name"})
    return _clear_approvals(creature_users(library, creature.id)) if changed else []


def delete_creature(library, creature_id: str) -> None:
    """remove a creature; refused (ValueError) while any cast member has it as its body"""
    _remove(library, "creatures.json", load_creatures(library), "creatures", creature_id,
            ("the body of", lambda: _cast_names(creature_users(library, creature_id))))
