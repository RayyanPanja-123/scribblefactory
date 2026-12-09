"""Add the "The First Guy to Eat an Egg" kit to a library: the cow creature (the chicken is the built-in body), caveman
wardrobe (one-shoulder spotted tunic, unibrow), props (wooden club, tiny spatula, fried egg), World Items (egg with four
states, campfire on a rock, aroma lines, an egg speech bubble, sparkle lines), the beige-paper set, a spatula-flip
action and placeholder sounds (plop, egg_crack, sizzle_loop, record_scratch: replace the files in library/sfx/).
Re-running rewrites these ids; sounds are add-only. The episode is scripts/add_egg_part.py.
Usage: python scripts/seed_egg.py <library dir>   (try it on a copy of the library first)"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np  # noqa: E402

from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomAction, CustomCreature, CustomProp, CustomSet, WardrobeItem, WorldObject  # noqa: E402
from seed_toast import SR, _t, key, pshape, seed_sounds, sh  # noqa: E402


def cs(shape, pts, fill, width=9, r=None, ry=None, rot=0):
    return {"shape": shape, "pts": pts, "fill": fill, "width": width, "r": r, "ry": ry, "rot": rot}


# --- creature: a boxy scribble cow on the quadruped rig (about 560 tall) ---
COW = dict(
    id="cow", name="Cow", rig="quadruped", accent="#1c1a1a",
    use_for="a boxy scribble cow with black spots, a pink muzzle and wide, nervous side-eyes; stands, chews, stares",
    joints={"hip": [-150, -340], "shoulder": [150, -340], "neck": [190, -450], "tail": [-245, -430]},
    face={"mouth": [140, 30]},
    parts={
        "body": [cs("ellipse", [[0, -400]], "$main", 11, r=250, ry=140),
                 cs("ellipse", [[-110, -440]], "$accent", 0, r=58, ry=40, rot=-15), cs("ellipse", [[70, -370]], "$accent", 0, r=62, ry=44),
                 cs("ellipse", [[150, -450]], "$accent", 0, r=38, ry=28), cs("ellipse", [[-30, -345]], "$accent", 0, r=34, ry=22),
                 cs("ellipse", [[-80, -262]], "#f2a6b5", 7, r=42, ry=28)],
        "tail": [cs("line", [[0, 0], [-34, 90], [-22, 180]], "#1c1a1a", 9), cs("ellipse", [[-22, 196]], "$accent", 7, r=22, ry=34)],
        "head": [cs("poly", [[-20, -70], [150, -80], [170, 40], [-10, 64]], "$main", 11),
                 cs("rect", [[112, -6], [180, 58]], "#f2a6b5", 8),
                 cs("poly", [[-14, -74], [-52, -120], [10, -100]], "$main", 8), cs("poly", [[36, -76], [60, -130], [80, -80]], "#e8dcc0", 7),
                 cs("ellipse", [[56, -22]], "#ffffff", 7, r=28, ry=32), cs("ellipse", [[112, -26]], "#ffffff", 7, r=28, ry=32),
                 cs("circle", [[70, -22]], "#111111", 3, r=12), cs("circle", [[126, -26]], "#111111", 3, r=12),
                 cs("circle", [[150, 24]], "#1c1a1a", 3, r=5), cs("line", [[24, -74], [30, -100]], "#1c1a1a", 6),
                 cs("ellipse", [[30, 40]], "#bfe3f2", 5, r=9, ry=14)],
        "leg_front": [cs("rect", [[-24, 0], [24, 330]], "$main", 9), cs("rect", [[-28, 296], [28, 336]], "#2b2b2b", 8)],
        "leg_back": [cs("rect", [[-26, 0], [26, 330]], "$main", 9), cs("rect", [[-30, 296], [30, 336]], "#2b2b2b", 8)],
    })

# --- wardrobe (anchor neck as the other tops: torso y 14..255) ---
TUNIC = dict(
    id="caveman-tunic", name="Caveman tunic", slot="top", colorable=True, default_color="#c9a36a", default_accent="#5a3a1e", layers=[
        {"shape": "poly", "anchor": "neck", "fill": "$color", "width": 8, "behind": False,
         "pts": [[50, -6], [100, 20], [106, 255], [90, 282], [60, 258], [30, 284], [0, 258], [-30, 284], [-60, 258], [-90, 282], [-106, 255], [-100, 120]]},
        {"shape": "line", "anchor": "neck", "fill": "$accent", "width": 7, "behind": False, "pts": [[50, -6], [-100, 120]]},
        *[{"shape": "circle", "anchor": "neck", "pts": [[x, y]], "r": r, "fill": "$accent", "width": 0, "behind": False}
          for x, y, r in ((50, 80, 17), (-30, 150, 20), (62, 170, 14), (-70, 215, 16), (10, 225, 13), (78, 230, 12), (-8, 100, 11))],
        {"shape": "line", "anchor": "neck", "fill": "$accent", "width": 6, "behind": False, "pts": [[-104, 236], [104, 236]]}])

UNIBROW = dict(
    id="heavy-unibrow", name="Heavy unibrow", slot="face", colorable=True, default_color="#2a1d14", default_accent="#2a1d14", layers=[
        {"shape": "line", "anchor": "eyes", "fill": "$color", "width": 24, "behind": False,
         "pts": [[-112, -52], [-58, -66], [0, -56], [58, -66], [112, -52]]},
        {"shape": "line", "anchor": "eyes", "fill": "$color", "width": 12, "behind": False, "pts": [[-20, -60], [20, -60]]}])

# --- props (hand space) ---
PROPS = [
    dict(id="wooden-club", name="Wooden club", use_for="a heavy caveman club held upright", angle=20, grip=[0, 60],
         shapes=[pshape("poly", [[-10, 70], [10, 70], [16, -40], [30, -80], [18, -110], [-18, -110], [-30, -80], [-16, -40]], "#8a5a34", 7),
                 pshape("line", [[-8, -60], [8, -30]], "#5a381a", 4), pshape("line", [[-10, 0], [8, 20]], "#5a381a", 4)]),
    dict(id="tiny-spatula", name="Tiny spatula", use_for="a primitive wooden stick with a flat paddle end, for flipping an egg",
         angle=-10, grip=[0, 40],
         shapes=[pshape("line", [[0, 70], [0, -30]], "#8a5a34", 9), pshape("rect", [[-22, -80], [22, -26]], "#a47244", 7),
                 pshape("line", [[-8, -70], [-8, -36]], "#7a4a24", 3)]),
    dict(id="fried-egg", name="Fried egg", use_for="a sunny-side-up egg held in a hand; the thing being eaten",
         shapes=[pshape("poly", [[-34, 0], [-22, -22], [4, -30], [30, -18], [40, 6], [22, 26], [-8, 30], [-30, 20]], "#ffffff", 5),
                 pshape("circle", [[2, -2]], "#ffc61a", 3, r=15)]),
]

SET = dict(id="beige-paper", name="Beige paper", kind="indoor", floor="#e6d6b2", back="#f3e7cb",
           use_for="a plain warm beige paper background with a worn ground: a cartoon doodle stage with nothing else on it",
           pieces=[])

# --- World Items (card: 1000 px = `size` units tall; the base point is the floor) ---
OFFSTATE = lambda *s: list(s)  # noqa: E731
EGG = dict(
    id="egg", name="Egg", category="other", capabilities=[], carry_mode="none", look="card", size=2.0, layer="stage",
    states=["whole", "whole-on-rock", "fried-on-rock", "fried"],
    shapes=[
        sh("ellipse", [[0, -34]], "#fbfaf3", 6, ["whole"], r=23, ry=32), sh("line", [[-12, -50], [-7, -40]], "#d9d4c4", 3, ["whole"]),
        sh("ellipse", [[0, -355]], "#fbfaf3", 8, ["whole-on-rock"], r=58, ry=80), sh("line", [[-30, -395], [-18, -370]], "#d9d4c4", 5, ["whole-on-rock"]),
        sh("poly", [[-120, -246], [-80, -290], [-10, -300], [60, -284], [118, -256], [104, -236], [30, -228], [-60, -228]], "#ffffff", 8, ["fried-on-rock"]),
        sh("circle", [[-4, -272]], "#ffc61a", 6, ["fried-on-rock"], r=40), sh("circle", [[-14, -283]], "#fff2a8", 0, ["fried-on-rock"], r=11),
        sh("poly", [[-48, 0], [-32, -18], [-4, -22], [24, -15], [47, -4], [42, 4], [12, 7], [-24, 7]], "#ffffff", 6, ["fried"]),
        sh("circle", [[-2, -10]], "#ffc61a", 4, ["fried"], r=16)],
    anims=[{"kind": "pulse", "amp": 0.04, "hz": 3.0, "when": ["fried-on-rock"]}],
    emitters=[{"kind": "smoke", "at": [0, 0.6], "scale": 0.5, "when": ["fried-on-rock"]}])

FIRE = ["lit"]
CAMPFIRE = dict(
    id="campfire-rock", name="Campfire with cooking rock", category="env", capabilities=[], carry_mode="none", look="card", size=2.0,
    layer="stage", states=["lit"],
    use_for="crossed logs, layered orange and yellow flames and a flat grey cooking stone on top; flickers (the egg sits on the stone)",
    shapes=[
        sh("poly", [[-250, -30], [-230, -70], [250, -10], [240, 24], [-240, 20]], "#7a4a24", 9, FIRE),
        sh("poly", [[250, -30], [230, -70], [-250, -10], [-240, 24], [240, 20]], "#8a5a34", 9, FIRE),
        sh("poly", [[-190, -60], [-150, -170], [-110, -100], [-60, -230], [-10, -120], [40, -250], [90, -120], [140, -200], [170, -90], [200, -60]], "#ff7a1f", 9, FIRE),
        sh("poly", [[-120, -70], [-80, -140], [-40, -100], [0, -190], [50, -100], [90, -150], [130, -70]], "#ffc21f", 6, FIRE),
        sh("poly", [[-50, -76], [-20, -110], [10, -90], [40, -130], [60, -76]], "#fff2a8", 0, FIRE),
        sh("rect", [[-230, -230], [-170, -150]], "#8e9096", 8, FIRE), sh("rect", [[170, -230], [230, -150]], "#8e9096", 8, FIRE),
        sh("rect", [[-260, -258], [260, -226]], "#a9acb3", 9, FIRE), sh("line", [[-210, -246], [-120, -246]], "#d6d8dd", 5, FIRE)],
    anims=[{"kind": "pulse", "amp": 0.02, "hz": 5.0, "when": FIRE}],
    emitters=[{"kind": "sparks", "at": [0, 0.3], "scale": 0.9, "when": FIRE}])

WAVE = [[0, 0], [28, -60], [-28, -120], [28, -180], [-28, -240], [28, -300], [0, -360]]
AROMA = dict(
    id="aroma-lines", name="Aroma lines", category="other", capabilities=[], carry_mode="none", look="card", size=1.0, layer="stage",
    use_for="wavy vertical squiggle lines for a food smell drifting up (place beside the character who smells it)",
    shapes=[sh("line", [[x + px, y - 140] for px, y in WAVE], "#a8905a", 9) for x in (-80, 0, 80)],
    anims=[{"kind": "bob", "amp": 0.06, "hz": 0.9, "when": None}, {"kind": "blink", "amp": 0.35, "hz": 1.4, "when": None}])

BUBBLE = dict(
    id="egg-bubble", name="Egg speech bubble", category="other", capabilities=[], carry_mode="none", look="card", size=2.2, layer="front",
    use_for="a sketchy speech bubble with a doodled fried egg in it, above a speaker's head (place at the speaker's x)",
    shapes=[sh("poly", [[-150, -700], [-80, -640], [-20, -700]], "#ffffff", 9), sh("ellipse", [[0, -830]], "#ffffff", 9, r=240, ry=150),
            sh("rect", [[-146, -708], [-26, -690]], "#ffffff", 0),
            sh("poly", [[-120, -820], [-70, -880], [0, -895], [80, -875], [130, -830], [100, -775], [20, -762], [-70, -775]], "#fffdf6", 6),
            sh("circle", [[4, -828]], "#ffc61a", 5, r=44)],
    anims=[{"kind": "bob", "amp": 0.03, "hz": 0.7, "when": None}])

SPARKLE = dict(
    id="sparkle-lines", name="Sparkle lines", category="other", capabilities=[], carry_mode="none", look="card", size=2.2, layer="front",
    use_for="short yellow sparkle lines radiating around a head: a sudden delight (place at the character's x)",
    shapes=[*[sh("line", [[round(170 * c), round(-600 + 170 * s)], [round(260 * c), round(-600 + 260 * s)]], "#ffc61a", 10)
              for c, s in ((1, 0), (0.7, 0.7), (0, 1), (-0.7, 0.7), (-1, 0), (-0.7, -0.7), (0, -1), (0.7, -0.7))],
            sh("poly", [[-300, -840], [-280, -800], [-240, -780], [-280, -760], [-300, -720], [-320, -760], [-360, -780], [-320, -800]], "#fff2a8", 6),
            sh("poly", [[300, -860], [316, -830], [346, -815], [316, -800], [300, -770], [284, -800], [254, -815], [284, -830]], "#fff2a8", 6)],
    anims=[{"kind": "pulse", "amp": 0.12, "hz": 3.0, "when": None}])

ITEMS = [EGG, CAMPFIRE, AROMA, BUBBLE, SPARKLE]

ACTIONS = [dict(
    id="spatula-flip", name="Spatula flip", duration=1.4, loop=False, facing="camera", move=0, requires_prop=["tiny-spatula"],
    use_for="a proud flip with the spatula in the right hand: dips low, then a quick lift and turn",
    keys=[key(0), key(0.25, ((-14, 0), (-40, -60)), 2), key(0.45, ((-14, 0), (-85, -80)), 4), key(0.65, ((-14, 0), (-30, -20)), 0),
          key(0.85, ((-14, 0), (-70, -70)), 3), key(1, ((-14, 0), (-20, -10)))])]


# --- placeholder sounds (synthesized) ---
def _plop():
    t = _t(0.35)
    return np.sin(2 * np.pi * np.cumsum(900 * np.exp(-t * 9) + 140) / SR) * np.exp(-t * 14)


def _crack():
    rng, t = np.random.default_rng(3), _t(0.4)
    return np.diff(rng.normal(size=t.size), prepend=0) * (np.exp(-t * 40) + 0.6 * np.exp(-((t - 0.12) ** 2) * 9000) + 0.4 * np.exp(-((t - 0.2) ** 2) * 9000))


def _sizzle():
    rng, t = np.random.default_rng(5), _t(6.0)
    n = np.diff(rng.normal(size=t.size), prepend=0) * (0.6 + 0.4 * rng.random(t.size) ** 4)
    return n * np.minimum(1, np.minimum(t * 4, (6.0 - t) * 4))  # fades at both ends so it loops cleanly


def _scratch():
    rng, t = np.random.default_rng(9), _t(0.9)
    f = 2200 * np.exp(-t * 2.4)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.8 * rng.normal(size=t.size)) * np.minimum(1, t * 40) * np.exp(-t * 2.2)


SOUNDS = [("plop", "Plop.mp3", "Plop", "a soft comic plop: something small drops onto the ground", _plop, 0.8),
          ("egg_crack", "Egg Crack.mp3", "Egg Crack", "an egg cracks open: a shell breaks", _crack, 0.8),
          ("sizzle_loop", "Sizzle Loop.mp3", "Sizzle Loop", "food sizzling on a hot surface (6 s, loops cleanly)", _sizzle, 0.5),
          ("record_scratch", "Record Scratch.mp3", "Record Scratch", "a record scratch: everything stops, a freeze-frame sting", _scratch, 0.8)]


def seed(library) -> list[str]:
    added = []
    for kind, model, save, items in (
            ("creature", CustomCreature, io.save_creature, [COW]), ("wardrobe", WardrobeItem, io.save_wardrobe_item, [TUNIC, UNIBROW]),
            ("prop", CustomProp, io.save_prop, PROPS), ("object", WorldObject, io.save_object, ITEMS),
            ("set", CustomSet, io.save_set, [SET]), ("action", CustomAction, io.save_action, ACTIONS)):
        for d in items:
            save(library, model.model_validate({k: v for k, v in d.items() if not (model is WorldObject and k == "use_for")}))
            added.append(f"{kind} {d['id']}")
    return added + seed_sounds(library, SOUNDS)


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))))
