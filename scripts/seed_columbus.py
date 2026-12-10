"""Add the "Columbus Was Lost" kit to a library: the bottle prop, World Items time-machine (ready / glitch / dead) and
caravel (sailing / wrecked), and the sandy-beach and spanish-dock sets. Everything else (sets room, black-void, sounds,
wardrobe) is already in the library. Re-running rewrites these ids. The episode is scripts/add_columbus_part.py.
Usage: python scripts/seed_columbus.py <library dir>   (try it on a copy of the library first)"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomProp, CustomSet, WorldObject  # noqa: E402
from seed_toast import piece, pshape, sh  # noqa: E402

BOTTLE = dict(
    id="bottle", name="Bottle", use_for="a green glass bottle held by the neck: a drink for the trip, drunk to the last drop",
    angle=15, grip=[0, 40],
    shapes=[pshape("poly", [[-18, 60], [18, 60], [20, -10], [8, -30], [8, -70], [-8, -70], [-8, -30], [-20, -10]], "#3f8f4f", 6),
            pshape("rect", [[-8, -84], [8, -68]], "#c9a36a", 4), pshape("rect", [[-14, 8], [14, 40]], "#f2ead2", 3)])

# --- World Items (1000 px = size units tall; the base point is the floor) ---
READY, GLITCH, DEAD = ["ready"], ["glitch"], ["dead"]
SCREEN = {"ready": "#2ecc71", "glitch": "#e74c3c", "dead": "#3a3a3a"}
TIME_MACHINE = dict(
    id="time-machine", name="Time machine", category="other", capabilities=["enter"], carry_mode="none", look="card", size=2.6, seats=[[0, 0.95]], clip_y=1.1,
    layer="stage", states=["ready", "glitch", "dead"],
    use_for="a blue phone-booth time machine with an antenna and a GPS screen: green (ready), red and zigzagging (glitch), grey and smoking (dead)",
    shapes=[
        sh("rect", [[-240, -40], [240, 0]], "#2b2b33", 8),
        *[sh("rect", [[-200, -780], [200, -40]], c, 10, [s]) for s, c in (("ready", "#4f78a8"), ("glitch", "#4f78a8"), ("dead", "#8a8f99"))],
        sh("rect", [[-170, -720], [170, -420]], "#cfe8f7", 7),
        sh("line", [[0, -780], [0, -910]], "#2b2b33", 8), sh("circle", [[0, -925]], "#ffc61a", 6, r=22),
        *[sh("rect", [[-150, -380], [150, -190]], SCREEN[s], 8, [s]) for s in SCREEN],
        sh("circle", [[0, -285]], "#ffffff", 5, ["ready"], r=34), sh("line", [[0, -251], [0, -215]], "#ffffff", 6, ["ready"]),
        sh("line", [[-120, -230], [-60, -340], [0, -240], [60, -350], [120, -250]], "#fff2a8", 7, GLITCH),
        sh("line", [[-60, -330], [60, -230]], "#555555", 7, DEAD), sh("line", [[-60, -230], [60, -330]], "#555555", 7, DEAD)],
    anims=[{"kind": "pulse", "amp": 0.02, "hz": 2.0, "when": READY}, {"kind": "blink", "amp": 0.5, "hz": 5.0, "when": GLITCH}],
    emitters=[{"kind": "sparks", "at": [0, 1.6], "scale": 0.6, "when": GLITCH}, {"kind": "smoke", "at": [0, 1.7], "scale": 0.7, "when": DEAD}])

SAIL, WRECK = ["sailing"], ["wrecked"]
CARAVEL = dict(
    id="caravel", name="Spanish caravel", category="other", capabilities=[], carry_mode="none", look="card", size=3.0,
    layer="mid", states=["sailing", "wrecked"],
    use_for="a small wooden Spanish ship with two cream sails marked with red crosses: sails (sailing), tilted with a broken mast on the sand (wrecked)",
    shapes=[
        sh("poly", [[-420, -140], [420, -140], [340, -10], [-330, -10]], "#8a5a34", 9, SAIL),
        sh("line", [[-300, -90], [300, -90]], "#5a381a", 5, SAIL), sh("line", [[0, -140], [0, -720]], "#5a381a", 10, SAIL),
        sh("line", [[-250, -140], [-250, -520]], "#5a381a", 8, SAIL),
        sh("rect", [[-170, -690], [170, -300]], "#f4efe0", 8, SAIL), sh("rect", [[-215, -500], [-95, -300]], "#f4efe0", 7, SAIL),
        sh("line", [[0, -650], [0, -340]], "#c0392b", 14, SAIL), sh("line", [[-110, -520], [110, -520]], "#c0392b", 14, SAIL),
        sh("poly", [[-420, -140], [420, -170], [350, -40], [-330, 0]], "#8a5a34", 9, WRECK),
        sh("line", [[-300, -90], [300, -110]], "#5a381a", 5, WRECK), sh("line", [[40, -160], [150, -420]], "#5a381a", 10, WRECK),
        sh("line", [[-250, -140], [-330, -330]], "#5a381a", 8, WRECK),
        sh("poly", [[150, -420], [90, -340], [200, -300], [260, -380]], "#f4efe0", 8, WRECK),
        sh("line", [[-330, -330], [-420, -250]], "#c0392b", 10, WRECK)],
    anims=[{"kind": "bob", "amp": 0.03, "hz": 0.6, "when": SAIL}],
    emitters=[])

ITEMS = [TIME_MACHINE, CARAVEL]

BEACH = dict(
    id="sandy-beach", name="Sandy beach", kind="outdoor", floor="#ecd8a0", back="#bfe6f7", tufts=False,
    use_for="an empty tropical beach: pale sand, shallow blue sea behind, a few palm trees; a place nobody has a map of",
    pieces=[piece("box", [0, 0.6, -3.2], [18, 1.2, 0.3], "#49b0d8", backdrop=True),
            piece("cyl", [-3.4, 1.1, -1.9], [0.07, 0.11, 2.2], "#8a5a34"), piece("ball", [-3.4, 2.35, -1.9], [0.55], "#4fa35a"),
            piece("cyl", [3.6, 0.95, -1.9], [0.07, 0.11, 1.9], "#8a5a34"), piece("ball", [3.6, 2.05, -1.9], [0.5], "#4fa35a")],
    lights=[])

DOCK = dict(
    id="spanish-dock", name="Spanish dock", kind="outdoor", floor="#a07848", back="#c6dcec",
    use_for="a dry wooden dock on a Spanish harbour at dawn: planks, crates, barrels and a bollard, blue sea behind; a ship moors beside it",
    pieces=[piece("box", [0, 0.6, -3.2], [18, 1.2, 0.3], "#49b0d8", backdrop=True),
            piece("box", [-3.4, 0.3, -1.6], [0.7, 0.6, 0.7], "#b98a52"), piece("box", [-3.4, 0.9, -1.6], [0.6, 0.6, 0.6], "#b98a52"),
            piece("cyl", [-4.5, 0.4, -1.5], [0.3, 0.3, 0.8], "#7a4f2c"), piece("cyl", [3.8, 0.28, -1.7], [0.16, 0.2, 0.5], "#23262d")],
    lights=[])


def seed(library) -> list[str]:
    added = []
    for kind, model, save, items in (("prop", CustomProp, io.save_prop, [BOTTLE]), ("object", WorldObject, io.save_object, ITEMS),
                                     ("set", CustomSet, io.save_set, [BEACH, DOCK])):
        for d in items:
            save(library, model.model_validate({k: v for k, v in d.items() if not (model is WorldObject and k == "use_for")}))
            added.append(f"{kind} {d['id']}")
    return added


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))))
