"""The harbour set (Shackleton series). Run: python scripts/gen_sets_port.py
then: .venv/Scripts/python scripts/seed_sets.py [--update] library pipeline/scribble/seed/sets-port.json
Cast stand on the stone quay (a flat decal, so they may stand anywhere on it); the sea lies beyond its edge at z -2, where a
mid-layer item (a ship, z -2.4) moors alongside."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import gen_sets as g  # noqa: E402


def build():
    s = g.S("harbour-quay", "Harbour quay", "outdoor", "#2f6f8f", "#c6dcec",
            "a calm morning harbour: stone quay with bollards, crates, barrels, a crane, warehouse and lamp posts, sea beyond "
            "the edge where a ship moors. Departures, farewells, loading.")
    s.d["water"] = True
    # --- the quay: cobbled floor the cast stand on, coping stones along its edge, the wall face dropping to the sea
    s.box(0, 0.02, 0.5, 44, 0.04, 5.0, "#9a968c", out=False, tex="stone")
    s.box(0, 0.045, -1.0, 44, 0.04, 0.5, "#b7b2a5", out=False, tex="stone")               # paler paving strip
    s.box(0, 0.1, -2.08, 44, 0.2, 0.4, "#c2bcae", tex="stone")                              # coping
    s.box(0, -0.1, -2.18, 44, 0.3, 0.2, "#6b675f", out=False, tex="stone")                  # wall face into the water
    # --- mooring bollards, ropes
    for x in (-6.2, -3.4, 3.6, 6.4):
        s.cyl(x, 0.28, -1.82, 0.16, 0.2, 0.5, "#23262d")
        s.cyl(x, 0.55, -1.82, 0.22, 0.16, 0.08, "#23262d")
    s.box(0, 0.07, -1.6, 7.2, 0.05, 0.07, "#a98b5c", out=False)                             # a rope along the edge
    # --- cargo: crates and barrels left, sacks and barrels right (all outside the 2.2 stage width or behind z -1)
    g.crates(s, -4.6, -1.5, n=4)
    s.box(-5.7, 0.35, -1.6, 0.7, 0.7, 0.7, "#8a6a3f", tex="planks", label=dict(text="FRAGILE", color="#f2e6c4", size=0.1, plate=None))
    for x, z in ((4.4, -1.5), (5.1, -1.6), (4.75, -1.2)):
        s.cyl(x, 0.4, z, 0.3, 0.3, 0.8, "#7a4f2c", tex="wood")
    s.cyl(4.75, 1.2, -1.45, 0.3, 0.3, 0.8, "#86593a", tex="wood")
    s.box(6.1, 0.2, -1.4, 0.8, 0.4, 0.5, "#cdbf9d")                                         # sacks
    # --- lamp posts and a signpost
    g.lamp_post(s, -2.9, -1.7, pole="#23262d", glow="#ffe9a8", h=2.6)
    g.lamp_post(s, 2.9, -1.7, pole="#23262d", glow="#ffe9a8", h=2.6)
    s.cyl(-7.4, 1.0, -1.5, 0.05, 0.07, 2.0, "#4a301b")
    s.box(-7.4, 1.8, -1.5, 1.5, 0.4, 0.06, "#e8dcc0", label=dict(text="DOCKS", color="#2b3f55", size=0.24, plate=None))
    # --- the dockside crane (right) and a long jetty reaching into the sea
    s.box(9.0, 3.0, -3.6, 0.5, 6.0, 0.5, "#b0452f")
    s.box(9.0, 0.2, -3.6, 1.6, 0.4, 1.2, "#3a3d45")
    s.box(6.4, 6.1, -3.6, 6.0, 0.35, 0.4, "#b0452f")
    s.box(3.7, 4.2, -3.6, 0.05, 3.7, 0.05, "#23262d", out=False)                            # hoist rope
    s.box(3.7, 2.25, -3.6, 0.7, 0.4, 0.5, "#8a6a3f", tex="planks")                          # hanging crate
    s.box(14.0, 0.14, -8.0, 3.0, 0.28, 11.0, "#a07848", tex="planks", bd=True)             # jetty
    for z in (-4.0, -7.0, -10.0, -13.0):
        s.cyl(12.6, 0.4, z, 0.14, 0.16, 0.8, "#4a301b")
        s.cyl(15.4, 0.4, z, 0.14, 0.16, 0.8, "#4a301b")
    # --- warehouse and harbour office (left), set back on the quay behind everything
    s.box(-12.5, 2.2, -4.2, 8.0, 4.4, 3.0, "#a85b3c", tex="bricks", bd=True)
    s.box(-12.5, 4.55, -4.2, 8.6, 0.3, 3.4, "#4a3b36", bd=True)
    s.box(-12.5, 1.5, -2.65, 2.4, 3.0, 0.1, "#5b3b20", tex="planks", bd=True)               # big loading door
    s.sign(-12.5, 3.55, 4.2, 0.7, "WAREHOUSE", plate="#2b3f55", ink="#f4efe4", size=0.44, z=-2.6)
    for x in (-15.2, -9.8):
        s.box(x, 2.6, -2.65, 0.9, 1.0, 0.1, "#9cc3e6", bd=True)
    s.box(-6.4, 1.6, -4.4, 3.4, 3.2, 2.6, "#d8cfb8", tex="bricks", bd=True)                 # office
    s.box(-6.4, 3.35, -4.4, 3.8, 0.3, 3.0, "#5a4a42", bd=True)
    s.sign(-6.4, 2.5, 2.2, 0.4, "HARBOUR OFFICE", plate="#2f4a3a", ink="#f4efe4", size=0.2, z=-3.05)
    # --- the far shore: hills, a lighthouse on its rock, other ships riding at anchor, gulls' posts
    s.mound(-26, -46, 14, 0.4, "#7f9db0", bd=True, out=False)
    s.mound(8, -52, 18, 0.35, "#8aa8ba", bd=True, out=False)
    s.mound(24, -40, 6, 0.5, "#6f7f86", bd=True)
    s.cyl(24, 7.5, -40, 0.7, 1.1, 6.0, "#f4efe4", bd=True)
    s.cyl(24, 11.0, -40, 0.9, 0.7, 1.2, "#c0392b", bd=True)
    s.box(-14, 0.5, -14, 6.0, 1.0, 1.4, "#3a3d45", bd=True)                                # a far ship
    s.cyl(-15, 3.4, -14, 0.08, 0.08, 5.0, "#5c3d24", bd=True)
    # --- light: warm pools under the lamps, soft morning sun
    for x in (-2.9, 2.9):
        s.light(x, -1.2, "#ffe0a0", 2.2, 0.3)
    s.light(0, -0.4, "#fff3d6", 4.0, 0.15)
    s.shaft(-4.0, 9.0, -4.0, "#fff6d6", 1.4, 20, 0.2)


build()
for d in g.SETS:
    assert len(d["pieces"]) <= 60, len(d["pieces"])
    g.clearance(d)
    for k in ("trail", "cutaway", "default_weather"):
        if not d.get(k):
            d.pop(k, None)
    for k in ("lights", "shafts", "objects"):
        if not d[k]:
            d.pop(k)
out = g.ROOT / "pipeline/scribble/seed/sets-port.json"
out.write_text(json.dumps({"schema_version": 1, "sets": g.SETS}, indent=1), encoding="utf-8")
print(len(g.SETS[0]["pieces"]), "pieces ->", out)
