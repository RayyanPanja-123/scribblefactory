"""Crowds, runners and herds: parsing @crowd directives and placing the extras in a shot."""

import math
import random
import re
from ..schemas import (BUILTIN_WARDROBE, Top, Extra)
from ..validate import (MOODS)
from .prep import (HERD_ACTIONS)
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from .shot_base import (CHASE_GAP, CROWD_BACK, CROWD_DEFAULT, CROWD_FRONT, CROWD_GAP, CROWD_MAX, CROWD_ONE_ROW, CROWD_W, HERD_FALLBACK, HERD_GAP, HERD_SPEED, HERD_Z, INDOOR_BACK, RUNNER_GAP, RUNNER_SPEED, RUNNER_Z, STADIUM_FRONT)


def parse_crowd(arg: str, line: int):
    """Return (group, spec). Legacy syntax uses the implicit default group."""
    words = arg.split()
    if words == ["off"]:
        return "default", None
    group, rest = "default", words
    if words and words[0] not in MOODS and words[0] not in {"off"}:
        group, rest = words[0], words[1:]
    if rest == ["off"]:
        if not re.fullmatch(r"[a-z0-9_-]+", group):
            raise StageError(f"story.md line {line}: bad directive @crowd {arg.strip()}")
        return group, None
    valid_tail = rest[1].isdigit() and 1 <= int(rest[1]) <= CROWD_MAX if len(rest) == 2 and rest[0] != "fight" else \
        bool(len(rest) == 2 and re.fullmatch(r"[a-z0-9_-]+", rest[1])) if rest and rest[0] == "fight" else len(rest) == 1
    if not re.fullmatch(r"[a-z0-9_-]+", group) or not 1 <= len(rest) <= 2 or rest[0] not in (*MOODS, "fight") or not valid_tail:
        raise StageError(f"story.md line {line}: bad directive @crowd {arg.strip()} (use @crowd "
                         f"{' | '.join(sorted(MOODS | {'fight'}))} [1-{CROWD_MAX}, default {CROWD_DEFAULT}], "
                         f"@crowd <group> <mood> [N], or @crowd off)")
    return group, {"mood": rest[0], "n": CROWD_DEFAULT if rest[0] == "fight" or not len(rest) == 2 or not rest[1].isdigit() else int(rest[1]),
                   "target": rest[1] if rest[0] == "fight" and len(rest) == 2 else None}


def parse_crowd_look(arg: str, line: int, wardrobe):
    group, sep, ids = arg.partition(":")
    ids = [x.strip() for x in ids.split(",") if x.strip()]
    if not sep or not re.fullmatch(r"[a-z0-9_-]+", group.strip()) or not ids or len(ids) > 3:
        raise StageError(f"story.md line {line}: bad directive @crowd-look {arg.strip()} (use @crowd-look <group>: top, headwear, legwear)")
    slots = {**{k: v[0] for k, v in BUILTIN_WARDROBE.items()}, **(wardrobe or {})}
    costume = {}
    for item in ids:
        wid, _, color = item.partition(" ")
        color = color.strip()
        if color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise StageError(f"story.md line {line}: @crowd-look: bad colour {color} (use #rrggbb)")
        slot = slots.get(wid)
        if not slot or slot not in {"top", "headwear", "legwear"}:
            raise StageError(f"story.md line {line}: bad directive @crowd-look {arg.strip()} (unknown or unsupported wardrobe item {wid})")
        value = {"style": wid, "color": color or "#536b82"} if slot == "top" else {"kind": wid, "color": color or "#334455"}
        costume[slot] = value
    return group.strip(), costume


def parse_crowd_weapon(arg: str, line: int, props):
    group, sep, weapon = arg.partition(":")
    group, weapon = group.strip(), weapon.strip()
    if not sep or not re.fullmatch(r"[a-z0-9_-]+", group) or not re.fullmatch(r"[a-z0-9_-]+", weapon) or weapon not in set(props):
        raise StageError(f"story.md line {line}: bad directive @crowd-weapon {arg.strip()} (use @crowd-weapon <group>: <prop>)")
    return group, weapon


