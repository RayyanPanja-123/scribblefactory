"""Distance mix for worlds: in a shot of a place that belongs to a world, every place's ambience is heard by how far the
camera is from it (the forge close and loud on the ground, a far-off clang from the top of a bird's-eye climb), plus the
world's own high ambience (wind) that grows with altitude. Pure functions of story.json shots and the world row; sfx.py
renders the envelopes into the mix.

The camera model is deliberately rough (ponytail: straight-line walks, a fixed top height): a camera on the ground stands
CAM_BACK in front of the filmed place; a bird's-eye climb (`@cam ... ascend / descend on world`, the `@go ... map` hop) rises
to TOP_K x the map's half-size over the map centre; a walking `@go` slides from place to place."""

import math

FPS = 30
CAM_BACK = 8.0      # a ground camera stands this far in front of the filmed place's centre (map z)
HEAR = 60.0         # a place is heard at half level this far away (map units); gain = 1 / (1 + (d / HEAR)^2)
TOP_K = 2.5         # the top of a bird's-eye climb: this x the larger half-size of the map
SETTLE_S = 0.4      # envelopes are smoothed over this long, so a cut between places crossfades instead of jumping
STEP_S = 0.05       # envelope sampling


def smooth(x: float) -> float:
    c = min(1.0, max(0.0, x))
    return c * c * (3 - 2 * c)


def place_at(world, set_id: str):
    return next((p.at for p in world.places if p.set == set_id), None)


def map_box(world) -> tuple[float, float, float]:
    """(centre x, centre z, half-size) of the world's places"""
    xs, zs = [p.at[0] for p in world.places], [p.at[1] for p in world.places]
    return (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2, max(max(xs) - min(xs), max(zs) - min(zs), 40.0) / 2


def pose(shot: dict, world, u: float) -> tuple[float, float, float, float]:
    """the camera at shot fraction u: (x, z, height, altitude share 0..1) in map coordinates"""
    here = place_at(world, shot["set"])
    cx, cz, half = map_box(world)
    top = TOP_K * half
    cam, tr, hop = shot.get("camera", {}), shot.get("travel") or {}, shot.get("hop")
    ground = (here[0], here[1] + CAM_BACK)
    if hop:  # the sky hop: climb over the first fifth, hold, settle into the destination over the last tenth
        g = hop["p0"] + (hop["p1"] - hop["p0"]) * u
        a = min(smooth(g / 0.2), smooth((1 - g) / 0.1))
        end = place_at(world, hop["to"]) or here
        base = ground if g <= 0.5 else (end[0], end[1] + CAM_BACK)
        mid = ((here[0] + end[0]) / 2, (here[1] + end[1]) / 2)
        return base[0] + (mid[0] - base[0]) * a, base[1] + (mid[1] - base[1]) * a, a * top, a
    if tr.get("go"):  # a walk: the camera slides from this place toward the next
        go = tr["go"]
        end = place_at(world, go["to"]) or here
        p = go["p0"] + (go["p1"] - go["p0"]) * u
        return ground[0] + (end[0] - here[0]) * p, ground[1] + (end[1] - here[1]) * p, 0.0, 0.0
    if cam.get("on") == "world" and cam.get("move") in ("ascend", "descend"):
        v = smooth(u)
        a = v if cam["move"] == "ascend" else 1 - v
        return ground[0] + (cx - ground[0]) * a, ground[1] + (cz - ground[1]) * a, a * top, a
    return ground[0], ground[1], 0.0, 0.0


def gain_at(cam: tuple[float, float, float], place: tuple[float, float]) -> float:
    """how loud a place's ambience is for a camera at (x, z, height): 1 / (1 + (distance / HEAR)^2)"""
    d = math.sqrt((cam[0] - place[0]) ** 2 + (cam[1] - place[1]) ** 2 + (cam[2] + 2.0) ** 2)
    return 1.0 / (1.0 + (d / HEAR) ** 2)


def mixed_worlds(worlds, shot_sets: set[str], ambience: dict) -> list:
    """the worlds this part's shots film in that the distance mix applies to: more than one place and any ambience at all
    (a place's, or the world's high one). A world of one place with none keeps the plain per-set beds"""
    out = []
    for w in worlds:
        if len(w.places) > 1 and any(p.set in shot_sets for p in w.places) \
                and (w.high_ambience or any(p.set in ambience for p in w.places)):
            out.append(w)
    return out


def envelopes(story: dict, world, kinds: dict) -> dict:
    """{key: [gain per STEP_S over the whole video]} for every key of `kinds`: a place's set id (its gain by distance) or
    "high" (the altitude share). Zero outside this world's shots; smoothed over SETTLE_S"""
    total = story.get("duration_frames", 0) / FPS
    n = int(math.ceil(total / STEP_S)) + 1
    env = {k: [0.0] * n for k in kinds}
    sets = {p.set for p in world.places}
    for shot in story.get("shots", []):
        if shot["set"] not in sets:
            continue
        t0, t1 = shot["start_frame"] / FPS, shot["end_frame"] / FPS
        for i in range(int(t0 / STEP_S), min(n, int(math.ceil(t1 / STEP_S)))):
            t = i * STEP_S
            if not t0 <= t < t1:
                continue
            x, z, h, a = pose(shot, world, (t - t0) / max(t1 - t0, 1e-6))
            for k, at in kinds.items():
                env[k][i] = a if k == "high" else gain_at((x, z, h), at)
    w = max(1, int(round(SETTLE_S / STEP_S)))
    out = {}
    for k, e in env.items():  # moving average
        c = [0.0]
        for v in e:
            c.append(c[-1] + v)
        out[k] = [(c[min(len(e), i + w // 2 + 1)] - c[max(0, i - w // 2)]) / (min(len(e), i + w // 2 + 1) - max(0, i - w // 2)) for i in range(len(e))]
    return out
