"""Generate the Great Reset library seeds for The Olympus series (props, world objects, creatures) as JSON under
pipeline/scribble/seed/great-reset-*.json. Run: python scripts/gen_great_reset.py, then load them with
scripts/seed_great_reset.py <library dir> (add only).
Props are shapes in hand space (hand at 0,0, y down). Objects are cards (engine items.js SHAPES): design px, ground at
y=0, up is negative; size (world units tall) and anchors come from the target height. Creatures hang on a built-in rig."""
import json
import math
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "pipeline/scribble/seed"

BLK, RED, WHT, YEL, ORG, GRN, GOLD = "#2b2d33", "#d23c3c", "#f6f2e8", "#f0c443", "#e8742a", "#4f8a3c", "#e8c04a"
MET, MET_D, WOOD, WOOD_D = "#aab3bd", "#5b636d", "#a9743a", "#6b4a2b"


def rect(x0, y0, x1, y1, fill=None, w=6, **k): return {"shape": "rect", "pts": [[x0, y0], [x1, y1]], "fill": fill, "width": w, **k}
def circ(x, y, r, fill=None, w=6, **k): return {"shape": "circle", "pts": [[x, y]], "r": r, "fill": fill, "width": w, **k}
def ell(x, y, r, ry, fill=None, w=6, rot=0, **k): return {"shape": "ellipse", "pts": [[x, y]], "r": r, "ry": ry, "rot": rot, "fill": fill, "width": w, **k}
def line(pts, col=None, w=6, **k): return {"shape": "line", "pts": [list(p) for p in pts], "fill": col, "width": w, **k}
def poly(pts, fill=None, w=6, **k): return {"shape": "poly", "pts": [list(p) for p in pts], "fill": fill, "width": w, **k}
def W(*states): return {"when": list(states)}


# ================================================================ PROPS
PROPS = []


def prop(id, name, use, *shapes, grip=None):
    d = {"id": id, "name": name, "use_for": use, "shapes": list(shapes)}
    if grip:
        d["grip"] = list(grip)
    PROPS.append(d)


CARD, CARD_D, RED_D = "#d9b073", "#b8884a", "#b82f2f"
prop("pizza-box", "Pizza box", "Danny's delivery: carrying, handing over, a box shaking in his hands",
     poly([(-104, -64), (104, -64), (78, -118), (-78, -118)], "#ecd7a6", 8), rect(-104, -64, 104, 2, CARD, 9),
     line([(-104, -34), (104, -34)], CARD_D, 4), circ(0, -92, 24, RED, 5), circ(0, -92, 11, WHT, 0),
     line([(-70, -104), (-34, -104)], RED_D, 5), line([(34, -104), (70, -104)], RED_D, 5), rect(-30, -50, 30, -22, WHT, 4), line([(-18, -40), (18, -40)], RED, 3), grip=(0, -30))
prop("pizza-slice", "Pizza slice", "eating pizza, tossing a slice to a dog, Zeus's pepperoni bite",
     poly([(-64, 4), (64, 4), (0, -156)], "#f4c25b", 9), rect(-68, -8, 68, 18, "#d9a05a", 8), circ(-22, -34, 13, RED, 4), circ(24, -48, 13, RED, 4), circ(0, -96, 11, RED, 4), circ(-4, -10, 4, "#c0463a", 0),
     line([(-46, 4), (-46, 40)], "#f8e27a", 7), line([(22, 4), (22, 28)], "#f8e27a", 6), line([(-12, -140), (-24, -120)], "#f8e27a", 4))
prop("phone", "Phone", "an order notification, a call, checking the delivery app",
     rect(-36, -88, 36, 64, BLK, 10), rect(-28, -76, 28, 44, "#8fd0ff", 3), rect(-20, -64, 20, -50, WHT, 0), line([(-20, -34), (16, -34)], WHT, 4), line([(-20, -18), (10, -18)], WHT, 4),
     rect(-20, 4, 20, 34, "#4fd16b", 5), circ(0, 54, 4, MET, 2), circ(0, -83, 2, MET, 0))
