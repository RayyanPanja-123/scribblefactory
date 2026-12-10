"""Add "inked" wardrobe items: the detailed cartoon look (layered tufts, collars, buttons, seams, soles, stitches) instead
of one flat shape per item. New ids (spiky-hair, button-shirt, work-boots, round-glasses, stitch-scar); the existing flat
items and every approved cast look stay as they are. Re-running rewrites these ids.
Usage: python scripts/seed_wardrobe_inked.py <library dir>   (try it on a copy of the library first)"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import WardrobeItem  # noqa: E402

DARK = "#241c1a"


def L(shape, anchor, pts, fill="$color", width=8, behind=False, **kw):
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "behind": behind} | kw


def tuft(angle, length, spread, base=118):
    """a spike on the head's top: base points on the skull, a tip `length` out along `angle` (degrees from straight up)"""
    a = math.radians(angle)
    tip = [round(length * math.sin(a)), round(-length * math.cos(a))]
    left = [round(base * math.sin(a - spread)), round(-base * math.cos(a - spread))]
    right = [round(base * math.sin(a + spread)), round(-base * math.cos(a + spread))]
    return L("poly", "head", [left, tip, right], "$color", 8)


SPIKY_HAIR = dict(
    id="spiky-hair", name="Spiky hair", slot="hair", colorable=True, default_color="#1d1a1c", default_accent="#4a4448", layers=[
        L("poly", "head", [[-157, -30], [-139, -80], [-103, -123], [-55, -150], [0, -160], [55, -150], [103, -123], [139, -80],
                           [157, -30], [140, -40], [100, -85], [40, -105], [-40, -105], [-100, -85], [-140, -40]], "$color", 8),
        *[tuft(a, ln, 0.26) for a, ln in ((-84, 190), (-64, 212), (-44, 228), (-24, 214), (-4, 236), (16, 220), (36, 232), (56, 212), (76, 196))],
        L("line", "head", [[-60, -150], [-52, -190]], "$accent", 5), L("line", "head", [[10, -158], [14, -215]], "$accent", 5),
        L("line", "head", [[62, -146], [78, -182]], "$accent", 5)])

BUTTON_SHIRT = dict(
    id="button-shirt", name="Button shirt", slot="top", colorable=True, default_color="#6f9a5a", default_accent="#3f5f35", layers=[
        L("poly", "neck", [[-96, 14], [96, 14], [104, 255], [-104, 255]], "$color", 8),
        L("line", "neck", [[0, 30], [0, 250]], "$accent", 5),
        *[L("circle", "neck", [[0, y]], "#f4efe2", 4, r=8) for y in (70, 118, 166, 214)],
        L("poly", "neck", [[-52, -8], [0, 40], [-8, 62], [-64, 14]], "$accent", 6),
        L("poly", "neck", [[52, -8], [0, 40], [8, 62], [64, 14]], "$accent", 6),
        L("rect", "neck", [[-80, 100], [-30, 148]], "$color", 5), L("line", "neck", [[-80, 116], [-30, 116]], "$accent", 4),
        L("line", "neck", [[-104, 236], [104, 236]], "$accent", 6),
        # sleeve: tapered, with a rounded shoulder, so it hugs the arm at any angle (a straight 52 px slab floated off the body)
        L("poly", "arms", [[-18, -6], [-12, -16], [0, -20], [12, -16], [18, -6], [16, 146], [-16, 146]], "$color", 7),
        L("line", "arms", [[-16, 128], [16, 128]], "$accent", 6)])

WORK_BOOTS = dict(
    id="work-boots", name="Work boots", slot="footwear", colorable=True, default_color="#8a5a34", default_accent="#e0c9a0", layers=[
        L("poly", "feet", [[-17, -72], [17, -72], [19, -8], [40, -4], [42, 10], [-20, 10]], "$color", 8),
        L("rect", "feet", [[-22, 6], [46, 22]], "$accent", 7),
        L("line", "feet", [[-14, -52], [14, -52]], "#241c1a", 4), L("line", "feet", [[-14, -36], [16, -36]], "#241c1a", 4),
        L("line", "feet", [[-14, -20], [18, -20]], "#241c1a", 4),
        L("line", "feet", [[-17, -72], [17, -72]], "#241c1a", 9)])

ROUND_GLASSES = dict(
    id="round-glasses", name="Round glasses", slot="face", colorable=False, default_color="#7a8794", default_accent="#e6f2fa", layers=[
        L("circle", "eyes", [[-52, 0]], "$accent", 7, r=42), L("circle", "eyes", [[52, 0]], "$accent", 7, r=42),
        L("line", "eyes", [[-10, -6], [10, -6]], DARK, 6), L("line", "eyes", [[-94, -4], [-150, -16]], DARK, 5),
        L("line", "eyes", [[94, -4], [150, -16]], DARK, 5),
        L("line", "eyes", [[-72, -22], [-48, -34]], "#ffffff", 4), L("line", "eyes", [[32, -22], [56, -34]], "#ffffff", 4)])

STITCH_SCAR = dict(
    id="stitch-scar", name="Stitched scar", slot="face", colorable=True, default_color="#b8322e", default_accent="#e9a89c", layers=[
        L("line", "face", [[-96, -66], [-24, 40]], "$accent", 12),
        L("line", "face", [[-96, -66], [-24, 40]], "$color", 6),
        *[L("line", "face", [[-96 + 18 * i - 14, -66 + 26 * i + 10], [-96 + 18 * i + 14, -66 + 26 * i - 10]], DARK, 4)
          for i in range(4)]])

ITEMS = [SPIKY_HAIR, BUTTON_SHIRT, WORK_BOOTS, ROUND_GLASSES, STITCH_SCAR]


def seed(library) -> list[str]:
    for d in ITEMS:
        io.save_wardrobe_item(library, WardrobeItem.model_validate(d))
    return [f"wardrobe {d['id']}" for d in ITEMS]


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))))