def crowd_extras(group: str, spec: dict, seed: int, set_: str, indoor: bool = False, group_index: int = 0, group_count: int = 1,
                 costume: dict | None = None) -> list[Extra]:
    """n crowd extras facing the camera: one row (n <= CROWD_ONE_ROW), else a front row of ceil(n/2) and a back row
    offset half a step. Neighbours in a row stay CROWD_GAP+ apart in x. Spots and looks are seeded per part, set and
    crowd size: the same people stand in the same places across cuts. (The engine then moves or drops, per shot,
    any extra whose head would overlap a cast member's head on screen.)"""
    mood, n, target = spec["mood"], spec["n"], spec.get("target")
    R = random.Random(f"{seed}:crowd:{set_}:{group}:{n}")
    # two rows: the front row takes one more than the back, so every back extra fits in a gap between two front ones
    n1 = math.ceil((n + 1) / 2) if n > CROWD_ONE_ROW else n
    n2 = n - n1
    step = 2 * CROWD_W / n1
    jit = max(0.0, min(0.1, (step - CROWD_GAP) / 2 - 0.001))
    front = STADIUM_FRONT if set_ == "stadium" else CROWD_FRONT
    back = (CROWD_BACK[0], max(CROWD_BACK[1], INDOOR_BACK) if indoor else CROWD_BACK[1])
    gap0 = (n1 - 1 - n2) // 2  # the back row sits in the middle gaps
    out = []
    # Named teams face each other: the first two teams occupy opposite halves. The legacy default remains wide.
    side = -1 if group_count > 1 and group_index == 0 else 1 if group_count > 1 else 0
    lo, hi = (-CROWD_W, 0.0) if side < 0 else (0.0, CROWD_W) if side > 0 else (-CROWD_W, CROWD_W)
    for row, (count, zr, off) in enumerate(((n1, front, 0.5), (n2, back, 1.0 + gap0))):
        for i in range(count):
            x = lo + (hi - lo) * ((i + off) / max(n1, 1)) + R.uniform(-jit, jit)
            out.append(Extra(id=f"{group}-{len(out) + 1}", kind="crowd", action=mood,
                             group=group, target_group=target,
                             start_pos=(round(x, 3), round(R.uniform(*zr), 2)),
                             facing="right" if side < 0 else "left" if side > 0 else "camera",
                             variant=R.randrange(1000), **(costume or {})))
    return out


def _clear(a: float, b: float, c: float, gap: float) -> bool:
    """the run from x a to x b stays at least gap from x c the whole way"""
    lo, hi = min(a, b), max(a, b)
    return (c - hi if c > hi else lo - c if c < lo else 0.0) >= gap - 1e-9


def _runner_spot(cast_x, taken, gain, way, jitter) -> float:
    """travel: start x for the next runner. Nearest the frame centre first (so they're seen), over a 0.1 grid in
    -2.2..2.2: the whole run (x0 .. x0 + gain) keeps RUNNER_GAP from every cast x, and from the runners already
    placed (same gain, so their gap holds). Nothing fits: ahead of everyone, pulling away."""
    grid = sorted((round(k / 10 + jitter, 3) for k in range(-22, 23)), key=lambda x: (abs(x), -way * x))
    for x0 in grid:
        if all(_clear(x0, x0 + gain, c, RUNNER_GAP) for c in cast_x) and all(abs(x0 - t) >= RUNNER_GAP for t in taken):
            return x0
    edge = max(cast_x + taken) if way > 0 else min(cast_x + taken)
    return edge + way * RUNNER_GAP


def runner_extras(n, seed, sid, seconds, actors, travel_dir=0, travel_speed=0.0, indoor=False) -> list[Extra]:
    """n background runners, RUNNER_GAP+ apart in x. Travel shot: they run the travel way in the background, legs at
    RUNNER_SPEED (the scroll plus their own gain), each on a spot whose whole run stays RUNNER_GAP+ clear of the cast
    (see _runner_spot). Otherwise they cross the background from off-screen, all one way (seeded per shot), so they
    never pass each other."""
    R, out = random.Random(f"{seed}:runners:{sid}"), []
    d = R.choice((-1, 1))
    lo, hi = RUNNER_Z["cross"]  # (-2.6, -2.0): indoors no further back than INDOOR_BACK (the wall)
    cross_z = (max(lo, INDOOR_BACK) if indoor else lo, hi)
    for i in range(n):
        variant = R.randrange(1000)
        if travel_dir:
            xs = [x for a in actors for x in (a.start_pos[0], (a.end_pos or a.start_pos)[0])] or [0.0]
            gain = travel_dir * max(0.0, RUNNER_SPEED - travel_speed) * seconds
            x0 = _runner_spot(xs, [e.start_pos[0] for e in out], gain, travel_dir, R.uniform(0, 0.1))
            z = R.uniform(*RUNNER_Z["travel"])
            out.append(Extra(id=f"runner{i + 1}", kind="runner", action="run", start_pos=(round(x0, 3), round(z, 2)),
                             end_pos=(round(x0 + gain, 3), round(z, 2)),
                             facing="right" if travel_dir > 0 else "left", variant=variant))
        else:
            x0, z = -d * (3.0 + 0.9 * i + R.uniform(0, 0.25)), R.uniform(*cross_z)
            out.append(Extra(id=f"runner{i + 1}", kind="runner", action="run", start_pos=(round(x0, 3), round(z, 2)),
                             end_pos=(round(x0 + d * RUNNER_SPEED * seconds, 3), round(z, 2)),
                             facing="right" if d > 0 else "left", variant=variant))
    return out