prop("lightning-bolt", "Lightning bolt", "Zeus's weapon, thunder, a god's anger",
     poly([(14, -236), (-62, -20), (-8, -20), (-44, 150), (66, -66), (10, -66), (66, -236)], YEL, 10),
     line([(16, -214), (-34, -50), (22, -50), (-18, 90)], WHT, 5), circ(-44, 154, 5, ORG, 0))
prop("gold-bag", "Gold bag", "payment, Hades's tip, a sack of gold coins",
     poly([(-56, 44), (-70, -22), (-34, -80), (-16, -98), (16, -98), (34, -80), (70, -22), (56, 44)], "#d6b04a", 10), line([(-24, -98), (-14, -126), (14, -126), (24, -98)], WOOD_D, 9),
     line([(-20, -78), (20, -78)], WOOD_D, 7), line([(14, -46), (-12, -40), (-14, -24), (12, -14), (14, 2), (-12, 8)], "#7a5a14", 7), line([(0, -54), (0, 14)], "#7a5a14", 6),
     circ(-70, 52, 15, GOLD, 6), circ(-40, 58, 15, GOLD, 6), circ(66, 56, 15, GOLD, 6))
prop("silver-coin-stack", "Silver coin stack", "payments, a tip, counting out coins",
     *[s for i in range(6) for s in (rect(-48, -14 - 22 * i, 48, 8 - 22 * i, "#c6ccd4", 7), line([(-48, -4 - 22 * i), (48, -4 - 22 * i)], "#9aa2ac", 3))],
     poly([(round(48 * math.cos(t * math.pi / 8), 1), round(-120 + 13 * math.sin(t * math.pi / 8), 1)) for t in range(16)], "#e4e8ee", 7), circ(0, -120, 6, "#9aa2ac", 3))

# ================================================================ WORLD OBJECTS
OBJECTS = []


def bbox(shapes):
    ys, xs = [], []
    for s in shapes:
        if s["shape"] in ("circle", "ellipse"):
            r, ry = s["r"], s.get("ry") or s["r"]
            if s.get("rot"):  # a turned ellipse: the larger radius, both ways
                r = ry = max(r, ry)
            ys += [s["pts"][0][1] - ry, s["pts"][0][1] + min(ry, 24)]
            xs += [s["pts"][0][0] - r, s["pts"][0][0] + r]
        else:
            ys += [p[1] for p in s["pts"]]
            xs += [p[0] for p in s["pts"]]
    return min(xs), max(xs), min(ys), max(ys)


def obj(id, name, cat, use, h, shapes, caps=(), states=(), seat=None, seats=None, clip=None, handle=None, layer="stage",
        main=None, anims=()):
    """shapes in design px (ground y=0, up negative); h = target height in world units; anchors in px (x, up-positive y)"""
    x0, x1, y0, y1 = bbox(shapes)
    assert x0 >= -512 and x1 <= 512 and y0 >= -1000, (id, x0, x1, y0)
    size = round(h * 1024 / -y0, 3)
    s = size / 1024
    w = lambda p: [round(p[0] * s, 3), round(p[1] * s, 3)]
    d = {"id": id, "name": name, "category": cat, "capabilities": list(caps), "carry_mode": "none", "look": "card",
         "shapes": [{"rot": 0, **sh} for sh in shapes], "size": size, "layer": layer}  # WorldObject has no use_for field: `use` is documentation only
    if states:
        d["states"] = list(states)
    anchors = {k: w(v) for k, v in (("seat", seat), ("handle", handle)) if v}
    if anchors:
        d["anchors"] = anchors
    if seats:
        d["seats"] = [w(p) for p in seats]
    if clip is not None:
        d["clip_y"] = round(clip * s, 3)
    if anims:
        d["anims"] = list(anims)
    if main:
        d["params"] = {"main": main}
    OBJECTS.append(d)


