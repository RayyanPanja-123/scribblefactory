"""Write pipeline/scribble/seed/wardrobe-library.json: the Great Reset's wardrobe (schema WardrobeItem).
Run (project venv): python scripts/build_wardrobe_seed.py
The 32 items the existing casts wear are copied verbatim from the pre-reset backup (a changed drawing would clear
those casts' approvals); every other item is new. Canvas px around an anchor: head radius 150, body 184 x 300,
legs 220, arms 175 (docs: schema WardrobeLayer). Head anchors turn with the face; pair anchors draw on both sides."""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline.scribble.schemas import WardrobeLibrary  # noqa: E402

BACKUP = ROOT / "library/_backups/great-reset-2026-11-29/wardrobe.json"
KEEP = """belt boots cape charro_hat charro_jacket crown delivery_cap epaulettes feather_cap glasses guard_helmet hood
laurel_wreath long_beard long_hair medium_hair_style military_coat moustache necklace robe saddle sandals rich_guy_shoes
short_beard short_hair skull_face stubble toga wild_hair winged_cap winged_sandals""".split()
SKIN = "#f4f1e8"
INK = "#1c1a1a"
ITEMS = []


# ---- layer helpers: fill "$color" / "$accent" / "#hex" / None (outline only) ----
def P(anchor, pts, fill="$color", w=8, behind=False):
    return dict(shape="poly", anchor=anchor, pts=[list(map(round, p)) for p in pts], fill=fill, width=w, behind=behind)


def Rc(anchor, a, b, fill="$color", w=8, behind=False):
    return dict(shape="rect", anchor=anchor, pts=[list(a), list(b)], fill=fill, width=w, behind=behind)


def C(anchor, c, r, fill="$color", w=6, behind=False):
    return dict(shape="circle", anchor=anchor, pts=[list(c)], r=r, fill=fill, width=w, behind=behind)


def E(anchor, c, rx, ry, rot=0, fill="$color", w=6, behind=False):
    return dict(shape="ellipse", anchor=anchor, pts=[list(c)], r=rx, ry=ry, rot=rot, fill=fill, width=w, behind=behind)


def Ln(anchor, pts, color=None, w=6, behind=False):
    return dict(shape="line", anchor=anchor, pts=[list(map(round, p)) for p in pts], fill=color, width=w, behind=behind)


