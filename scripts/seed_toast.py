"""Add the "How to Make Toast" kit to a library: sets kitchen / black-void, World Items dining-table / toaster /
bread-slice / floating-sun (a drawing per state), props bread-slice / burnt-toast (what @hold and `eat` take), custom
actions stare-blankly / drop-item / t-pose-float and placeholder sounds synthesized here (pigeon_coo, crunch_bite,
slide_whistle: replace the files in library/sfx/ with real ones any time). Re-running rewrites these ids; sounds are add-only. The episode itself is scripts/add_toast_part.py.
Usage: python scripts/seed_toast.py <library dir>   (try it on a copy of the library first)"""
import math
import subprocess
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np  # noqa: E402

from pipeline.scribble import io, sfx  # noqa: E402
from pipeline.scribble.schemas import CustomAction, CustomProp, CustomSet, WorldObject  # noqa: E402


def sh(shape, pts, fill=None, width=8, when=None, **kw):
    return {"shape": shape, "pts": pts, "fill": fill, "width": width, "when": when} | kw


def piece(shape, at, size, color, backdrop=True, texture=None):
    d = {"shape": shape, "at": at, "size": size, "color": color, "backdrop": backdrop, "outline": True}
    return d | ({"texture": texture} if texture else {})


# --- World Items. The table, toaster and bread cards are all 1.6 tall (1000 px = 1.6 units): the table top is at
# y -520 (0.83 units; a stickman is 1.45 tall) and the toaster / bread are drawn at their place over it, so placed at
# the same x they line up ---
def slice_shapes(dy, fill, crust, when):
    """a bread slice with its two bumps, its bottom edge at y = dy"""
    return [sh("rect", [[-80, dy - 110], [80, dy]], fill, 8, when),
            sh("circle", [[-40, dy - 112]], fill, 8, when, r=46), sh("circle", [[40, dy - 112]], fill, 8, when, r=46),
            sh("rect", [[-62, dy - 112], [62, dy - 40]], fill, 0, when),
            sh("line", [[-70, dy - 6], [70, dy - 6]], crust, 6, when)]


TABLE = dict(id="dining-table", name="Dining table", category="furniture", capabilities=[], carry_mode="none",
             look="card", size=1.6, layer="stage", use_for="a wooden kitchen / dining table; set the toaster on it",
             shapes=[sh("rect", [[-470, -520], [470, -470]], "#8b5a2b", 8), sh("rect", [[-430, -470], [430, -440]], "#6e4521", 6),
                     *[sh("rect", [[x - 22, -440], [x + 22, 0]], "#6e4521", 8) for x in (-390, 390)],
                     sh("line", [[-390, -240], [390, -240]], "#5a381a", 8)])