G, G_D, G_L, VEL = "#e0b840", "#b8901a", "#f6dc78", "#a8232f"
# throne: a tall gold seat with a red cushion, a lightning crest and a marble dais. The back layer draws behind the sitter.
obj("throne", "Golden throne", "furniture", "Zeus's seat on Olympus: @item throne: throne stage center, then @do zeus: sit throne", 2.6,
    [rect(-205, -880, 205, -300, G, 11, layer="back"), ell(0, -880, 205, 100, G, 11, layer="back"), rect(-150, -840, 150, -330, VEL, 7, layer="back"), ell(0, -840, 150, 66, VEL, 7, layer="back"),
     *[line([(0, -690), (math_x, math_y)], G_L, 5, layer="back") for math_x, math_y in [(-130, -850), (-80, -890), (0, -910), (80, -890), (130, -850)]],
     poly([(18, -820), (-44, -650), (-6, -650), (-34, -520), (46, -690), (8, -690), (48, -820)], YEL, 8, layer="back"),
     circ(-205, -920, 28, G_L, 9, layer="back"), circ(205, -920, 28, G_L, 9, layer="back"), rect(-230, -300, -190, -90, G_D, 9, layer="back"), rect(190, -300, 230, -90, G_D, 9, layer="back"),
     rect(-240, -190, 240, -60, G, 11), rect(-215, -330, 215, -190, G, 11), rect(-200, -372, 200, -326, VEL, 8), line([(-196, -340), (196, -340)], G_L, 5),
     rect(-290, -470, -215, -190, G, 11), rect(215, -470, 290, -190, G, 11), circ(-252, -490, 26, G_L, 8), circ(252, -490, 26, G_L, 8),
     rect(-340, -60, 340, 0, "#e9e4d8", 10), line([(-200, -30), (200, -30)], "#bdb6a4", 4)],
    caps=["sit"], seat=(0, 400))

# scooter: a delivery scooter with a pizza box on the back; "smoking" shows smoke from the engine and a shake.
SC, SC_D = "#3fa66a", "#2c7a4c"
obj("scooter", "Delivery scooter", "vehicle", "Danny's ride: @do danny: enter scooter, @do scooter: drive left/right; state smoking when it breaks down", 0.95,
    [circ(-232, -78, 78, BLK, 11), circ(-232, -78, 30, MET, 6), circ(252, -78, 78, BLK, 11), circ(252, -78, 30, MET, 6),
     poly([(-310, -130), (-300, -270), (-210, -318), (-60, -312), (30, -252), (96, -130)], SC, 11, layer="back"), poly([(-300, -150), (-330, -110), (-230, -78), (-170, -140)], SC_D, 9, layer="back"),
     rect(-420, -450, -190, -320, RED, 11), rect(-408, -420, -202, -396, WHT, 0), circ(-305, -362, 22, WHT, 5), circ(-305, -362, 9, RED, 0), line([(-420, -450), (-190, -450)], RED_D, 6),
     poly([(-60, -318), (-60, -350), (86, -350), (92, -312), (30, -300)], "#26282e", 9),
     rect(-50, -130, 190, -96, SC_D, 10), poly([(150, -96), (150, -290), (176, -420), (236, -440), (250, -330), (270, -130), (230, -96)], SC, 11),
     line([(206, -440), (180, -500), (110, -508)], BLK, 10), circ(104, -506, 12, BLK, 6), circ(240, -350, 26, "#fff3c4", 8), circ(240, -350, 10, YEL, 0),
     line([(176, -96), (260, -96)], MET_D, 8),
     ell(-380, -230, 46, 36, "#8d939b", 0, **W("smoking")), ell(-430, -330, 64, 48, "#a3a9b1", 0, **W("smoking")), ell(-380, -450, 86, 60, "#b8bdc4", 0, **W("smoking")), ell(-310, -580, 110, 70, "#cfd3d8", 0, **W("smoking")),
     poly([(-330, -140), (-386, -170), (-350, -116), (-410, -104), (-340, -90)], YEL, 3, **W("smoking"))],
    caps=["move", "enter"], states=["ready", "smoking"], seats=[(-40, 360)], clip=230, handle=(110, 500),
    anims=[{"kind": "sway", "amp": 1.2, "hz": 5, "when": ["smoking"]}, {"kind": "bob", "amp": 0.01, "hz": 5, "when": ["ready"]}])

