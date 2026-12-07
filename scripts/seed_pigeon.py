"""Add the Pigeon Blackmail kit to a library: a pigeon creature, sunglasses / trench coat / mini DSLR wardrobe for it,
props (fries bucket, golden fry), World Items (tiny laptop, energy cans, credit graph, trash can, lamppost) and the sets
park, alley-noir, bedroom-night, air-vent. Add only: an id that already exists is left alone.
Usage: python scripts/seed_pigeon.py <library dir>   (try it on a copy of the library first)"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomCreature, CustomProp, CustomSet, WardrobeItem, WorldObject  # noqa: E402

INK = "#1c1a1a"


def sh(shape, pts, fill=None, width=8, r=None, ry=None, rot=0, **kw):
    d = {"shape": shape, "pts": pts, "fill": fill, "width": width, "r": r}  # props take no ry / rot
    if ry is not None:
        d["ry"] = ry
    if rot:
        d["rot"] = rot
    return d | kw


def lay(shape, anchor, pts, fill=None, width=8, r=None, ry=None, rot=0, behind=False):
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "r": r, "ry": ry, "rot": rot,
            "behind": behind}


def piece(shape, at, size, color, backdrop=False, outline=True, texture=None, label=None):
    d = {"shape": shape, "at": at, "size": size, "color": color, "backdrop": backdrop, "outline": outline}
    if texture:
        d["texture"] = texture
    if label:
        d["label"] = label
    return d


# --- creature: a pigeon on the bird rig (about 300 tall; the stickman is ~1000) ---
PIGEON = dict(
    id="pigeon", name="Pigeon", rig="bird", accent="#7f8aa6",
    use_for="a city pigeon: struts, bobs its head, glares, schemes; takes sunglasses, a trench coat and a mini camera",
    joints={"hip": [0, -130], "neck": [75, -235], "wing": [0, -225], "tail": [-120, -205]},
    face={"eye": [44, -62], "mouth": [70, -46]},
    parts={
        "body": [sh("ellipse", [[0, -210]], "$main", 9, r=120, ry=85, rot=-8),
                 sh("ellipse", [[55, -200]], "$accent", 0, r=58, ry=52),
                 sh("line", [[30, -250], [70, -232]], "#6fa88a", 10)],
        "tail": [sh("poly", [[0, 0], [-70, -10], [-80, 28], [-4, 30]], "$main", 8)],
        "head": [sh("line", [[0, 0], [14, -34]], "$main", 22),
                 sh("ellipse", [[32, -58]], "$main", 8, r=38, ry=32),
                 sh("poly", [[66, -64], [100, -54], [66, -44]], "#e0a040", 6),
                 sh("circle", [[60, -66]], "#f3ede0", 3, r=6)],
        "wing": [sh("poly", [[0, 0], [-85, 15], [-100, 72], [-18, 55]], "$accent", 7)],
        "leg": [sh("line", [[0, 0], [4, 65], [0, 125]], "#d9708a", 8),
                sh("line", [[0, 125], [30, 128]], "#d9708a", 6), sh("line", [[0, 125], [-18, 128]], "#d9708a", 6)],
    },
)

# --- wardrobe for the pigeon (head layers are in head space: the head is 38 px here = 150 there, so ~4x) ---
WARDROBE = [
    dict(id="shades-black", name="Black sunglasses", slot="face", colorable=False, default_color="#111111", layers=[
        lay("circle", "eyes", [[0, 0]], "#0e0e10", 9, r=64),
        lay("line", "eyes", [[-50, -12], [-170, -26]], None, 9),
        lay("line", "eyes", [[44, 4], [120, 14]], None, 8),
        lay("line", "eyes", [[-34, -30], [4, -44]], "#ffffff", 5)]),
    dict(id="trench-coat", name="Tiny trench coat", slot="back", colorable=False, default_color="#2a2622", layers=[
        lay("rect", "chest", [[-240, -150], [240, 150]], "#2f2a25", 10),
        lay("rect", "chest", [[-240, 34], [240, 62]], "#1a1714", 8),
        lay("poly", "chest", [[-40, -150], [0, -60], [50, -150]], "#e4dccb", 7),
        lay("poly", "neck", [[-120, -20], [-20, 60], [120, -20], [60, -60]], "#3a342d", 9),
        lay("line", "chest", [[0, -60], [0, 150]], None, 7),
        lay("circle", "chest", [[0, -10]], "#b99a4a", 4, r=12), lay("circle", "chest", [[0, 50]], "#b99a4a", 4, r=12)]),
    dict(id="mini-dslr", name="Miniature DSLR", slot="accessory", colorable=False, default_color="#333333", layers=[
        lay("rect", "face", [[-30, -150], [230, 60]], "#2b2d33", 9),
        lay("rect", "face", [[-30, -150], [230, -112]], "#c4c8d0", 7),
        lay("rect", "face", [[70, -190], [130, -150]], "#c4c8d0", 7),
        lay("circle", "face", [[250, -45]], "#5d6470", 9, r=84),
        lay("circle", "face", [[250, -45]], "#4da6ff", 6, r=48),
        lay("circle", "face", [[236, -62]], "#ffffff", 0, r=14),
        lay("circle", "face", [[8, -120]], "#ff5a4a", 4, r=12)]),
]

# --- props (held by a stickman) ---
PROPS = [
    dict(id="fries-bucket", name="Bucket of fries", use_for="a giant steaming bucket of french fries, held in both hands or set down",
         angle=0, grip=[0, 20], shapes=[
             sh("line", [[-34, -78], [-30, -118]], "#f2c230", 9), sh("line", [[-12, -80], [-10, -128]], "#f2c230", 9),
             sh("line", [[10, -78], [14, -122]], "#f2c230", 9), sh("line", [[32, -78], [28, -112]], "#f2c230", 9),
             sh("poly", [[-58, -80], [58, -80], [46, 60], [-46, 60]], "#d6322c", 8),
             sh("rect", [[-52, -30], [52, 8]], "#ffd83a", 0),
             sh("line", [[-14, -150], [-4, -166], [-14, -182]], "#dfe6ee", 4), sh("line", [[16, -146], [26, -164], [16, -178]], "#dfe6ee", 4)]),
    dict(id="golden-fry", name="Golden french fry", use_for="one single golden french fry (eaten, dropped, stolen)",
         angle=0, grip=[0, 0], shapes=[sh("poly", [[-7, -34], [7, -34], [9, 30], [-9, 30]], "#f4c430", 5),
                                       sh("line", [[-3, -28], [-3, 22]], "#fff1a8", 3)]),
]

# --- World Items: 2D ink cards, y down, base at 0,0 ---
ITEMS = [
    dict(id="tiny-laptop", name="Tiny laptop", category="equipment", capabilities=[], carry_mode="none", look="card", size=0.45,
         use_for="a small glowing laptop (hacker's rig), screen with green code lines",
         shapes=[sh("poly", [[-300, 0], [300, 0], [260, -40], [-260, -40]], "#8d939e", 8),
                 sh("rect", [[-250, -400], [250, -40]], "#2a2e36", 10),
                 sh("rect", [[-222, -372], [222, -68]], "#0b1a14", 0),
                 *[sh("line", [[-190, -340 + 44 * i], [-190 + 110 + 70 * ((i * 3) % 4), -340 + 44 * i]], "#33ff9c", 8) for i in range(6)],
                 sh("circle", [[170, -120]], "#ff4d4d", 4, r=16)]),
    dict(id="energy-cans", name="Energy drink cans", category="debris", capabilities=[], carry_mode="none", look="card", size=0.45,
         use_for="a heap of empty energy drink cans",
         shapes=[*[sh("rect", [[x - 38, -150 - dy], [x + 38, 0 - dy]], c, 8) for x, dy, c in
                   ((-110, 0, "#2fd1ff"), (0, 0, "#ff4fa0"), (110, 0, "#9bff3a"), (-55, 150, "#ffb02f"), (55, 150, "#2fd1ff"))],
                 sh("line", [[-95, -96], [-125, -96]], "#ffffff", 4),
                 sh("rect", [[150, -60], [240, 0]], "#9bff3a", 6, rot=0)]),
    dict(id="credit-graph", name="Crashing credit-score graph", category="equipment", capabilities=[], carry_mode="none", look="card", size=1.3,
         use_for="a line chart plunging to zero, red on a dark panel (credit score tanking)",
         shapes=[sh("rect", [[-400, -560], [400, 0]], "#13161c", 12),
                 *[sh("line", [[-360, -80 - 100 * i], [360, -80 - 100 * i]], "#2c313a", 3) for i in range(5)],
                 sh("line", [[-360, -500], [-240, -470], [-120, -430], [0, -300], [100, -240], [200, -120], [360, -50]], "#ff3b3b", 14),
                 sh("circle", [[360, -50]], "#ff3b3b", 4, r=18),
                 sh("poly", [[-360, -500], [-240, -470], [-120, -430], [0, -300], [100, -240], [200, -120], [360, -50], [360, -20], [-360, -20]], "#4a1a1d", 0)]),
    dict(id="trash-can", name="Trash can", category="container", capabilities=[], carry_mode="none", look="card", size=1.0,
         use_for="a steel street trash can with a dented lid, a pigeon's lookout",
         shapes=[sh("poly", [[-150, -520], [150, -520], [125, 0], [-125, 0]], "#7b838f", 9),
                 *[sh("line", [[x, -470], [x * 0.85, -40]], "#5d646e", 6) for x in (-90, -30, 30, 90)],
                 sh("ellipse", [[0, -525]], "#9aa2ad", 9, r=170, ry=36), sh("line", [[-40, -570], [40, -570]], "#4a5059", 14)]),
    dict(id="lamppost", name="Lamppost", category="furniture", capabilities=[], carry_mode="none", look="card", size=3.2,
         use_for="a cast-iron street lamppost (hide behind it, stand under its glow)",
         shapes=[sh("rect", [[-30, -70], [30, 0]], "#2b2d33", 9), sh("line", [[0, -70], [0, -860]], "#2b2d33", 20),
                 sh("poly", [[-105, -880], [105, -880], [70, -990], [-70, -990]], "#2b2d33", 9),
                 sh("poly", [[-80, -890], [80, -890], [56, -975], [-56, -975]], "#ffe9a8", 0)]),
]


def room(floor, back, walls, **kw):
    return dict(kind="indoor", floor=floor, back=back, pieces=walls, **kw)


SETS = [
    dict(id="park", name="City park", use_for="a sunny city park: path, bench, trees, a trash can. Lunch breaks, a pigeon's territory.",
         kind="outdoor", floor="#6fae5a", back="#bfe3f2", pieces=[
             piece("box", [0, 0.02, 0.2], [30, 0.04, 2.6], "#cdbf9a", texture="stone"),
             piece("box", [-3.4, 0.5, -1.7], [2.2, 0.12, 0.55], "#8a5a34", texture="planks"),
             piece("box", [-3.4, 0.95, -1.95], [2.2, 0.8, 0.1], "#8a5a34", texture="planks"),
             piece("box", [-4.3, 0.25, -1.7], [0.1, 0.5, 0.5], "#2b2d33"), piece("box", [-2.5, 0.25, -1.7], [0.1, 0.5, 0.5], "#2b2d33"),
             *[p for x, z in ((-6, -4.5), (5, -5), (9, -4), (-10, -5.5)) for p in (
                 piece("cyl", [x, 1.3, z], [0.28, 0.34, 2.6], "#6b4a2b"), piece("ball", [x, 3.4, z], [1.9], "#3f8f3f"))],
             piece("box", [0, 0.4, -6.5], [40, 0.8, 0.3], "#5f9a4e", backdrop=True),
             piece("mound", [-12, 0, -10], [8, 0.4], "#7fbf6a", backdrop=True), piece("mound", [14, 0, -11], [9, 0.35], "#76b862", backdrop=True)],
         lights=[{"at": [0, 5, 2], "color": "#fff3d6", "radius": 12, "strength": 0.2}]),
    dict(id="alley-noir", name="Rainy noir alley", use_for="a dark brick alley at night in the rain: dumpsters, pipes, one lamp. Confrontations, deals, stakeouts.",
         kind="outdoor", floor="#25272d", back="#101217", default_weather={"kind": "rain", "intensity": "heavy"}, pieces=[
             piece("box", [0, 3, -3.2], [30, 6, 0.4], "#4a3a3a", backdrop=True, texture="bricks"),
             piece("box", [-4.6, 3, -1.5], [0.5, 6, 6], "#3d3335", backdrop=True, texture="bricks"),
             piece("box", [4.6, 3, -1.5], [0.5, 6, 6], "#3d3335", backdrop=True, texture="bricks"),
             piece("box", [-3.3, 0.55, -1.7], [1.7, 1.1, 0.9], "#2f5a3f"), piece("box", [-3.3, 1.14, -1.7], [1.8, 0.1, 1.0], "#244733"),
             piece("cyl", [3.7, 2.2, -2.7], [0.1, 0.1, 4.4], "#5a5f68"), piece("cyl", [3.2, 2.9, -2.8], [0.08, 0.08, 3.2], "#5a5f68"),
             piece("box", [2.7, 0.2, -1.4], [0.9, 0.4, 0.7], "#5b4a35", texture="planks"),
             piece("box", [0, 0.01, -0.6], [3.2, 0.02, 1.2], "#1d2a3c", outline=False)],
         lights=[{"at": [2.4, 3.2, -1.2], "color": "#ffd58a", "radius": 5, "strength": 0.5},
                 {"at": [-3, 1.5, -1], "color": "#4a6a9a", "radius": 4, "strength": 0.15}],
         shafts=[{"at": [2.4, 6.0, -1.6], "color": "#ffd58a", "width": 1.6, "angle": 8, "strength": 0.25}]),
    dict(id="bedroom-night", name="Bedroom at night", use_for="a dark bedroom: bed, bedside lamp, moonlit window. Sleeping, nightmares, being hacked in your sleep.",
         kind="indoor", floor="#6b4f33", back="#46506b", pieces=[
             piece("box", [0, 0.01, -0.3], [30, 0.02, 6], "#6b4f33", texture="planks", outline=False),
             piece("box", [0, 0.3, -1.7], [3.2, 0.6, 1.5], "#6a7aa8"), piece("box", [-1.45, 0.5, -1.7], [0.3, 1.0, 1.5], "#4a3a2b", texture="wood"),
             piece("box", [0.3, 0.65, -1.7], [2.4, 0.12, 1.3], "#e4e8f2"), piece("box", [1.0, 0.72, -1.7], [1.0, 0.1, 1.2], "#8a96c0"),
             piece("box", [-3.1, 0.35, -2.0], [0.8, 0.7, 0.7], "#4a3a2b", texture="wood"), piece("cyl", [-3.1, 0.95, -2.0], [0.15, 0.2, 0.5], "#ffd58a"),
             piece("box", [3.0, 2.4, -2.55], [1.8, 1.6, 0.1], "#1a2038"), piece("ball", [3.4, 2.8, -2.48], [0.28], "#f2f0d8", outline=False)],
         lights=[{"at": [-3.1, 1.3, -1.8], "color": "#ffbf70", "radius": 3.0, "strength": 0.35},
                 {"at": [3.0, 2.4, -2.0], "color": "#8aa6e0", "radius": 5, "strength": 0.3}]),
    dict(id="air-vent", name="Inside an air vent", use_for="a cramped dark metal air duct lit by a laptop glow: hackers, spies, crawl spaces.",
         kind="indoor", floor="#4e545d", back="#242830", pieces=[
             piece("box", [0, 0.01, -0.4], [30, 0.02, 5], "#4e545d", outline=False),
             piece("box", [0, 3.6, -1.4], [30, 0.3, 4.6], "#3a3f48", backdrop=True),
             *[piece("box", [0, 0.5 + 0.5 * i, -2.5], [30, 0.12, 0.1], "#6b727d") for i in range(6)],
             *[piece("box", [x, 1.8, -2.45], [0.12, 3.4, 0.12], "#5a606b") for x in (-6, -3, 0, 3, 6)],
             piece("box", [-3.6, 0.2, -1.5], [0.5, 0.4, 0.5], "#2fd1ff"), piece("box", [3.8, 0.2, -1.6], [0.5, 0.4, 0.5], "#ff4fa0")],
         lights=[{"at": [0, 0.9, -0.6], "color": "#38ffb0", "radius": 4.0, "strength": 0.55}],
         shafts=[{"at": [-4, 3.5, -2.0], "color": "#9fd0ff", "width": 0.8, "angle": 12, "strength": 0.18}]),
]


def seed(library) -> list[str]:
    added = []
    for kind, have, model, save, rows in (
            ("creature", {c.id for c in io.load_creatures(library).creatures}, CustomCreature, io.save_creature, [PIGEON]),
            ("wardrobe", {w.id for w in io.load_wardrobe(library).wardrobe}, WardrobeItem, io.save_wardrobe_item, WARDROBE),
            ("prop", set(io.prop_kinds(library)), CustomProp, io.save_prop, PROPS),
            ("object", set(io.world_object_kinds(library)), WorldObject, io.save_object, ITEMS),
            ("set", {s.id for s in io.load_sets(library).sets}, CustomSet, io.save_set, SETS)):
        for d in rows:
            if d["id"] not in have:
                save(library, model(**{k: v for k, v in d.items() if not (kind == "object" and k == "use_for")}))  # a World Item has no use_for
                added.append(f"{kind} {d['id']}")
    return added


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))) or "nothing to add")