def herd_extras(herds, seed, sid, set_, seconds, actors, travel_dir, travel_speed, indoor, widths, cast, march=False) -> list[Extra]:
    """@herd <creature> <N> <action>: N background creatures per herd, drawn as the library body in the colours of the
    series' cast members of that body. idle / graze (eat) / wander (walk): stand in two rows behind the cast, seeded per
    set so the same animals stay in the same spots across cuts; wander drifts one way per row at HERD_SPEED. run /
    chase: run (never in place). Not in travel shots unless they run: the world scrolls past, a standing herd would
    seem to keep pace. Travel: run goes the travel way ahead of the cast, chase runs behind the rearmost cast member
    gaining on it. Otherwise run crosses the background from off-screen (random way), chase runs at the cast from its
    far side."""
    out = []
    xs = [x for a in actors for x in (a.start_pos[0], (a.end_pos or a.start_pos)[0])] or [0.0]
    for body, spec in herds.items():
        n, key = spec["n"], HERD_ACTIONS[spec["action"]]
        colors = [c.top.color for c in cast if c.body == body] or [HERD_FALLBACK]
        gap = max(HERD_GAP, 2 * widths.get(body, 0.5) + 0.2)
        moving = key == "run"
        if travel_dir and not moving and not march:
            continue
        R = random.Random(f"{seed}:herd:{body}:{sid}" if moving else f"{seed}:herd:{body}:{set_}:{n}:{spec['action']}")
        d = R.choice((-1, 1))
        first = min(n, int(2 * CROWD_W / gap) + 1)
        rows = (first, n - first)
        zs = (HERD_Z["rows"][0], max(HERD_Z["rows"][1], INDOOR_BACK) if indoor else HERD_Z["rows"][1])
        for i in range(n):
            variant, top = R.randrange(1000), Top(style="plain", color=colors[i % len(colors)])
            row, k = (0, i) if i < rows[0] else (1, i - rows[0])
            ident = f"herd-{body}-{i + 1}"
            if travel_dir and moving:  # run / chase in a travel shot
                gain = travel_dir * max(0.0, HERD_SPEED["run"] - travel_speed) * seconds
                if spec["action"] == "chase":
                    x0 = (min(xs) if travel_dir > 0 else max(xs)) - travel_dir * (CHASE_GAP + 0.9 * i)
                else:
                    x0 = _runner_spot(xs, [e.start_pos[0] for e in out if e.kind == "herd"], gain, travel_dir, R.uniform(0, 0.1))
                z = round(R.uniform(*HERD_Z["travel"]), 2)
                out.append(Extra(id=ident, kind="herd", action="run", body=body, start_pos=(round(x0, 3), z),
                                 end_pos=(round(x0 + gain, 3), z), facing="right" if travel_dir > 0 else "left",
                                 variant=variant, top=top))
            elif moving:  # crosses the background in a pack, two lanes deep
                way = (1 if sum(xs) / len(xs) >= 0 else -1) if spec["action"] == "chase" else d
                x0 = -way * (2.0 + 0.9 * (i // 2) + R.uniform(0, 0.2))
                z = round(zs[i % 2] + R.uniform(-0.1, 0.1), 2)
                out.append(Extra(id=ident, kind="herd", action="run", body=body, start_pos=(round(x0, 3), z),
                                 end_pos=(round(x0 + way * HERD_SPEED["run"] * seconds, 3), z),
                                 facing="right" if way > 0 else "left", variant=variant, top=top))
            else:  # stands, grazes or wanders in two rows (a wandering row drifts one way, the other row the opposite)
                per = max(rows[row], 1)
                x = -CROWD_W + 2 * CROWD_W * (k + 0.5) / per + R.uniform(-0.04, 0.04)
                z = round(zs[row] + R.uniform(-0.08, 0.08), 2)
                dirn = (travel_dir or d) if march else d if row == 0 else -d
                end = (round(x + dirn * HERD_SPEED["walk"] * seconds, 3), z) if key == "walk" and seconds > 0 and not march else None
                out.append(Extra(id=ident, kind="herd", action="walk" if end or march else "idle" if key == "walk" else key,
                                 body=body, start_pos=(round(x, 3), z), end_pos=end, facing="right" if dirn > 0 else "left",
                                 variant=variant, top=top))
    return out