HOT, OFF = ["glowing-red"], ["idle"]
TOASTER = dict(
    id="toaster", name="Toaster", category="equipment", capabilities=[], carry_mode="none", look="card", size=1.6,
    layer="stage", states=["idle", "glowing-red", "exploded"],
    use_for="a chrome two-slice toaster on the dining-table (idle); glowing-red when overloaded; exploded: blown "
            "apart and floating in the air (place it at the table's x)",
    shapes=[
        sh("rect", [[-130, -700], [130, -520]], "#c8ccd4", 9, OFF), sh("rect", [[-90, -705], [90, -690]], "#2a2a2e", 6, OFF),
        sh("rect", [[130, -640], [160, -610]], "#2a2a2e", 6, OFF), sh("line", [[-100, -650], [100, -650]], "#eef0f4", 8, OFF), sh("circle", [[-90, -565]], "#2a2a2e", 5, OFF, r=16),
        sh("circle", [[90, -565]], "#2a2a2e", 5, OFF, r=16), sh("rect", [[-85, -705], [-10, -692]], "#000000", 0, OFF),
        sh("rect", [[-130, -700], [130, -520]], "#ff3b2f", 9, HOT), sh("rect", [[-90, -705], [90, -690]], "#fff1a8", 6, HOT),
        sh("rect", [[130, -640], [160, -610]], "#2a2a2e", 6, HOT), sh("line", [[-100, -650], [100, -650]], "#ffd36a", 10, HOT),
        sh("rect", [[-60, -600], [60, -560]], "#ffd36a", 0, HOT),
        sh("poly", [[-150, -780], [-20, -805], [10, -700], [-120, -660]], "#4a4d55", 9, ["exploded"]),
        sh("poly", [[30, -760], [150, -750], [140, -640], [60, -670]], "#c8ccd4", 9, ["exploded"]),
        sh("poly", [[-40, -670], [20, -620], [-30, -600]], "#1a1a1e", 6, ["exploded"]),
        sh("line", [[-90, -805], [-70, -850], [-50, -805]], "#8a8d95", 6, ["exploded"]),
        sh("circle", [[-60, -650]], "#ff7a2f", 0, ["exploded"], r=30), sh("circle", [[90, -780]], "#ffd36a", 0, ["exploded"], r=20)],
    anims=[{"kind": "pulse", "amp": 0.08, "hz": 3.0, "when": HOT}, {"kind": "bob", "amp": 0.12, "hz": 0.35, "when": ["exploded"]},
           {"kind": "sway", "amp": 5, "hz": 0.3, "when": ["exploded"]}],
    emitters=[{"kind": "smoke", "at": [0, 1.15], "scale": 1.0, "when": HOT},
              {"kind": "sparks", "at": [0, 1.2], "scale": 1.2, "when": ["exploded"]}])

RAW, BURNT = ["raw"], ["burnt-black"]
BREAD = dict(
    id="bread-slice", name="Bread slice", category="other", capabilities=[], carry_mode="none", look="card", size=1.6,
    layer="stage", states=["raw", "burnt-black"],
    use_for="raw: a slice sunk into the toaster's slot (peeking out of it); burnt-black: charred, hovering above the "
            "floating toaster. A slice in a hand is the prop bread-slice / burnt-toast",
    shapes=[*slice_shapes(-690, "#ecd29a", "#c58f4a", RAW), *slice_shapes(-880, "#17120f", "#050403", BURNT),
            sh("line", [[-50, -940], [-20, -980]], "#3a3a3a", 5, BURNT), sh("line", [[30, -950], [55, -985]], "#3a3a3a", 5, BURNT)],
    anims=[{"kind": "bob", "amp": 0.1, "hz": 0.4, "when": BURNT}, {"kind": "sway", "amp": 8, "hz": 0.3, "when": BURNT}])

SCREAM = ["screaming-face"]
CY, R = -690, 210  # the sun's centre in the card (high up: the card is 5 units tall) and its radius
SUN = dict(
    id="floating-sun", name="Floating sun", category="sky", capabilities=[], carry_mode="none", look="card", size=5.0,
    layer="back", states=["normal", "screaming-face"],
    use_for="a cartoon sun with rays high in the frame; screaming-face: eyes wide, mouth wide open, pulsing",
    shapes=[*[sh("line", [[round(1.5 * R * math.cos(a)), round(CY + 1.5 * R * math.sin(a))],
                          [round(1.25 * R * math.cos(a)), round(CY + 1.25 * R * math.sin(a))]], "#ffb703", 12)
              for a in [i * math.pi / 6 for i in range(12)]],
            sh("circle", [[0, CY]], "#ffd23f", 9, r=R),
            sh("line", [[-80, CY + 70], [-40, CY + 110], [40, CY + 110], [80, CY + 70]], "#7a4a00", 8, ["normal"]),
            sh("circle", [[-70, CY - 40]], "#7a4a00", 0, ["normal"], r=14), sh("circle", [[70, CY - 40]], "#7a4a00", 0, ["normal"], r=14),
            sh("ellipse", [[-75, CY - 45]], "#ffffff", 7, SCREAM, r=44, ry=54), sh("ellipse", [[75, CY - 45]], "#ffffff", 7, SCREAM, r=44, ry=54),
            sh("circle", [[-75, CY - 40]], "#111111", 0, SCREAM, r=12), sh("circle", [[75, CY - 40]], "#111111", 0, SCREAM, r=12),
            sh("line", [[-130, CY - 120], [-40, CY - 95]], "#7a4a00", 9, SCREAM), sh("line", [[130, CY - 120], [40, CY - 95]], "#7a4a00", 9, SCREAM),
            sh("ellipse", [[0, CY + 85]], "#2a0a0a", 7, SCREAM, r=58, ry=90)],
    anims=[{"kind": "pulse", "amp": 0.1, "hz": 2.0, "when": SCREAM}, {"kind": "sway", "amp": 3, "hz": 0.15, "when": None}])

