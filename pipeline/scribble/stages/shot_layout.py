"""Where people stand: even spread, free spots, rows, depth lanes, move fitting and beat cuts."""

import math
from ..validate import (MAX_SHOT_FRAMES, SPEEDS)
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from .shot_base import (BEAT_SNAP, BOUNDS, DEPTH_LANES, DEPTH_MIN_CAST, HUMAN_HALF, MAX_ON_STAGE, MIN_PIECE, MIN_SPEED, MOVE_SPEED, STAGE_X)


def spread(cast) -> dict[str, float]:
    """even spots across -STAGE_X..STAGE_X, widened for big casts so neighbours stay MIN_GAP apart"""
    n = len(cast)
    gap = max(2 * STAGE_X / (n - 1), MIN_GAP) if n > 1 else 0
    return {cid: round((i - (n - 1) / 2) * gap, 3) for i, cid in enumerate(cast)}


def depth_lanes(cast) -> dict[str, float]:
    """z per cast member for a scene's front row: DEPTH_LANES cycled in @cast order; all 0 below DEPTH_MIN_CAST"""
    return {c: (DEPTH_LANES[i % len(DEPTH_LANES)] if len(cast) >= DEPTH_MIN_CAST else 0.0) for i, c in enumerate(cast)}


def split_rows(cast: tuple, featured: set) -> tuple[tuple, tuple]:
    """(front, back) for one scene, each in @cast order. Up to MAX_ON_STAGE everyone stands in front. Beyond that the
    featured stand in front and the rest behind; a full back row sends its first listed forward."""
    if len(cast) <= MAX_ON_STAGE:
        return tuple(cast), ()
    front = {c for c in cast if c in featured} or {cast[0]}
    if len(front) > MAX_ON_STAGE:
        raise StageError(f"@cast {', '.join(cast)}: {len(front)} of them are named or directed in one scene, at most "
                         f"{MAX_ON_STAGE} fit in front; split the scene")
    back = [c for c in cast if c not in front]
    while len(back) > MAX_ON_STAGE:
        front.add(back.pop(0))
    return tuple(c for c in cast if c in front), tuple(back)


def back_spots(back: tuple, front_xs: list[float]) -> dict[str, float]:
    """x for each back-row actor: in the widest gaps of the front row (heads show between front heads), MIN_GAP
    apart, inside the bounds; nearer the centre on ties. Greedy, so it can paint itself into a corner: then the even
    spread (always fits MAX_ON_STAGE)."""
    grid = [round(k / 10, 1) for k in range(int(BOUNDS[0] * 10), int(BOUNDS[1] * 10) + 1)]
    out: dict[str, float] = {}
    for cid in back:
        free = [x for x in grid if all(abs(x - t) >= MIN_GAP - 1e-9 for t in out.values())]
        if not free:
            return spread(back)
        out[cid] = max(free, key=lambda x: (min((abs(x - f) for f in front_xs), default=0.0), -abs(x)))
    return out


def _free(x: float, others, h: float = HUMAN_HALF) -> bool:
    """x inside the bounds and clear of others: each an x (a stickman) or (x, half width); two bodies stay MIN_GAP
    apart, wider ones (a horse) their half widths apart, so a stage of stickmen spaces exactly as before"""
    return BOUNDS[0] <= x <= BOUNDS[1] and all(
        abs(x - o[0]) >= (o[1] + o[2] if len(o) == 3 else max(MIN_GAP, h + o[1])) - 1e-9
        for o in (o if isinstance(o, tuple) else (o, HUMAN_HALF) for o in others))  # (x, half, body): a stage item


def place(want: float, others, h: float = HUMAN_HALF) -> float:
    """nearest x to want (0.1 steps, right first on ties) clear of others (_free), inside the bounds"""
    for k in range(int((BOUNDS[1] - BOUNDS[0]) * 10) + 1):
        for x in (round(want + k / 10, 3), round(want - k / 10, 3)):
            if _free(x, others, h):
                return x
    raise StageError(f"no room on stage for {len(others) + 1} actors {MIN_GAP} units apart")


def fit_move(x: float, d: int, action: str, seconds: float, others=(), speeds=None,
             h: float = HUMAN_HALF) -> tuple[str, int, float] | None:
    """(action, direction, distance) for a walk/run from x that ends inside the stage bounds and at least MIN_GAP
    from every other actor's x, or None (go idle).

    Full distance in direction d; else flipped; else the free distance nearest the full one (roomier side first,
    0.01 steps; may pass another actor), never slower than the validator's minimum speed (plus a mm of rounding
    margin) and never past the stage edge. A run that can't fit is tried as a walk.
    speeds: (full, min, max) units/s for a moving custom action (else the built-in walk / run / stagger ones).
    """
    full, lo_speed, hi = speeds or (MOVE_SPEED[action], MIN_SPEED[action], SPEEDS[action][1])
    dist = full * seconds
    for dd in (d, -d):
        if _free(round(x + dd * dist, 3), others, h):
            return action, dd, dist
    lo = lo_speed * seconds + 0.001
    hi_speed = hi * seconds
    room = {dd: math.floor(((BOUNDS[1] - x) if dd > 0 else (x - BOUNDS[0])) * 1000) / 1000 for dd in (1, -1)}
    cands = []
    for dd in (1, -1):
        top = min(room[dd], math.floor(hi_speed * 1000) / 1000)
        cands += [(dd, r) for r in [top] + [round(top - k / 100, 3) for k in range(1, int((top - lo) * 100) + 1)]
                  if r >= lo]
    # nearest the full distance; ties: roomier side, then right, then the longer move
    for dd, r in sorted(cands, key=lambda c: (abs(c[1] - dist), -room[c[0]], -c[0], -c[1])):
        if _free(round(x + dd * r, 3), others, h):
            return action, dd, r
    return fit_move(x, d, "walk", seconds, others, h=h) if action == "run" else None


def beat_cuts(a: int, b: int, beats: list[int]) -> list[int]:
    """frames a..b as cut points, every piece <= MAX_SHOT_FRAMES: equal pieces, each cut moved onto the nearest word
    start (a beat) within BEAT_SNAP frames when every piece still fits and none gets shorter than MIN_PIECE"""
    parts = math.ceil((b - a) / MAX_SHOT_FRAMES)
    cuts = [a + (b - a) * k // parts for k in range(parts + 1)]
    for k in range(1, parts):
        near = min((f for f in beats if cuts[k - 1] + MIN_PIECE <= f <= cuts[k + 1] - MIN_PIECE), key=lambda f: abs(f - cuts[k]), default=None)
        if near is not None and abs(near - cuts[k]) <= BEAT_SNAP and near - cuts[k - 1] <= MAX_SHOT_FRAMES and cuts[k + 1] - near <= MAX_SHOT_FRAMES:
            cuts[k] = near
    return cuts