# golden gate: the clouds part and a gold gate stands in the sky. closed: two leaves; open: leaves swung back, light between.
GATE, GATE_L, CLOUD = "#f1d067", "#fbe9a0", "#f4f8ff"
bars = lambda x0, x1, y0, y1, n: [line([(x0 + (x1 - x0) * i / n, y0), (x0 + (x1 - x0) * i / n, y1)], G_D, 6) for i in range(n + 1)]
obj("golden-gate", "Golden gate", "sky", "the entrance to Olympus: the clouds part and a golden gate stands in the sky; open when guests arrive", 3.0,
    [ell(0, -40, 500, 60, CLOUD, 9, layer="back"), ell(-360, -90, 140, 70, CLOUD, 9, layer="back"), ell(350, -80, 150, 80, CLOUD, 9, layer="back"), ell(-140, -120, 170, 74, "#e7f0fb", 0, layer="back"), ell(180, -126, 180, 72, "#e7f0fb", 0, layer="back"),
     rect(-340, -720, 340, -60, "#fff6c8", 0, layer="back", **W("open")), *[line([(0, -380), (math_x, math_y)], G_L, 6, layer="back", **W("open")) for math_x, math_y in [(-330, -700), (-170, -736), (0, -750), (170, -736), (330, -700), (-340, -380), (340, -380)]],
     rect(-470, -780, -340, 0, GATE, 12), rect(340, -780, 470, 0, GATE, 12), circ(-405, -836, 46, G_L, 10), circ(405, -836, 46, G_L, 10), rect(-490, -120, -320, -60, G_D, 9), rect(320, -120, 490, -60, G_D, 9),
     ell(0, -770, 470, 150, None, 20), ell(0, -770, 470, 150, GATE, 0, **W("closed")), line([(-470, -770), (-300, -880), (0, -915), (300, -880), (470, -770)], G_D, 16),
     circ(0, -900, 38, G_L, 9), poly([(0, -985), (22, -935), (-22, -935)], G_L, 6),
     rect(-340, -720, 0, -60, GATE, 11, **W("closed")), rect(0, -720, 340, -60, GATE, 11, **W("closed")), *[line([(x, -690), (x, -90)], G_D, 6, **W("closed")) for x in (-290, -240, -190, -140, -90, -40, 40, 90, 140, 190, 240, 290)],
     line([(-340, -560), (340, -560)], G_D, 9, **W("closed")), line([(-340, -240), (340, -240)], G_D, 9, **W("closed")), circ(0, -400, 62, G_L, 11, **W("closed")), circ(0, -400, 26, YEL, 6, **W("closed")),
     poly([(-340, -720), (-250, -690), (-250, -90), (-340, -60)], GATE, 11, **W("open")), poly([(340, -720), (250, -690), (250, -90), (340, -60)], GATE, 11, **W("open")),
     *[line([(-340 + 18 * i, -700 + 8 * i), (-340 + 18 * i, -70 - 6 * i)], G_D, 5, **W("open")) for i in range(1, 5)], *[line([(340 - 18 * i, -700 + 8 * i), (340 - 18 * i, -70 - 6 * i)], G_D, 5, **W("open")) for i in range(1, 5)]],
    caps=["open", "close"], states=["closed", "open"], handle=(0, 400), layer="back")