ITEMS = [TABLE, TOASTER, BREAD, SUN]


def pshape(shape, pts, fill, width=5, r=None):
    return {"shape": shape, "pts": pts, "fill": fill, "width": width, "r": r}


def slice_prop(fill):
    return [pshape("rect", [[-30, -20], [30, 38]], fill, 5), pshape("circle", [[-15, -22]], fill, 5, 17),
            pshape("circle", [[15, -22]], fill, 5, 17), pshape("rect", [[-24, -24], [24, 10]], fill, 0)]


PROPS = [
    dict(id="bread-slice", name="Bread slice", use_for="a raw slice of bread held in a hand", shapes=slice_prop("#ecd29a")),
    dict(id="burnt-toast", name="Burnt toast", use_for="a charred black slice of toast held in a hand or eaten",
         shapes=slice_prop("#17120f") + [pshape("line", [[-14, 4], [10, 22]], "#4a4a4a", 3)]),
]

SETS = [
    dict(id="kitchen", name="Kitchen", kind="indoor", floor="#d9c9a8", back="#f3e6c4",
         use_for="a bright kitchen: counter with a window and cabinets behind the cast; a table goes in front as a World Item",
         pieces=[piece("box", [0, 0.47, -2.2], [7.2, 0.94, 0.7], "#b9895b", texture="planks"),
                 piece("box", [0, 0.97, -2.2], [7.3, 0.08, 0.76], "#e8e1d2", texture="marble"),
                 piece("box", [0, 1.75, -2.56], [9, 1.2, 0.06], "#f1ede2", texture="tiles"),
                 piece("box", [-1.9, 2.4, -2.5], [1.5, 1.3, 0.05], "#f6f6f6"),
                 piece("box", [-1.9, 2.4, -2.46], [1.3, 1.1, 0.05], "#9fd3f5"),
                 piece("box", [-1.9, 2.4, -2.44], [0.05, 1.1, 0.05], "#f6f6f6"),
                 piece("box", [2.3, 2.55, -2.4], [2.4, 1.0, 0.45], "#b9895b", texture="planks")],
         lights=[{"at": [-1.9, 0, -1.0], "color": "#fff3c4", "radius": 2.4, "strength": 0.4}]),
    dict(id="black-void", name="Black void", kind="indoor", floor="#000000", back="#000000",
         use_for="a solid black empty void: nothing but whatever floats in it (summoned toast, a pigeon, a screaming sun)",
         pieces=[]),
]


def key(t, arms=((-14, 0), (14, 0)), lean=0):
    return {"t": t, "arms": [list(a) for a in arms], "legs": [-6, 6], "knees": [0, 0], "lean": lean, "ease": "in-out"}


ACTIONS = [
    dict(id="stare-blankly", name="Stare blankly", duration=2.0, loop=True, facing="camera", move=0,
         use_for="a motionless dead-eyed stare (pair with @face deadpan or blank): the shot where nothing moves",
         keys=[key(0), key(0.5, lean=1), key(1)]),
    dict(id="drop-item", name="Drop item", duration=0.9, loop=False, facing="camera", move=0,
         use_for="lets go of what is in the hand: the right arm lifts, opens, then falls limp (the bread goes into the toaster)",
         keys=[key(0), key(0.35, ((-14, 0), (-100, -20)), 3), key(0.6, ((-14, 0), (-100, -20)), 3), key(1, ((-8, 0), (8, 0)))]),
    dict(id="t-pose-float", name="T-pose float", duration=2.4, loop=True, facing="camera", move=0,
         use_for="arms straight out, rigid, legs together: the character drifts upward (raise it with @at ... y)",
         keys=[key(0, ((-90, 0), (90, 0))), key(0.5, ((-90, 0), (90, 0)), 2), key(1, ((-90, 0), (90, 0)))]),
]