def arc(cx, cy, rx, ry, a0, a1, n=12):
    """points on an ellipse arc, angle 0 = up, + clockwise (toward +x)"""
    return [(cx + rx * math.sin(math.radians(a0 + (a1 - a0) * i / n)), cy - ry * math.cos(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def mir(half):
    """half outline on the right side, top to bottom -> a closed full outline (left side mirrored)"""
    return list(half) + [(-x, y) for x, y in reversed(half)]


def item(id, name, slot, color, accent, layers, colorable=True):
    ITEMS.append(dict(id=id, name=name, slot=slot, default_color=color, default_accent=accent, colorable=colorable, layers=layers))


def dome(xr, top, base=62, n=14):
    return arc(0, base, xr, base - top, -90, 90, n)


# ================================================================ hair (anchor head: centre of the head)
def hair_cap(rout, ang, rin, ain):
    return arc(0, 0, rout, rout, -ang, ang, 16) + arc(0, 0, rin, rin, ain, -ain, 10)


item("bald", "Bald", "hair", "#f4f1e8", "#d8d2c0", [Ln("head", [(-60, -118), (-24, -136)], "#ffffff", 7), Ln("head", [(-14, -140), (6, -142)], "#ffffff", 5)])
item("buzz_cut", "Buzz cut", "hair", "#3b2a1a", "#2a1c10", [P("head", hair_cap(156, 104, 128, 78), w=6)])
item("mohawk", "Mohawk", "hair", "#d63a8c", "#9a1f62", [P("head", mir([(0, -236), (20, -196), (40, -214), (50, -170), (74, -178), (66, -140), (84, -128), (60, -108), (30, -100)]), w=7), P("head", hair_cap(152, 92, 140, 80), "#3b2a1a", 5, True)])
item("ponytail", "Ponytail", "hair", "#c9892e", "#8a5a1a", [E("head", (150, 40), 34, 110, -20, behind=True), P("head", hair_cap(162, 104, 118, 74), w=7), C("head", (126, -54), 14, "$accent", 5)])
item("hair_bun", "Hair bun", "hair", "#3b2a1a", "#2a1c10", [C("head", (0, -192), 50, w=7), P("head", hair_cap(160, 100, 120, 70), w=7), Rc("head", (-30, -158), (30, -142), "$accent", 5)])
item("afro", "Afro", "hair", "#2a1c10", "#1a100a", [C("head", (0, -20), 218, w=8, behind=True), P("head", hair_cap(176, 108, 128, 76), w=7)])
item("bob_cut", "Bob cut", "hair", "#1f1a17", "#0f0c0a", [P("head", mir([(0, -166), (96, -138), (146, -70), (170, 20), (166, 84), (132, 96), (110, 30)]), w=8, behind=True), P("head", [(-150, -20), (-110, -96), (0, -158), (110, -96), (150, -20), (90, -78), (0, -100), (-90, -78)], w=7)])
item("pigtails", "Pigtails", "hair", "#e8a13a", "#c0392b", [E("head", (-196, 30), 40, 82, 18, behind=True), E("head", (196, 30), 40, 82, -18, behind=True), P("head", hair_cap(162, 100, 122, 72), w=7), C("head", (-168, -30), 12, "$accent", 5), C("head", (168, -30), 12, "$accent", 5)])
item("slicked_back", "Slicked-back hair", "hair", "#15110f", "#2a2623", [P("head", hair_cap(160, 100, 124, 62), w=7), Ln("head", [(-70, -128), (30, -146)], "#4a4440", 4), Ln("head", [(-30, -118), (70, -132)], "#4a4440", 4)])
item("spiky_hair", "Spiky hair", "hair", "#f0c030", "#b88a10", [P("head", [(-156, -10), (-168, -92), (-120, -64), (-104, -168), (-60, -110), (-30, -196), (6, -122), (48, -192), (66, -116), (112, -170), (122, -84), (168, -90), (156, -10), (100, -88), (0, -112), (-100, -88)], w=7)])
item("curly_hair", "Curly hair", "hair", "#4a2a14", "#2a1608", [C("head", (math.sin(math.radians(a)) * 150, -math.cos(math.radians(a)) * 150), 38, w=6) for a in range(-100, 101, 25)] + [P("head", hair_cap(150, 96, 126, 70), w=0)])
item("side_part", "Side-part hair", "hair", "#6a4020", "#4a2a10", [P("head", [(-154, -16), (-120, -98), (-40, -150), (60, -158), (132, -112), (156, -16), (122, -66), (50, -100), (-30, -84), (-84, -62)], w=8), Ln("head", [(-30, -84), (-34, -156)], None, 4)])
item("pompadour", "Pompadour", "hair", "#1c1410", "#3a2a22", [E("head", (20, -150), 128, 72, -8, w=8), P("head", hair_cap(158, 100, 124, 70), w=7), Ln("head", [(-70, -168), (80, -186)], "#5a4a40", 4)])
item("messy_hair", "Messy hair", "hair", "#7a5a30", "#4a3818", [P("head", [(-154, -10), (-190, -74), (-126, -76), (-130, -154), (-62, -130), (-40, -192), (14, -140), (66, -184), (86, -128), (150, -150), (130, -80), (186, -60), (154, -10), (110, -80), (0, -104), (-110, -80)], w=7)])
item("braids", "Braids", "hair", "#2a1c10", "#c0392b", [P("head", hair_cap(160, 100, 124, 72), w=7)] + [E("head", (sx * 174, 40 + 56 * j), 26, 34, sx * 16, w=5, behind=True) for sx in (-1, 1) for j in range(3)])

# ================================================================ facial hair (anchor mouth)
item("handlebar_mustache", "Handlebar mustache", "facial_hair", "#3b2a1a", "#2a1c10", [P("mouth", [(0, -20), (-30, -34), (-66, -26), (-98, -42), (-118, -76), (-92, -64), (-64, -48), (-30, -10), (0, -4)], w=6), P("mouth", [(0, -20), (30, -34), (66, -26), (98, -42), (118, -76), (92, -64), (64, -48), (30, -10), (0, -4)], w=6)])
item("goatee", "Goatee", "facial_hair", "#2a1c10", "#1a100a", [P("mouth", mir([(0, 30), (24, 40), (40, 80), (26, 128), (0, 140)]), w=6)])
item("mutton_chops", "Mutton chops", "facial_hair", "#6a4a2a", "#4a2e14", [P("face", [(-132, -50), (-96, -30), (-94, 70), (-66, 110), (-110, 106), (-142, 40)], w=6), P("face", [(132, -50), (96, -30), (94, 70), (66, 110), (110, 106), (142, 40)], w=6)])
item("soul_patch", "Soul patch", "facial_hair", "#2a1c10", "#1a100a", [P("mouth", [(-12, 40), (12, 40), (8, 66), (-8, 66)], w=5)])
item("full_beard", "Full beard", "facial_hair", "#4a2e14", "#2a1a0a", [P("mouth", mir([(0, -34), (60, -34), (102, -52), (134, -36), (134, 20), (108, 96), (60, 138), (0, 150)]), w=7), Ln("mouth", [(-40, 14), (0, 8), (40, 14)], "#2a1a0a", 4)])
item("pencil_mustache", "Pencil mustache", "facial_hair", "#1c1410", "#1c1410", [Rc("mouth", (-58, -26), (58, -14), "$color", 4)])
item("walrus_mustache", "Walrus mustache", "facial_hair", "#8a6a3a", "#5a4020", [P("mouth", mir([(0, -26), (34, -36), (74, -22), (104, 14), (112, 70), (82, 52), (40, 26), (0, 22)]), w=7)])
item("chin_strap", "Chin-strap beard", "facial_hair", "#1c1410", "#1c1410", [P("face", [(-132, -10), (-118, -10), (-84, 86), (0, 114), (84, 86), (118, -10), (132, -10), (112, 116), (0, 150), (-112, 116)], w=5)])


# ================================================================ headwear (anchor head_top: y 0 = crown of the head)
def hat(id, name, color, accent, layers):
    item(id, name, "headwear", color, accent, layers)


hat("top_hat", "Top hat", "#1c1a1a", "#c0392b", [Rc("head_top", (-110, -150), (110, 58), w=8), Rc("head_top", (-168, 50), (168, 76), w=8), Rc("head_top", (-110, 14), (110, 44), "$accent", 5)])
hat("fedora", "Fedora", "#6a5a46", "#2a2018", [P("head_top", dome(124, -62), w=8), P("head_top", mir([(0, 44), (110, 40), (180, 58), (184, 72), (110, 74), (0, 70)]), w=8), Rc("head_top", (-122, 30), (122, 52), "$accent", 5)])
hat("cowboy_hat", "Cowboy hat", "#a8743a", "#5a3a18", [P("head_top", [(-120, 60), (-132, -50), (-60, -34), (0, -62), (60, -34), (132, -50), (120, 60)], w=8), P("head_top", [(-206, 4), (-150, 54), (0, 72), (150, 54), (206, 4), (176, 40), (0, 42), (-176, 40)], w=8), Rc("head_top", (-124, 38), (124, 56), "$accent", 5)])
hat("pirate_hat", "Pirate hat", "#1c1a1a", "#e8e0c8", [P("head_top", [(-196, 64), (-150, -20), (-70, -104), (0, -80), (70, -104), (150, -20), (196, 64), (120, 44), (0, 56), (-120, 44)], w=8), C("head_top", (0, -20), 20, "$accent", 4), Ln("head_top", [(-16, -4), (16, -36)], INK, 5), Ln("head_top", [(16, -4), (-16, -36)], INK, 5)])
hat("police_cap", "Police cap", "#26324a", "#e8b923", [P("head_top", mir([(0, -52), (96, -44), (134, -8), (132, 56), (0, 60)]), w=8), Rc("head_top", (-136, 44), (136, 64), "$color", 7), P("head_top", [(-90, 54), (90, 54), (100, 90), (-100, 90)], "#14181f", 6), C("head_top", (0, 20), 22, "$accent", 5)])
hat("beanie", "Beanie", "#c0392b", "#f3efe2", [P("head_top", dome(128, -64), w=8), Rc("head_top", (-134, 34), (134, 70), "$accent", 7), C("head_top", (0, -84), 24, "$accent", 5)])
hat("beret", "Beret", "#7a1f2a", "#1c1a1a", [E("head_top", (14, -4), 160, 56, -8, w=8), Ln("head_top", [(14, -58), (20, -72)], INK, 7)])
hat("chef_hat", "Chef hat", "#fafafa", "#d8d8d8", [C("head_top", (-74, -40), 66, w=7), C("head_top", (74, -40), 66, w=7), C("head_top", (0, -84), 76, w=7), Rc("head_top", (-110, 6), (110, 66), w=7), Ln("head_top", [(-40, 14), (-40, 62)], "$accent", 4), Ln("head_top", [(40, 14), (40, 62)], "$accent", 4)])
hat("viking_helmet", "Viking helmet", "#9aa3ad", "#e8e0c8", [P("head_top", [(-170, -60), (-190, -140), (-146, -150), (-130, -40)], "$accent", 6), P("head_top", [(170, -60), (190, -140), (146, -150), (130, -40)], "$accent", 6), P("head_top", dome(130, -72), w=8), Rc("head_top", (-134, 36), (134, 62), "#6a5a46", 7)])
hat("knight_helmet", "Knight helmet", "#b8bcc2", "#c0392b", [P("head_top", dome(140, -70, 84), w=8), Rc("head_top", (-120, 52), (120, 76), "#2a2c30", 6), Ln("head_top", [(0, -70), (0, 52)], None, 6), P("head_top", [(-14, -70), (6, -150), (30, -110), (26, -70)], "$accent", 6)])
hat("hard_hat", "Hard hat", "#f0c030", "#b88a10", [P("head_top", dome(132, -56), w=8), P("head_top", mir([(0, 34), (150, 40), (160, 62), (0, 66)]), w=8), Rc("head_top", (-18, -56), (18, 36), "$accent", 5)])
hat("wizard_hat", "Wizard hat", "#3a2a7a", "#e8b923", [P("head_top", [(-130, 60), (-44, -60), (14, -200), (100, -90), (130, 60)], w=8), P("head_top", mir([(0, 46), (110, 42), (190, 62), (0, 74)]), w=8), C("head_top", (10, -60), 18, "$accent", 4)])
hat("party_hat", "Party hat", "#d63a8c", "#f0c030", [P("head_top", [(-60, 40), (0, -150), (60, 40)], w=7), C("head_top", (0, -152), 20, "$accent", 5), Ln("head_top", [(-40, -10), (40, 0)], "$accent", 5), Ln("head_top", [(-52, 24), (52, 34)], "$accent", 5)])
hat("headband", "Headband", "#c0392b", "#f3efe2", [P("head_top", [(-136, 66), (-120, 30), (0, 14), (120, 30), (136, 66), (0, 52)], w=7), Ln("head_top", [(-132, 70), (-190, 90)], "$color", 8)])
hat("bandana", "Bandana", "#c0392b", "#f3efe2", [P("head_top", dome(134, -34), w=8), P("head_top", [(120, 40), (176, 20), (170, 90), (140, 60)], w=6), C("head_top", (-40, 0), 7, "$accent", 0), C("head_top", (20, -14), 7, "$accent", 0), C("head_top", (70, 8), 7, "$accent", 0)])
hat("turban", "Turban", "#e8e0c8", "#c0392b", [E("head_top", (0, 24), 144, 72, 0, w=8), E("head_top", (0, -14), 120, 58, 0, w=7), Ln("head_top", [(-100, 0), (100, 50)], None, 4), Ln("head_top", [(-100, -34), (80, 28)], None, 4), C("head_top", (0, 24), 18, "$accent", 5)])
hat("astronaut_helmet", "Astronaut helmet", "#f2f4f7", "#4aa8d8", [C("head", (0, 0), 196, None, 14), C("head", (0, 0), 172, None, 5), Ln("head", [(-120, -110), (-70, -150)], "#ffffff", 9), Ln("head", [(-96, -80), (-84, -92)], "#ffffff", 7), Rc("head", (-150, 170), (150, 214), "$color", 8)])
hat("doctor_cap", "Doctor cap", "#4aa0b8", "#f3efe2", [P("head_top", dome(126, -30), w=8), Rc("head_top", (-130, 38), (130, 62), "$color", 7), C("head_top", (0, 20), 26, "$accent", 5), Ln("head_top", [(0, 4), (0, 36)], "#c0392b", 6), Ln("head_top", [(-14, 20), (14, 20)], "#c0392b", 6)])
hat("graduation_cap", "Graduation cap", "#1c1a1a", "#f0c030", [Rc("head_top", (-100, 22), (100, 66), "$color", 7), P("head_top", [(-180, 12), (0, -44), (180, 12), (0, 64)], "$color", 8), Ln("head_top", [(0, 10), (132, 44), (140, 110)], "$accent", 6), C("head_top", (140, 114), 13, "$accent", 4)])
hat("fez", "Fez", "#b0283a", "#e8b923", [P("head_top", [(-92, 62), (-70, -48), (70, -48), (92, 62)], w=8), Ln("head_top", [(0, -48), (60, 18), (62, 90)], "$accent", 6), C("head_top", (62, 94), 10, "$accent", 4)])
hat("nurse_cap", "Nurse cap", "#fafafa", "#c0392b", [P("head_top", [(-100, 62), (-80, -30), (0, -52), (80, -30), (100, 62)], w=7), Rc("head_top", (-12, -34), (12, 6), "$accent", 0), Rc("head_top", (-28, -18), (28, -8), "$accent", 0)])
hat("miner_headlamp", "Miner headlamp", "#f0c030", "#fff4a8", [P("head_top", dome(128, -44), w=8), Rc("head_top", (-136, 36), (136, 62), "#3a3a3a", 6), C("head_top", (0, -4), 34, "$accent", 7), C("head_top", (0, -4), 16, "#fffbe0", 4)])
hat("balaclava", "Balaclava", "#1c1a1a", "#2a2a2a", [P("head", [(-158, -58)] + arc(0, 0, 164, 164, -78, 78, 14) + [(158, -58)], w=8), P("head", [(-160, -58), (-104, -58), (-104, 40), (-160, 40)], w=8), P("head", [(160, -58), (104, -58), (104, 40), (160, 40)], w=8), P("head", [(-160, 40), (160, 40), (140, 120), (0, 176), (-140, 120)], w=8)])
hat("sailor_cap", "Sailor cap", "#fafafa", "#26324a", [P("head_top", dome(122, -34), w=8), Rc("head_top", (-136, 44), (136, 68), "$accent", 7), Ln("head_top", [(-130, 56), (-170, 110)], "$accent", 6)])
hat("army_helmet", "Army helmet", "#5a6a3a", "#3a4a22", [P("head_top", dome(150, -50, 76), w=8), P("head_top", mir([(0, 62), (160, 64), (176, 90), (0, 92)]), "$color", 7), Ln("head_top", [(-70, -14), (-20, 8), (40, -20)], "$accent", 5)])
hat("flat_top_crown_king", "King's crown", "#e8b923", "#c0392b", [P("head_top", [(-116, 62), (-130, -64), (-64, -4), (0, -98), (64, -4), (130, -64), (116, 62)], w=8), Rc("head_top", (-118, 40), (118, 64), "$accent", 6), C("head_top", (0, 18), 14, "#4aa8d8", 4)])
hat("santa_hat", "Santa hat", "#c0392b", "#fafafa", [P("head_top", [(-124, 62), (-96, -50), (20, -120), (130, -90), (124, 62)], w=8), Rc("head_top", (-136, 36), (136, 70), "$accent", 7), C("head_top", (132, -86), 24, "$accent", 5)])
hat("prison_cap", "Prison cap", "#e8731a", "#7a3a08", [P("head_top", dome(120, -34), w=8), P("head_top", mir([(0, 46), (100, 44), (150, 56), (0, 66)]), w=7)])
hat("hair_net", "Hair net", "#eeeeee", "#bbbbbb", [P("head_top", dome(130, -28), "#eeeeee", 4), Ln("head_top", [(-90, 30), (0, -20), (90, 30)], "#bbbbbb", 3), Ln("head_top", [(-40, 50), (0, -26), (40, 50)], "#bbbbbb", 3)])

# ================================================================ tops (neck: top of the torso; arms: along the arm)
TORSO = [(-96, 14), (96, 14), (104, 255), (-104, 255)]


def sleeves(color="$color", n=148, w=24):
    return P("arms", [(-w, -8), (w, -8), (w - 3, n), (-w + 3, n)], color, 7)


def top(id, name, color, accent, extra, sl=148, slc="$color", torso=True):
    item(id, name, "top", color, accent, ([P("neck", TORSO, "$color", 8)] if torso else []) + [sleeves(slc, sl)] + extra)


top("prisoner_uniform", "Prisoner uniform", "#e8731a", "#f3efe2", [Rc("chest", (-70, -86), (-16, -54), "$accent", 4), Ln("neck", [(0, 14), (0, 255)], None, 4), C("neck", (0, 60), 7, "$accent", 3), C("neck", (0, 120), 7, "$accent", 3), C("neck", (0, 180), 7, "$accent", 3)])
top("convict_stripes", "Convict stripes", "#fafafa", "#1c1a1a", [Rc("neck", (-100, 40 + 46 * i), (100, 62 + 46 * i), "$accent", 0) for i in range(5)] + [Rc("arms", (-22, 20 + 40 * i), (22, 38 + 40 * i), "$accent", 0) for i in range(3)], slc="$color")
top("guard_uniform", "Guard uniform", "#6c7a8c", "#e8b923", [P("neck", [(-50, 14), (0, 70), (50, 14), (36, 6), (-36, 6)], "#aab3bf", 6), Rc("chest", (36, -70), (62, -50), "$accent", 5), C("chest", (-50, -62), 14, "$accent", 4), Ln("neck", [(0, 70), (0, 255)], None, 4), C("neck", (0, 110), 7, "$accent", 3), C("neck", (0, 170), 7, "$accent", 3), Rc("neck", (-104, 240), (104, 262), "#2a2c30", 6)])
top("lab_coat", "Lab coat", "#f6f6f2", "#4aa0b8", [P("neck", [(-70, 14), (0, 80), (70, 14), (84, 30), (0, 120), (-84, 30)], "#e8e8e4", 6), Rc("chest", (-80, 24), (-40, 62), "$accent", 4), Ln("neck", [(0, 80), (0, 290)], None, 4)], sl=170)
top("chef_jacket", "Chef jacket", "#fafafa", "#c0392b", [Ln("neck", [(-44, 14), (30, 255)], None, 5), Ln("neck", [(44, 14), (-30, 255)], None, 5), C("neck", (-26, 80), 8, "$accent", 4), C("neck", (26, 80), 8, "$accent", 4), C("neck", (-22, 140), 8, "$accent", 4), C("neck", (22, 140), 8, "$accent", 4)], sl=120)
top("hoodie", "Hoodie", "#4a5a7a", "#2a3548", [P("neck", [(-80, 8), (-40, 70), (40, 70), (80, 8), (60, -8), (-60, -8)], "$accent", 7), Rc("neck", (-62, 170), (62, 232), "$accent", 5), Ln("neck", [(-20, 70), (-24, 120)], "#f3efe2", 4), Ln("neck", [(20, 70), (24, 120)], "#f3efe2", 4)], sl=170)
top("tuxedo", "Tuxedo", "#1c1a1a", "#fafafa", [P("neck", [(-34, 14), (0, 190), (34, 14)], "$accent", 5), P("neck", [(-34, 14), (-80, 60), (-28, 120)], "#2a2a2a", 5), P("neck", [(34, 14), (80, 60), (28, 120)], "#2a2a2a", 5), P("neck", [(-20, 28), (0, 40), (20, 28), (14, 54), (-14, 54)], "#c0392b", 4)], sl=170)
top("hawaiian_shirt", "Hawaiian shirt", "#2a9aa8", "#f0c030", [C("neck", (x, y), 14, "$accent", 3) for x, y in [(-60, 60), (40, 90), (-30, 150), (62, 170), (-66, 220), (10, 226)]] + [P("neck", [(-50, 14), (-8, 70), (-30, 14)], "#e8e0c8", 5), P("neck", [(50, 14), (8, 70), (30, 14)], "#e8e0c8", 5)], sl=70)
top("tshirt_stripe", "Striped tee", "#d8d8d8", "#26324a", [Rc("neck", (-100, 70), (100, 92), "$accent", 0), Rc("neck", (-102, 130), (102, 152), "$accent", 0), Rc("neck", (-104, 190), (104, 212), "$accent", 0)], sl=70)
top("overalls", "Overalls", "#3a6aa8", "#e8e0c8", [Rc("neck", (-70, 110), (70, 255), "$color", 8), Ln("neck", [(-60, 110), (-56, 8)], "$color", 14), Ln("neck", [(60, 110), (56, 8)], "$color", 14), Rc("neck", (-34, 140), (34, 180), "$accent", 4)], slc="$accent", sl=130)
top("spacesuit", "Spacesuit", "#f2f4f7", "#c0392b", [Rc("chest", (-50, -40), (50, 40), "#d8dde4", 6), C("chest", (-24, -12), 9, "$accent", 3), C("chest", (24, -12), 9, "#4a8a5a", 3), Rc("arms", (-26, 110), (26, 128), "$accent", 4), Rc("neck", (-104, 236), (104, 256), "$accent", 5)], sl=170)
top("pirate_coat", "Pirate coat", "#8a2a2a", "#e8b923", [P("neck", [(-30, 14), (0, 255), (30, 14)], "#e8e0c8", 5), Ln("neck", [(-96, 14), (-90, 255)], "$accent", 7), Ln("neck", [(96, 14), (90, 255)], "$accent", 7)] + [C("neck", (-60, 60 + 50 * i), 8, "$accent", 3) for i in range(4)], slc="$color", sl=170)
top("kimono", "Kimono", "#6a3a8a", "#e8b923", [P("neck", [(-70, 14), (60, 14), (-20, 255), (-100, 255)], "#4a2a6a", 6), Ln("neck", [(60, 14), (-50, 255)], "$accent", 6), Rc("neck", (-104, 150), (104, 190), "$accent", 6)], slc="$color", sl=150)
item("waistcoat", "Waistcoat", "top", "#5a3a2a", "#e8e0c8", [P("neck", TORSO, "$accent", 8), P("neck", [(-70, 14), (-16, 14), (0, 80), (16, 14), (70, 14), (74, 255), (-74, 255)], "$color", 7), Ln("neck", [(0, 80), (0, 255)], None, 4)] + [C("neck", (0, 110 + 40 * i), 6, "$accent", 3) for i in range(3)] + [sleeves("$accent", 150)])
top("sweater", "Knit sweater", "#8a4a3a", "#e8d8c0", [Rc("neck", (-104, 215), (104, 255), "$accent", 5), Rc("neck", (-70, 100), (70, 124), "$accent", 0), Ln("neck", [(-90, 160), (90, 160)], "$accent", 4), Rc("arms", (-26, 126), (26, 148), "$accent", 5)], sl=170)
top("hospital_gown", "Hospital gown", "#cfe6ee", "#4a8aa0", [Rc("neck", (-30, 14), (30, 30), "$accent", 0)] + [C("neck", (x, y), 5, "$accent", 0) for x, y in [(-60, 80), (20, 120), (-30, 180), (60, 200), (-70, 235)]], sl=80)
top("trench_coat", "Trench coat", "#b89a6a", "#6a5030", [P("neck", [(-30, 14), (0, 100), (30, 14), (60, 14), (0, 150), (-60, 14)], "#a08658", 6), Rc("neck", (-104, 160), (104, 184), "$accent", 6), Ln("neck", [(0, 150), (0, 296)], None, 5), C("neck", (-30, 200), 8, "$accent", 3), C("neck", (30, 200), 8, "$accent", 3)], sl=172)
top("king_robe", "King's robe", "#8a1f2a", "#fafafa", [P("neck", [(-104, 14), (-60, 14), (-40, 255), (-104, 255)], "$accent", 6), P("neck", [(104, 14), (60, 14), (40, 255), (104, 255)], "$accent", 6)] + [C("neck", (x, y), 6, INK, 0) for x, y in [(-80, 60), (-76, 130), (-80, 200), (80, 60), (76, 130), (80, 200)]], sl=170)
top("track_jacket", "Track jacket", "#26324a", "#f3efe2", [Ln("neck", [(0, 14), (0, 255)], "$accent", 5), Rc("arms", (-26, 20), (-16, 148), "$accent", 0), Rc("arms", (16, 20), (26, 148), "$accent", 0)], sl=170)
top("raincoat", "Raincoat", "#f0c030", "#b88a10", [Ln("neck", [(0, 14), (0, 255)], "$accent", 5), C("neck", (-20, 80), 7, "$accent", 3), C("neck", (-20, 140), 7, "$accent", 3), P("neck", [(-70, 8), (0, 40), (70, 8), (50, -10), (-50, -10)], "$accent", 6)], sl=170)
top("surgical_scrubs", "Scrubs", "#4aa0b8", "#2a7088", [P("neck", [(-40, 14), (0, 76), (40, 14), (22, 10), (-22, 10)], "#3a8aa0", 5), Rc("chest", (-74, 14), (-34, 56), "$accent", 4)], sl=70)
top("cowboy_vest", "Cowboy vest", "#8a5a30", "#e8b923", [P("neck", TORSO, "#d8c8a8", 8), P("neck", [(-76, 14), (-16, 14), (0, 120), (16, 14), (76, 14), (80, 255), (-80, 255)], "$color", 7)] + [Ln("neck", [(x, 255), (x - 4, 280)], "$color", 5) for x in (-60, -30, 0, 30, 60)] + [C("neck", (x, 80), 7, "$accent", 3) for x in (-40, 40)])
top("poncho", "Poncho", "#a83a2a", "#e8b923", [P("neck", [(-130, 14), (130, 14), (150, 230), (0, 264), (-150, 230)], "$color", 8), Rc("neck", (-144, 190), (144, 214), "$accent", 0), Rc("neck", (-130, 120), (130, 140), "$accent", 0)], torso=True, sl=100)

# ================================================================ legwear (hips: waist; legs: along the leg)
HIPS = Rc("hips", (-62, -14), (62, 26), "$color", 8)


def pants(id, name, color, accent, length=216, width=26, extra=None, flare=0):
    item(id, name, "legwear", color, accent, [HIPS, P("legs", [(-width, -4), (width, -4), (width + flare, length), (-width - flare, length)], "$color", 8)] + (extra or []))


pants("jeans", "Jeans", "#3a5a8a", "#e8d8a8", extra=[Ln("legs", [(0, 20), (0, 200)], "$accent", 3), Rc("hips", (-62, -14), (62, -6), "$accent", 0)])
pants("cargo_shorts", "Cargo shorts", "#8a7a52", "#5a4a30", length=112, width=30, extra=[Rc("legs", (-26, 54), (26, 84), "$accent", 4)])
pants("prisoner_pants", "Prisoner pants", "#e8731a", "#7a3a08", extra=[Ln("legs", [(0, 20), (0, 200)], "$accent", 3)])
pants("space_pants", "Space pants", "#f2f4f7", "#c0392b", extra=[Rc("legs", (-28, 140), (28, 158), "$accent", 4)])
pants("baggy_pants", "Baggy pants", "#6a6a52", "#4a4a34", width=34, flare=8, extra=[Rc("legs", (-34, 200), (34, 216), "$accent", 5)])
pants("tights", "Tights", "#2a2a3a", "#1a1a26", width=19)
pants("chef_pants", "Chef pants", "#f3efe2", "#26324a", width=28, extra=[Rc("legs", (-28, 40), (28, 52), "$accent", 0), Rc("legs", (-28, 90), (28, 102), "$accent", 0), Rc("legs", (-28, 140), (28, 152), "$accent", 0)])
pants("pirate_breeches", "Pirate breeches", "#8a6a3a", "#e8e0c8", length=150, width=32, extra=[Rc("legs", (-34, 134), (34, 150), "$accent", 5)])
pants("bell_bottoms", "Bell-bottoms", "#6a3a8a", "#e8b923", width=24, flare=18, extra=[Ln("legs", [(0, 20), (0, 200)], "$accent", 3)])
item("skirt", "Skirt", "legwear", "#c0392b", "#7a1f2a", [Rc("hips", (-62, -14), (62, 16), "$color", 8), P("hips", [(-62, 10), (62, 10), (112, 110), (-112, 110)], "$color", 8), Ln("hips", [(-30, 20), (-48, 106)], "$accent", 3), Ln("hips", [(30, 20), (48, 106)], "$accent", 3)])
item("kilt", "Kilt", "legwear", "#2a6a4a", "#c0392b", [Rc("hips", (-62, -14), (62, 16), "$color", 8), P("hips", [(-62, 10), (62, 10), (96, 104), (-96, 104)], "$color", 8)] + [Ln("hips", [(x, 14), (x * 1.5, 100)], "$accent", 3) for x in (-40, -14, 14, 40)] + [Ln("hips", [(-80, 54), (80, 54)], "#e8e0c8", 3)])

# ================================================================ footwear (feet: ankle up to -72, sole at +12; toe toward +x)


def shoe(id, name, color, accent, upper, sole=True, extra=None):
    item(id, name, "footwear", color, accent, [P("feet", upper, "$color", 8)] + ([Rc("feet", (-18, 6), (42, 16), "$accent", 5)] if sole else []) + (extra or []))


shoe("sneakers", "Sneakers", "#fafafa", "#c0392b", [(-16, -46), (16, -46), (18, -8), (40, -4), (42, 10), (-18, 10)], extra=[Ln("feet", [(-8, -30), (10, -28)], INK, 3)])
shoe("work_boots", "Work boots", "#8a6a3a", "#2a2018", [(-18, -76), (18, -76), (20, -8), (40, -4), (42, 10), (-20, 10)])
shoe("high_heels", "High heels", "#c0392b", "#7a1f2a", [(-14, -42), (14, -42), (16, -6), (34, 8), (-18, 6)], sole=False, extra=[Rc("feet", (-18, 6), (-6, 20), "$accent", 4)])
shoe("prison_slippers", "Prison slippers", "#4a6a9a", "#26324a", [(-16, -14), (16, -14), (40, 0), (42, 10), (-18, 10)], sole=False)
shoe("cowboy_boots", "Cowboy boots", "#a8743a", "#5a3a18", [(-20, -80), (20, -80), (22, -10), (42, -6), (44, 10), (-20, 10)], extra=[Ln("feet", [(-16, -70), (16, -70)], "$accent", 4)])
shoe("space_boots", "Space boots", "#f2f4f7", "#c0392b", [(-20, -70), (20, -70), (22, -4), (44, 0), (46, 14), (-22, 14)], extra=[Rc("feet", (-22, -50), (22, -40), "$accent", 4)])
shoe("pirate_boots", "Pirate boots", "#2a2018", "#e8b923", [(-22, -82), (22, -82), (24, -8), (40, -4), (42, 10), (-22, 10)], extra=[P("feet", [(-30, -90), (30, -90), (26, -60), (-26, -60)], "$color", 7), Rc("feet", (-28, -64), (28, -56), "$accent", 4)])
shoe("flippers", "Flippers", "#2a9aa8", "#1a6a78", [(-14, -30), (14, -30), (28, 0), (70, 20), (60, 34), (-18, 10)], sole=False)
shoe("ballet_shoes", "Ballet shoes", "#f0b8c8", "#c0788a", [(-14, -20), (14, -20), (32, 0), (34, 10), (-16, 10)], sole=False, extra=[Ln("feet", [(-10, -20), (30, 0)], "$accent", 3)])

# ================================================================ back (back: upper back, y down along the spine; behind the body)
item("backpack", "Backpack", "back", "#c0392b", "#7a1f2a", [Rc("back", (-112, 0), (112, 200), "$color", 8, True), Rc("back", (-84, 120), (84, 188), "$accent", 6, True), Ln("back", [(-74, 0), (-74, 130)], "$accent", 10, True), Ln("back", [(74, 0), (74, 130)], "$accent", 10, True)])
item("quiver", "Quiver", "back", "#8a5a30", "#e8e0c8", [P("back", [(70, 220), (96, 230), (178, -10), (150, -26)], "$color", 8, True)] + [Ln("back", [(150 + 12 * i, -24 + 4 * i), (172 + 12 * i, -92 + 4 * i)], "$accent", 5, True) for i in range(3)] + [P("back", [(166 + 12 * i, -84 + 4 * i), (178 + 12 * i, -106 + 4 * i), (190 + 12 * i, -84 + 4 * i)], "#c0392b", 3, True) for i in range(3)])
item("angel_wings", "Angel wings", "back", "#fafafa", "#e8e0c8", [P("back", [(60, 30), (160, -80), (230, -60), (214, -20), (250, 10), (200, 40), (220, 80), (150, 90), (70, 110)], "$color", 7, True), P("back", [(-60, 30), (-160, -80), (-230, -60), (-214, -20), (-250, 10), (-200, 40), (-220, 80), (-150, 90), (-70, 110)], "$color", 7, True)])
item("bat_wings", "Bat wings", "back", "#3a1a4a", "#6a2a7a", [P("back", [(50, 20), (150, -100), (190, -20), (230, -70), (230, 40), (190, 110), (150, 60), (110, 120), (60, 90)], "$color", 7, True), P("back", [(-50, 20), (-150, -100), (-190, -20), (-230, -70), (-230, 40), (-190, 110), (-150, 60), (-110, 120), (-60, 90)], "$color", 7, True)])
item("jetpack", "Jetpack", "back", "#9aa3ad", "#e8731a", [Rc("back", (-136, -10), (-62, 200), "$color", 8, True), Rc("back", (62, -10), (136, 200), "$color", 8, True), P("back", [(-130, 204), (-70, 204), (-84, 262), (-116, 262)], "$accent", 6, True), P("back", [(70, 204), (130, 204), (116, 262), (84, 262)], "$accent", 6, True)])
item("money_sack", "Money sack", "back", "#a8946a", "#2a8a3a", [E("back", (96, 70), 104, 126, -12, "$color", 8, True), P("back", [(40, -64), (116, -76), (112, -36), (50, -26)], "$color", 7, True), Ln("back", [(46, -42), (112, -54)], "$accent", 9, True), Ln("back", [(96, 40), (96, 100)], "$accent", 8, True)])
item("oxygen_tanks", "Oxygen tanks", "back", "#4aa8d8", "#9aa3ad", [Rc("back", (-132, -20), (-70, 200), "$color", 8, True), Rc("back", (70, -20), (132, 200), "$color", 8, True), Rc("back", (-122, -34), (-80, -18), "$accent", 5, True), Rc("back", (80, -34), (122, -18), "$accent", 5, True)])
item("guitar_back", "Guitar on back", "back", "#a8743a", "#1c1a1a", [E("back", (112, 150), 70, 86, -14, "$color", 7, True), E("back", (92, 54), 48, 54, -14, "$color", 7, True), P("back", [(60, 20), (74, 16), (126, -120), (108, -126)], "$accent", 5, True), C("back", (112, 130), 24, "$accent", 5, True)])
item("sword_sheath", "Sword on back", "back", "#4a3a2a", "#e8b923", [P("back", [(-130, 230), (-112, 214), (150, -70), (176, -52)], "$color", 7, True), Rc("back", (138, -96), (200, -76), "$accent", 5, True), Rc("back", (154, -150), (170, -92), "$accent", 5, True)])
item("parachute_pack", "Parachute pack", "back", "#4a8a5a", "#e8e0c8", [Rc("back", (-116, 0), (116, 170), "$color", 8, True), Rc("back", (-116, 70), (116, 86), "$accent", 0, True), Ln("back", [(-76, 0), (-76, 150)], "$accent", 10, True), Ln("back", [(76, 0), (76, 150)], "$accent", 10, True)])

# ================================================================ accessories (up to 3 per figure)
item("gold_chain", "Gold chain", "accessory", "#e8b923", "#b88a10", [Ln("neck", [(-50, 6), (-34, 56), (0, 78), (34, 56), (50, 6)], "$color", 9), C("neck", (0, 96), 17, "$accent", 5)])
item("necktie", "Necktie", "accessory", "#c0392b", "#7a1f2a", [P("neck", [(-16, 12), (16, 12), (10, 36), (-10, 36)], "$color", 6), P("neck", [(-10, 36), (10, 36), (22, 150), (0, 176), (-22, 150)], "$color", 6)])
item("bow_tie", "Bow tie", "accessory", "#c0392b", "#7a1f2a", [P("neck", [(0, 28), (-44, 8), (-44, 50)], "$color", 6), P("neck", [(0, 28), (44, 8), (44, 50)], "$color", 6), C("neck", (0, 28), 10, "$accent", 4)])
item("scarf", "Scarf", "accessory", "#c0392b", "#f3efe2", [P("neck", [(-76, 0), (76, 0), (80, 36), (-80, 36)], "$color", 8), P("neck", [(30, 30), (62, 30), (70, 150), (36, 150)], "$color", 7), Rc("neck", (34, 70), (66, 84), "$accent", 0), Rc("neck", (34, 110), (68, 124), "$accent", 0)])
item("police_badge", "Badge", "accessory", "#e8b923", "#b88a10", [P("chest", [(-48, -66), (-30, -78), (-12, -66), (-12, -40), (-30, -26), (-48, -40)], "$color", 5), C("chest", (-30, -54), 6, "$accent", 3)])
item("sash", "Sash", "accessory", "#c0392b", "#e8b923", [P("neck", [(-88, 14), (-52, 14), (96, 230), (60, 252)], "$color", 6)])
item("wristwatch", "Wristwatch", "accessory", "#9aa3ad", "#1c1a1a", [Rc("arms", (-22, 130), (22, 148), "$color", 5), C("arms", (0, 139), 9, "$accent", 3)])
item("holster", "Holster", "accessory", "#4a3a2a", "#2a2018", [Rc("waist", (-90, -12), (90, 12), "$color", 6), P("legs", [(14, 0), (46, 0), (44, 76), (14, 70)], "$color", 6), Ln("legs", [(14, 14), (46, 14)], "$accent", 4)])
item("utility_belt", "Utility belt", "accessory", "#6a5a3a", "#e8b923", [Rc("waist", (-92, -14), (92, 14), "$color", 6), Rc("waist", (-68, -20), (-36, 26), "$accent", 4), Rc("waist", (34, -20), (66, 26), "$accent", 4), Rc("waist", (-12, -16), (12, 16), "$accent", 4)])
item("name_tag", "Name tag", "accessory", "#fafafa", "#c0392b", [Rc("chest", (22, -62), (72, -40), "$color", 4), Rc("chest", (22, -62), (72, -54), "$accent", 0)])
item("headphones", "Headphones", "accessory", "#2a2a3a", "#c0392b", [P("head", arc(0, 0, 168, 168, -98, 98, 14) + arc(0, 0, 152, 152, 98, -98, 14), "$color", 6), E("head", (-164, 20), 30, 50, 0, "$accent", 6), E("head", (164, 20), 30, 50, 0, "$accent", 6)])
item("handcuffs", "Handcuffs", "accessory", "#9aa3ad", "#6a727c", [Rc("arms", (-24, 140), (24, 154), "$color", 5), C("arms", (0, 147), 7, "$accent", 3)])
item("medal", "Medal", "accessory", "#e8b923", "#c0392b", [P("neck", [(-14, 14), (14, 14), (22, 70), (-22, 70)], "$accent", 5), C("neck", (0, 90), 22, "$color", 6), C("neck", (0, 90), 9, "$accent", 3)])
item("bandolier", "Bandolier", "accessory", "#6a5a3a", "#e8b923", [P("neck", [(-84, 14), (-52, 14), (96, 230), (64, 250)], "$color", 6)] + [C("neck", (-52 + 30 * i, 60 + 36 * i), 8, "$accent", 3) for i in range(4)])
item("work_gloves", "Work gloves", "accessory", "#e8b923", "#b88a10", [C("arms", (0, 168), 22, "$color", 6), Rc("arms", (-20, 140), (20, 156), "$accent", 5)])
item("lanyard", "Lanyard", "accessory", "#4a8aa0", "#fafafa", [Ln("neck", [(-34, 6), (-14, 100), (14, 100), (34, 6)], "$color", 5), Rc("chest", (-24, -20), (24, 34), "$accent", 5)])

# ================================================================ face (eyes / face / mouth anchors)
item("sunglasses", "Sunglasses", "face", "#1c1a1a", "#3a3a3a", [E("eyes", (-50, 0), 46, 36, 0, "$color", 7), E("eyes", (50, 0), 46, 36, 0, "$color", 7), Ln("eyes", [(-8, -6), (8, -6)], INK, 7), Ln("eyes", [(-96, -6), (-150, -16)], INK, 6), Ln("eyes", [(96, -6), (150, -16)], INK, 6)], colorable=False)
item("aviators", "Aviators", "face", "#c9a44a", "#6a5a2a", [P("eyes", [(-92, -26), (-12, -30), (-14, 24), (-44, 48), (-86, 30)], "#7a6a3a", 6), P("eyes", [(92, -26), (12, -30), (14, 24), (44, 48), (86, 30)], "#7a6a3a", 6), Ln("eyes", [(-12, -22), (12, -22)], "$color", 5)])
item("monocle", "Monocle", "face", "#e8b923", "#b88a10", [C("eyes", (50, 0), 42, None, 6), Ln("eyes", [(50, 42), (66, 120), (40, 190)], "$color", 3)])
item("eyepatch", "Eyepatch", "face", "#1c1a1a", "#3a3a3a", [E("eyes", (-50, 0), 42, 36, 0, "$color", 6), Ln("eyes", [(-92, -10), (-150, -50)], "$color", 6), Ln("eyes", [(-8, -8), (140, -52)], "$color", 6)], colorable=False)
item("bandit_mask", "Bandit mask", "face", "#1c1a1a", "#3a3a3a", [P("eyes", [(-150, 62), (-152, -34), (-104, -66), (0, -48), (104, -66), (152, -34), (150, 62), (92, 62), (92, 38)] + [(50 + 42 * math.cos(math.radians(a)), 2 + 36 * math.sin(math.radians(a))) for a in range(90, -270, -30)] + [(92, 38), (92, 62), (-8, 62), (-8, 38)] + [(-50 + 42 * math.cos(math.radians(a)), 2 + 36 * math.sin(math.radians(a))) for a in range(90, -270, -30)] + [(-8, 38), (-8, 62)], "$color", 6)], colorable=False)
item("scar_cheek", "Scar", "face", "#a0453a", "#7a2f26", [Ln("face", [(-112, 12), (-62, 92)], "$color", 6), Ln("face", [(-116, 40), (-90, 28)], "$color", 4), Ln("face", [(-100, 62), (-74, 48)], "$color", 4), Ln("face", [(-84, 84), (-58, 70)], "$color", 4)])
item("rosy_cheeks", "Rosy cheeks", "face", "#f08a8a", "#d06a6a", [E("face", (-84, 52), 28, 16, 0, "$color", 0), E("face", (84, 52), 28, 16, 0, "$color", 0)])
item("freckles", "Freckles", "face", "#a8643a", "#8a4a22", [C("face", (x, y), 6, "$color", 0) for x, y in [(-84, 34), (-62, 50), (-92, 58), (-44, 38), (84, 34), (62, 50), (92, 58), (44, 38)]])
item("face_paint_stripes", "War paint", "face", "#c0392b", "#fafafa", [Ln("face", [(-120, 10), (-60, 4)], "$color", 14), Ln("face", [(-116, 40), (-56, 34)], "$color", 14), Ln("face", [(120, 10), (60, 4)], "$color", 14), Ln("face", [(116, 40), (56, 34)], "$color", 14)])
item("surgical_mask", "Surgical mask", "face", "#cfe6ee", "#4a8aa0", [P("mouth", [(-108, -56), (108, -56), (100, 76), (0, 100), (-100, 76)], "$color", 6), Ln("mouth", [(-100, -26), (100, -26)], "$accent", 3), Ln("mouth", [(-100, 4), (100, 4)], "$accent", 3), Ln("mouth", [(-100, 34), (100, 34)], "$accent", 3), Ln("mouth", [(-108, -50), (-150, -90)], None, 3), Ln("mouth", [(108, -50), (150, -90)], None, 3)])
item("ski_goggles", "Goggles", "face", "#e8731a", "#8cc4e0", [E("eyes", (0, 0), 136, 54, 0, None, 12), Ln("eyes", [(-136, -4), (-170, -18)], "$color", 12), Ln("eyes", [(136, -4), (170, -18)], "$color", 12), Ln("eyes", [(-110, -38), (-30, -44)], "#ffffff", 5)])
item("bandage_cross", "Bandage", "face", "#f0d0a8", "#d0a878", [P("face", [(-88, 20), (-56, 10), (-48, 28), (-80, 38)], "$color", 5), P("face", [(-80, 0), (-60, 4), (-54, 48), (-76, 54)], "$color", 5)])
item("clown_nose", "Clown nose", "face", "#d63a3a", "#a82020", [C("face", (0, 20), 22, "$color", 6)])
item("tears", "Tears", "face", "#8cc4e0", "#5a9ac0", [P("eyes", [(-58, 34), (-48, 34), (-42, 80), (-64, 80)], "$color", 3), P("eyes", [(58, 34), (48, 34), (42, 80), (64, 80)], "$color", 3)])


def build():
    old = {w["id"]: w for w in json.loads(BACKUP.read_text(encoding="utf-8"))}
    new_ids = {i["id"] for i in ITEMS}
    verbatim = [old[i] for i in KEEP if i in old and i not in new_ids]
    lib = WardrobeLibrary.model_validate({"wardrobe": ITEMS + verbatim})
    out = ROOT / "pipeline/scribble/seed/wardrobe-library.json"
    out.write_text(json.dumps(lib.model_dump(mode="json"), indent=1), encoding="utf-8")
    by = {}
    for w in lib.wardrobe:
        by[w.slot] = by.get(w.slot, 0) + 1
    print(f"{len(lib.wardrobe)} items -> {out}\n{by}")


if __name__ == "__main__":
    build()
