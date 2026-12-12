"""Add the astronaut wardrobe (bubble helmet, suit, suit legs, moon boots, life-support pack) and dress the Moon Court
cast: Neil in the suit and helmet, the judge in a robe and the oversized judge wig, the lawyer in a suit with glasses and
a briefcase. New ids only; existing items and every other series stay as they are. Re-running rewrites these ids and
re-dresses the Moon Court cast (a changed look clears the cast's approval).
Usage: python scripts/seed_astronaut_wardrobe.py <library dir>   (try it on a copy of the library first)"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import WardrobeItem  # noqa: E402

DARK = "#241c1a"
GREY = "#9aa3b2"


def L(shape, anchor, pts, fill="$color", width=8, behind=False, **kw):
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "behind": behind} | kw


# clear bubble over the whole head, so every expression still reads; a collar ring, a ring light and comms ear pieces
ASTRONAUT_HELMET = dict(
    id="astronaut-helmet", name="Astronaut helmet", slot="headwear", colorable=True, default_color="#e8edf5",
    default_accent="#c4cad6", layers=[
        L("circle", "head", [[0, 8]], None, 10, r=214),
        L("line", "head", [[-150, -120], [-118, -152], [-62, -176]], "#ffffff", 9),
        L("line", "head", [[-176, -60], [-166, -92]], "#ffffff", 7),
        L("line", "head", [[120, 150], [150, 118]], "#ffffff", 6),
        L("poly", "head", [[-104, 180], [104, 180], [118, 232], [-118, 232]], "$color", 9),
        L("line", "head", [[-112, 206], [112, 206]], "$accent", 7),
        L("circle", "head", [[-214, 24]], "$accent", 8, r=26), L("circle", "head", [[214, 24]], "$accent", 8, r=26),
        L("rect", "head", [[-30, -236], [30, -206]], "#f2c94c", 7)])

# white suit torso and puffy sleeves, a chest control box with coloured switches, gloves, a belt and a neck ring
ASTRONAUT_SUIT = dict(
    id="astronaut-suit", name="Astronaut suit", slot="top", colorable=True, default_color="#f4f5f8",
    default_accent="#c4cad6", layers=[
        L("poly", "neck", [[-104, 8], [104, 8], [114, 266], [-114, 266]], "$color", 9),
        L("poly", "neck", [[-52, -8], [52, -8], [60, 26], [-60, 26]], "$accent", 8),
        L("rect", "neck", [[-64, 84], [64, 168]], GREY, 7),
        L("circle", "neck", [[-34, 112]], "#e0483c", 5, r=10), L("circle", "neck", [[0, 112]], "#3b82d6", 5, r=10),
        L("circle", "neck", [[34, 112]], "#f2c94c", 5, r=10), L("line", "neck", [[-46, 146], [46, 146]], DARK, 6),
        L("line", "neck", [[-114, 238], [114, 238]], "$accent", 10),
        L("poly", "arms", [[-24, -8], [-15, -22], [0, -26], [15, -22], [24, -8], [24, 152], [-24, 152]], "$color", 9),
        L("rect", "arms", [[-27, 138], [27, 158]], "$accent", 8),
        L("circle", "hands", [[0, 4]], "#dfe3ec", 8, r=32)])

# puffy suit legs, knee bands: the same white as the suit so legs and torso read as one
ASTRONAUT_LEGS = dict(
    id="astronaut-legs", name="Astronaut suit legs", slot="legwear", colorable=True, default_color="#f4f5f8",
    default_accent="#c4cad6", layers=[
        L("poly", "legs", [[-30, -6], [30, -6], [32, 176], [-32, 176]], "$color", 9),
        L("line", "legs", [[-31, 104], [31, 104]], "$accent", 8)])

MOON_BOOTS = dict(
    id="moon-boots", name="Moon boots", slot="footwear", colorable=True, default_color="#f4f5f8",
    default_accent="#7a8494", layers=[
        L("poly", "feet", [[-26, -64], [26, -64], [28, -8], [58, -2], [60, 16], [-30, 16]], "$color", 9),
        L("rect", "feet", [[-32, 10], [62, 30]], "$accent", 8),
        L("line", "feet", [[-26, -44], [26, -44]], "$accent", 6)])

# a tall backpack that shows above and beside the shoulders
LIFE_PACK = dict(
    id="life-pack", name="Life-support pack", slot="back", colorable=True, default_color="#e8ebf2",
    default_accent="#9aa3b2", layers=[
        L("rect", "chest", [[-132, -150], [132, 110]], "$color", 10),
        L("rect", "chest", [[-96, -110], [96, 60]], "$accent", 7),
        L("circle", "chest", [[-56, -70]], "#3b82d6", 6, r=14), L("circle", "chest", [[56, -70]], "#e0483c", 6, r=14),
        L("line", "chest", [[-96, 30], [96, 30]], DARK, 5)])

ITEMS = [ASTRONAUT_HELMET, ASTRONAUT_SUIT, ASTRONAUT_LEGS, MOON_BOOTS, LIFE_PACK]

SERIES = "moon-court"


def dress(library) -> list[str]:
    path = Path(library) / "database" / "storage" / SERIES / io.SERIES_FILE
    s = io.load_series(path)
    wear = {
        "neil": {"top": {"style": "astronaut-suit", "color": "#f4f5f8"},
                 "headwear": {"kind": "astronaut-helmet", "color": "#e8edf5"},
                 "legwear": {"kind": "astronaut-legs", "color": "#f4f5f8"},
                 "footwear": {"id": "moon-boots", "color": "#f4f5f8"}, "back": {"id": "life-pack", "color": "#e8ebf2"},
                 "hair": {"id": "short_hair", "color": "#7a6a58"}},
        "judge": {"top": {"style": "robe", "color": "#1c1c24"}, "hair": {"id": "judge-wig", "color": "#f6f3ec"}},
        "lawyer": {"hair": {"id": "short_hair", "color": "#2a1f18"}, "face": [{"id": "round-glasses"}],
                   "footwear": {"id": "work-boots", "color": "#2a2a2a"}, "props": [{"kind": "briefcase", "hand": "right"}]},
    }
    s.cast = [io.CastMember.model_validate({**c.model_dump(mode="json"), **wear.get(c.id, {})}) for c in s.cast]
    io.save_series(path, s)
    return [f"dressed {c}" for c in wear]


def seed(library) -> list[str]:
    for d in ITEMS:
        io.save_wardrobe_item(library, WardrobeItem.model_validate(d))
    return [f"wardrobe {d['id']}" for d in ITEMS] + dress(library)


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))))