# --- placeholder sounds: synthesized mono, written as mp3 ---
SR = 44100


def _t(sec):
    return np.linspace(0, sec, int(SR * sec), endpoint=False)


def _coo():
    t = _t(1.1)
    f = 330 + 90 * np.sin(np.pi * np.clip(t / 0.45, 0, 1)) - 60 * np.clip((t - 0.5) / 0.6, 0, 1)
    env = np.sin(np.pi * np.clip(t / 0.55, 0, 1)) ** 2 * 0.7 + np.sin(np.pi * np.clip((t - 0.5) / 0.6, 0, 1)) ** 2 * 0.9
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env * np.exp(-t * 1.2)


def _crunch():
    rng, out = np.random.default_rng(7), np.zeros(int(SR * 0.7))
    for start in (0.0, 0.12, 0.27, 0.4):
        n = int(SR * 0.09)
        burst = np.diff(rng.normal(size=n) * np.exp(-np.arange(n) / (SR * 0.018)), prepend=0)  # high-passed: crisp
        i = int(SR * start)
        out[i:i + n] += burst
    return out


def _whistle():
    t = _t(1.3)
    f = 400 * (2 ** (3.2 * t / 1.3))  # a long upward slide
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t * 30) * np.minimum(1, (1.3 - t) * 8)


SOUNDS = [("pigeon_coo", "Pigeon Coo.mp3", "Pigeon Coo", "a pigeon coos: a bird nearby, quiet comic weirdness", _coo, 0.7),
          ("crunch_bite", "Crunch Bite.mp3", "Crunch Bite", "a loud crunchy bite: eating crisp toast or a cracker", _crunch, 0.8),
          ("slide_whistle", "Slide Whistle.mp3", "Slide Whistle", "a slide whistle rising: something floats up or flies away", _whistle, 0.7)]


def seed_sounds(library, sounds=None) -> list[str]:
    reg, done = sfx.load_sfx(library), []
    have = {x.id for x in reg.sfx}
    for sid, fname, name, purpose, make, vol in sounds or SOUNDS:
        if sid in have:
            continue
        data = np.asarray(make(), dtype=float)
        data = data / max(1e-9, np.max(np.abs(data))) * 0.9
        out = sfx.sfx_dir(library) / fname
        wav = out.with_suffix(".wav")
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR)
            w.writeframes((data * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-b:a", "128k", str(out)], check=True)
        wav.unlink()
        reg.sfx.append(sfx.SfxEntry(id=sid, file=fname, name=name, purpose=purpose, default_volume=vol))
        done.append(f"sfx {sid}")
    if done:
        sfx.save_sfx(library, reg)
    return done


def seed(library) -> list[str]:
    added = []
    for kind, have, model, save, items in (
            ("prop", set(io.prop_kinds(library)), CustomProp, io.save_prop, PROPS),
            ("object", set(io.world_object_kinds(library)), WorldObject, io.save_object, ITEMS),
            ("set", {s.id for s in io.load_sets(library).sets}, CustomSet, io.save_set, SETS),
            ("action", {a.id for a in io.load_actions(library).actions}, CustomAction, io.save_action, ACTIONS)):
        for d in items:
            if True:  # ponytail: our own items are rewritten on every run, so a drawing fix lands; ids of others never clash
                save(library, model.model_validate({k: v for k, v in d.items() if not (model is WorldObject and k == "use_for")}))  # a World Item has no use_for: its comment stays here
                added.append(f"{kind} {d['id']}")
    return added + seed_sounds(library)


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))) or "nothing to add")
