"""Generate pipeline/scribble/seed/sets-olympus.json: the four sets of the Olympus series (the Great Reset, 2026-11-29):
dannys-shop, olympus-stairs, olympus-castle, underworld.
Run: python scripts/gen_sets.py   then   python scripts/seed_sets.py <library dir> pipeline/scribble/seed/sets-olympus.json
Pieces are primitives (box / cyl / ball / mound) in world units: actors stand on y = 0, z = 0, x in -2..2; an indoor back
wall is at z -2.6. Anything with |x| < 2.2 must sit behind z -1 (floor decals under 0.05 high are exempt); nothing forward
of z 0.6. A 9:16 frame shows about |x| < 2.6, so the clutter that matters lives there. Max 60 pieces / set."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SETS: list[dict] = []
r3 = lambda v: round(float(v), 3)  # noqa: E731


class S:
    def __init__(s, id, name, kind, floor, back, use, weather=None, cutaway=None, trail=None):
        s.d = dict(id=id, name=name, use_for=use, kind=kind, floor=floor, back=back, pieces=[], lights=[], shafts=[],
                   objects=[], default_weather=weather, water=None, cutaway=cutaway, trail=trail)
        s.indoor = kind == "indoor"
        SETS.append(s.d)

    # ---- primitives. y is the CENTRE height. bd: scenery that is never hidden behind an actor (walls, far hills)
    def p(s, shape, at, size, c, bd=False, out=True, tex=None, label=None):
        d = dict(shape=shape, at=[r3(v) for v in at], size=[r3(v) for v in size], color=c, backdrop=bd, outline=out)
        if tex:
            d["texture"] = tex
        if label:
            d["label"] = label
        s.d["pieces"].append(d)
        return d

    def box(s, x, y, z, w, h, d, c, **k): return s.p("box", (x, y, z), (w, h, d), c, **k)
    def cyl(s, x, y, z, rt, rb, h, c, **k): return s.p("cyl", (x, y, z), (rt, rb, h), c, **k)
    def ball(s, x, y, z, rad, c, **k): return s.p("ball", (x, y, z), (rad,), c, **k)
    def mound(s, x, z, rad, hf, c, y=0, **k): return s.p("mound", (x, y, z), (rad, hf), c, **k)

    # ---- wall dressing (indoor back wall front face z -2.6)
    def wall(s, x, y, w, h, c, z=-2.56, **k):
        k.setdefault("bd", True); k.setdefault("out", False)
        return s.box(x, y, z, w, h, 0.06, c, **k)

    def panel(s, x, y, w, h, c, z=-2.54, **k):  # an inked wall item: a poster, a board, a picture
        k.setdefault("bd", True); k.setdefault("out", True)
        return s.box(x, y, z, w, h, 0.05, c, **k)

    def sign(s, x, y, w, h, text, plate="#2b3f55", ink="#f4efe4", size=None, z=-2.53):
        return s.box(x, y, z, w, h, 0.06, plate, bd=True,
                     label=dict(text=text, color=ink, size=size or round(h * 0.62, 3), plate=None))

    def window(s, x, y, w, h, glass="#9cc3e6", frame="#3a3f47", bars=True):
        s.box(x, y, -2.56, w + 0.14, h + 0.14, 0.06, frame, bd=True)
        s.box(x, y, -2.52, w, h, 0.04, glass, bd=True, out=False)
        if bars:
            s.box(x, y, -2.49, 0.05, h, 0.03, frame, bd=True)

    def door(s, x, w, h, c, trim, label=None, z=-2.55):
        s.box(x, h / 2, z, w + 0.16, h + 0.08, 0.07, trim, bd=True)
        d = s.box(x, h / 2 - 0.02, z + 0.03, w, h - 0.04, 0.06, c, bd=True)
        if label:
            d["label"] = dict(text=label, color="#f4efe4", size=0.2, plate=None)

    def floor_decal(s, c, tex, x=0, z=-0.6, w=14, d=3.6):  # the floor's material: a flat piece the cast may stand on
        return s.box(x, 0.02, z, w, 0.04, d, c, bd=False, out=False, tex=tex)

    def rug(s, x, z, w, d, c, edge=None):
        s.box(x, 0.03, z, w, 0.04, d, c, out=False)
        if edge:
            s.box(x, 0.035, z, w - 0.3, 0.04, d - 0.3, edge, out=False)

    def light(s, x, z, c, rad=2.0, st=0.3): s.d["lights"].append(dict(at=[x, 0, z], color=c, radius=rad, strength=st))
    def shaft(s, x, y, z, c="#fff0c2", w=0.8, ang=25, st=0.3): s.d["shafts"].append(dict(at=[x, y, z], color=c, width=w, angle=ang, strength=st))


# ---- reusable furniture (each returns nothing; counts noted)
def table(s, x, z, w=1.5, d=0.8, h=0.78, top="#9a6a3a", leg="#5b3b20"):  # 3 pieces
    s.box(x, h, z, w, 0.08, d, top)
    for dx in (-w / 2 + 0.1, w / 2 - 0.1):
        s.box(x + dx, h / 2, z, 0.1, h, d - 0.1, leg)


def chair(s, x, z, c="#7a5230", back=1):  # 2 pieces; back=1 faces +z (back at -z side), -1 back at +z
    s.box(x, 0.46, z, 0.5, 0.08, 0.5, c)
    s.box(x, 0.8, z - 0.23 * back, 0.5, 0.7, 0.07, c)


def stool(s, x, z, c="#7a5230", h=0.5):  # 1
    s.cyl(x, h / 2, z, 0.24, 0.2, h, c)


def plant(s, x, z, pot="#b0663a", leaf="#4c9a4a", h=1.0):  # 2
    s.cyl(x, 0.22, z, 0.24, 0.18, 0.44, pot)
    s.ball(x, 0.44 + h / 2, z, h / 2, leaf)


def lamp_post(s, x, z, pole="#2f3a3a", glow="#ffe9a8", h=3.0, bd=False):  # 2
    s.cyl(x, h / 2, z, 0.06, 0.09, h, pole, bd=bd)
    s.ball(x, h + 0.1, z, 0.22, glow, bd=bd)


def shelf(s, x, w, h, rows, colors, frame="#5b3b20", z=-2.34, y0=0.0):  # 1 + rows*3 pieces: books in each row
    s.box(x, y0 + h / 2, z, w, h, 0.4, frame)
    rh = (h - 0.2) / rows
    for i in range(rows):
        yy = y0 + 0.14 + rh * (i + 0.5)
        for j, c in enumerate(colors[(i * 3) % len(colors):][:3] or colors[:3]):
            bw = (w - 0.2) / 3
            s.box(x - w / 2 + 0.1 + bw * (j + 0.5), yy, z + 0.2, bw - 0.05, rh * 0.78, 0.05, c)


def crates(s, x, z, c="#b98a52", n=2):  # n pieces
    for i in range(n):
        s.box(x + (0.25 if i % 2 else 0), 0.3 + 0.6 * (i // 2), z - 0.05 * i, 0.6, 0.6, 0.6, c, tex="planks")


def banner(s, x, y, w, h, c, trim="#d9b84a", label=None):  # 2
    s.box(x, y, -2.5, w, h, 0.04, c, bd=True)
    b = s.box(x, y + h / 2 + 0.04, -2.48, w + 0.1, 0.08, 0.05, trim, bd=True)
    if label:
        s.d["pieces"][-2]["label"] = dict(text=label, color=trim, size=min(0.3, w * 0.28), plate=None)
    return b


def steps(s, x0, x1, top_y, z, depth, n, cols):  # n pieces: a flight of n solid steps rising toward +x (x1 > x0)
    w = (x1 - x0) / n
    for i in range(n):
        h = top_y * (i + 1) / n
        s.box(x0 + w * (i + 0.5), h / 2, z, w, h, depth, cols[i % len(cols)])


def clearance(d):  # world.js Builder.place: |x| < 2.2 needs max z <= -1.0, nothing forward of z 0.6 (decals under 0.05 high are exempt)
    for p in d["pieces"]:
        (x, y, z), sz = p["at"], p["size"]
        if p["shape"] == "box":
            hx, hy, hz = sz[0] / 2, sz[1] / 2, sz[2] / 2
            if sz[1] <= 0.05:
                continue
        elif p["shape"] == "cyl":
            hx = hz = max(sz[0], sz[1]); hy = sz[2] / 2
        elif p["shape"] == "ball":
            hx = hy = hz = sz[0]
        else:  # mound: a dome of radius sz[0], height sz[0] * sz[1], standing on y
            hx = hz = sz[0]; hy = sz[0] * sz[1] / 2
        on_stage = x + hx > -2.2 and x - hx < 2.2
        if y + hy > 0.01 and ((on_stage and z + hz > -1.0) or z + hz > 0.6):
            raise SystemExit(f'{d["id"]}: {p["shape"]} at {p["at"]} breaks stage clearance (max z {z + hz:.2f})')


def finish():
    for d in SETS:
        if len(d["pieces"]) > 60:
            raise SystemExit(f'{d["id"]}: {len(d["pieces"])} pieces, at most 60')
        if not d["pieces"]:
            raise SystemExit("empty " + d["id"])
        assert len(d["use_for"]) <= 200, d["id"]
        clearance(d)
        if not d["trail"]:
            d.pop("trail")
        for k in ("water", "cutaway", "default_weather"):
            if d.get(k) is None:
                d.pop(k, None)
        for k in ("lights", "shafts", "objects"):
            if not d[k]:
                d.pop(k)
    out = ROOT / "pipeline/scribble/seed/sets-olympus.json"
    out.write_text(json.dumps({"schema_version": 1, "sets": SETS}, indent=1), encoding="utf-8")
    print(len(SETS), "sets,", sum(len(d["pieces"]) for d in SETS), "pieces ->", out)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).parent))
    import gen_sets_olympus
    gen_sets_olympus.build(sys.modules["__main__"])
    finish()