# ================================================================ CREATURES
CREATURES = []
DK, DK_L, PINK, TEETH = "#3a2a24", "#5a443b", "#d9506a", "#fbf6e8"
tube = lambda pts, w, col: [line(pts, BLK, w + 10), line(pts, col, w)]
limb = lambda w, ln, foot: [poly([(-w, 0), (w, 0), (w * 0.8, ln), (-w * 0.8, ln)], DK, 9), *foot]


def head(cx, cy, k=1.0, red=True, open_=False):
    """one dog head about (cx, cy): skull, snout, nose, ears, red eye, teeth; k scales it"""
    P = lambda x, y: (round(cx + x * k, 1), round(cy + y * k, 1))
    out = [ell(*P(0, 0), 72 * k, 58 * k, DK, 11), ell(*P(70, 18), 56 * k, 36 * k, DK_L, 10), circ(*P(118, 8), 14 * k, BLK, 5),
           poly([P(-34, -42), P(-62, -112), P(-4, -66)], DK, 9), poly([P(14, -52), P(34, -120), P(54, -62)], DK, 9)]
    if open_:
        out += [poly([P(58, 34), P(122, 40), P(108, 70), P(62, 62)], "#7a1f2a", 7), ell(*P(92, 58), 26 * k, 12 * k, PINK, 5), poly([P(70, 34), P(78, 52), P(86, 34)], TEETH, 3), poly([P(100, 36), P(108, 54), P(116, 38)], TEETH, 3)]
    else:
        out += [line([P(30, 32), P(100, 40)], BLK, 5)]
    if red:
        out += [circ(*P(16, -14), 11 * k, "#ff4a3a", 5), circ(*P(18, -14), 4 * k, BLK, 0)]
    return out


CREATURES.append({
    "id": "cerberus", "name": "Cerberus", "rig": "quadruped", "accent": PINK,
    "use_for": "the three-headed dog guarding the Underworld: growls, wags, eats a slice, three heads at once",
    "joints": {"hip": [-150, -270], "shoulder": [150, -270], "neck": [200, -380], "tail": [-250, -400]},
    "face": {"eye": [91, -58], "mouth": [172, -10]},
    "parts": {
        "body": [ell(0, -340, 250, 118, DK, 13), ell(-150, -310, 120, 112, DK, 0), ell(150, -320, 120, 112, DK, 0), ell(10, -300, 170, 60, DK_L, 0),
                 line([(-160, -450), (-130, -496), (-100, -450), (-60, -502), (-30, -454), (10, -506), (40, -456)], BLK, 8)],
        "tail": tube([(0, 0), (-50, -20), (-70, -80), (-40, -130)], 30, DK) + [poly([(-40, -130), (-66, -176), (-14, -164)], PINK, 8)],
        "head": [poly([(-50, 40), (50, -20), (100, -190), (20, -214)], DK, 12), poly([(-40, -20), (60, -40), (130, 110), (40, 150)], DK, 12),
                 *head(60, -190, 1.1, open_=True), *head(100, 120, 1.1, open_=True), *head(70, -40, 1.3)],
        "stump": [poly([(-40, 8), (-30, -90), (30, -90), (40, 10)], DK, 9), ell(0, -88, 32, 12, "#9e1f22", 7, 4)],
        "leg_front": [ell(0, 70, 54, 100, DK, 10), *limb(38, 230, [ell(10, 236, 52, 20, DK_L, 9)])],
        "leg_back": [ell(0, 70, 62, 110, DK, 10), *limb(38, 230, [ell(10, 236, 52, 20, DK_L, 9)])],
    }})


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data, key in (("great-reset-props.json", PROPS, "props"), ("great-reset-objects.json", OBJECTS, "objects"), ("great-reset-creatures.json", CREATURES, "creatures")):
        (OUT / name).write_text(json.dumps({key: data}, indent=1), encoding="utf-8")
        print(name, len(data), file=sys.stderr)


if __name__ == "__main__":
    main()
