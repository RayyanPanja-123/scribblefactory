"""Building a shot's actors: base poses, @do actions, chases, riders and dogs."""

import math
import random
from ..schemas import (ITEM_ACTIONS, Actor, Animal, Cue)
from ..validate import (DOG_RUN_SPEED, RUN_SPEED, SPEEDS,
                        custom_speeds)
from .prep import (RIDE_ACTIONS)
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from ..schemas.creatures import BEAK_RIGS
from .shot_base import (ACTION_FACE, BOUNDS, CHASE_CLOSE, CHASE_GAP, CHASE_JITTER, CHASE_MARGIN, CHASE_STEP, DIRECTIONS, DOG_CLOSE, DOG_EDGE_GAP, DOG_EDGE_X, DOG_GAP, DOG_STEP, DOG_VARIANTS, DOG_Z, EXPRESSIONS, GROUP_SPEED, HOLD_GAP, HUMAN_HALF, MIN_SPEED, MOVE_SPEED, NEEDS_HANDS, RUN_MAX, WALK_MAX, WALK_MIN, action_word)
from .shot_layout import _free, fit_move, place


def _actors(cast, pos, subject, words, seconds, travel_dir=0, zs=None, mood=None, halves=None, dirs=None, line=0,
            action=None):
    """Actors for one shot, starting at pos[cid]. Updates pos to where each one ends.
    travel_dir (+1 right / -1 left): travel shot, every actor does the subject's walk/run in place at z zs[cid].
    mood: the line's mood (line_moods), else the shot's own words decide. halves: cast id -> half width (_free).
    dirs: (story.md line, cast id) -> walk direction, kept: a walk over several shots of one line never turns back.
    action: the subject's action as the planner settled it (else the first action word, else talk)."""
    action = action or action_word(words) or "talk"
    expression = mood or next((EXPRESSIONS[w] for w in words if w in EXPRESSIONS), "neutral")
    if travel_dir:
        facing = "left" if travel_dir < 0 else "right"
        return [Actor(cast_id=cid, action=action, start_pos=(pos[cid], zs[cid]), end_pos=(pos[cid], zs[cid]),
                      facing=facing, expression=expression if cid == subject else "neutral") for cid in cast]
    sx = pos[subject]
    out = []
    for cid in cast:
        x = pos[cid]
        if cid != subject:
            facing = "camera" if x == sx else "left" if sx < x else "right"  # look at the subject
            out.append(Actor(cast_id=cid, action="idle", start_pos=(x, 0.0), facing=facing, expression="neutral"))
            continue
        move = None
        if action in MOVE_SPEED:
            key = (line, cid) if dirs is not None and line else None
            d = dirs[key] if key in (dirs or {}) else next((DIRECTIONS[w] for w in words if w in DIRECTIONS),
                                                            1 if x <= 0 else -1)  # else to centre
            hw = halves or {}
            move = fit_move(x, d, action, seconds, [(pos[c], hw.get(c, HUMAN_HALF)) for c in cast if c != cid],
                            h=hw.get(cid, HUMAN_HALF))
            if key is not None:
                if key in dirs and move and move[1] != dirs[key]:
                    move = None  # the line's walk ran out of room that way: it stops, it doesn't turn back
                elif key not in dirs and move:
                    dirs[key] = move[1]
        if move:
            act, d, dist = move
            pos[cid] = round(x + d * dist, 3)
            out.append(Actor(cast_id=cid, action=act, start_pos=(x, 0.0), end_pos=(pos[cid], 0.0),
                             facing="left" if d < 0 else "right", expression=expression))
        else:
            act = "idle" if action in MOVE_SPEED else action  # a walk/run that can't fit on stage
            out.append(Actor(cast_id=cid, action=act, start_pos=(x, 0.0), facing="camera", expression=expression,
                             prop="apple" if act == "eat" else None))  # "Bob ate.": an apple unless @do says
    return out


def _walk_to(ac, line: int, to: tuple, starts: dict, span: list[int], s0: int, s1: int, do, pos: dict) -> None:
    """@to: one steady walk (or run) from where the actor starts the line to `to`, spread over the whole line so every
    shot of it moves at the same speed (the validator's gliding check) and the next shot starts where this one ended."""
    if do and any(ac.cast_id in c.who or ac.cast_id == c.target for c in do[1]):
        raise StageError(f"story.md line {line}: @to: {ac.cast_id} also has a @do on this line (give each its own line)")
    a = starts.setdefault((line, ac.cast_id), ac.start_pos)
    L0, L1 = span
    dist, seconds = math.dist(a, to), (L1 - L0) / FPS
    if dist < 0.01:
        ac.action, ac.start_pos, ac.end_pos = "idle", a, None
        return
    speed = dist / seconds
    kind = next((k for k in ("walk", "run") if SPEEDS[k][0] <= speed <= SPEEDS[k][1]), None)
    if kind is None:
        lo, hi = SPEEDS["walk"][0], SPEEDS["run"][1]
        raise StageError(f"story.md line {line}: @to {ac.cast_id}: {dist:.2f} units in {seconds:.1f} s is {speed:.2f} units/s "
                         f"(walking is {lo}..{hi}): {'move it further' if speed < lo else 'move it closer'} or "
                         f"{'shorten' if speed < lo else 'lengthen'} the line")
    at = lambda f: (round(a[0] + (to[0] - a[0]) * (f - L0) / (L1 - L0), 3), round(a[1] + (to[1] - a[1]) * (f - L0) / (L1 - L0), 3))  # noqa: E731
    ac.action, ac.item, ac.prop, ac.start_pos, ac.end_pos = kind, None, None, at(s0), at(s1)
    if abs(to[0] - a[0]) > 1e-6:
        ac.facing, ac.back = "right" if to[0] > a[0] else "left", False  # walking sideways turns to show the side
    pos[ac.cast_id] = ac.end_pos[0]


def _group_move(xs: list[float], role: str, seconds: float) -> float:
    """signed x distance a carry / support group walks (toward the stage centre, else away), keeping every member
    inside the bounds and at least the validator's minimum speed; 0 = it stands"""
    mid = sum(xs) / len(xs)
    d = 1 if mid <= 0 else -1
    want, lo = GROUP_SPEED[role] * seconds, SPEEDS[role][0] * seconds + 0.001
    for dd in (d, -d):
        room = (BOUNDS[1] - max(xs)) if dd > 0 else (min(xs) - BOUNDS[0])
        dist = math.floor(min(want, room) * 1000) / 1000
        if dist >= lo:
            return dd * dist
    return 0.0


def _climb(c, cid, line, trail, seconds, old, pos, elev, bad) -> Actor:
    """@do <cast>: climb [up | down]: a walk (or run) along the set's trail, the card rising with it. The actor starts
    at the trail's foot (down: its top) and ends at the other end, where it stays (elev) until the set changes."""
    if trail is None:
        bad("climb needs a set with a trail (stairs or a slope: the set's `trail`; add it on the Sets page)")
    a, b = (trail.end, trail.start) if c.prop == "down" else (trail.start, trail.end)
    run = math.dist((a[0], a[2]), (b[0], b[2])) / seconds  # the validator's speed: across the ground, not up
    if run < WALK_MIN:
        bad(f"climb: {cid} would take {1 / max(run, 1e-6):.1f} s per unit, too slow for this {seconds:.1f} s shot "
            f"(the trail is too short for a line this long: lengthen the trail or use a shorter line)")
    if run > RUN_MAX:
        bad(f"climb: the trail is too long for a {seconds:.1f} s shot ({run:.1f} units/s, the fastest run is {RUN_MAX}): "
            f"shorten the trail or use a longer line")
    dx = b[0] - a[0]
    pos[cid] = round(b[0], 3)
    elev[cid] = (round(b[2], 3), round(b[1], 3))
    return Actor(cast_id=cid, action="walk" if run <= WALK_MAX else "run", start_pos=(round(a[0], 3), round(a[2], 3)),
                 end_pos=(round(b[0], 3), round(b[2], 3)), facing="camera" if abs(dx) < 0.05 else ("left" if dx < 0 else "right"),
                 expression=old.expression, start_y=round(a[1], 3), end_y=round(b[1], 3), steps=trail.steps)

BEAK = {f"a {r}" for r in BEAK_RIGS}  # handless[...] text of the rigs that give and take with a beak


def _apply_do(clauses, line, cast, pos, actors, seconds, fallen, handless=None, actions=None,
              halves=None, dirs=None, trail=None, elev=None) -> list[Actor]:
    """@do for one shot: the named actors get the given action (others keep the planner's choice). pos is updated to where everyone ends. fallen: (line, cast id) already collapsed or
    gave on this line: a collapse or a give happens once, in the line's first shot; later shots lie / carry on.
    handless: cast id -> "a <rig>" for creatures without hands (no give, receive, carry or support).
    actions: the library's custom actions by id (side ones turn to face a side, moving ones cross like a walk)."""
    handless = handless or {}
    def bad(msg):
        raise StageError(f"story.md line {line}: @do: {msg}")
    by = {a.cast_id: a for a in actors}
    named = {w for c in clauses for w in c.who}
    for c in clauses:
        on_item = c.action in ITEM_ACTIONS  # its target is an @item tag (ItemStage checks it)
        for w in c.who + ((c.target,) if c.target and not on_item else ()):
            if w not in by:
                bad(f"{w} is not on stage on this line (@cast {', '.join(cast)})")
        if c.target in named and not on_item:
            bad(f"{c.target} is the target of {c.action} and has its own action too")
        if c.action in NEEDS_HANDS:
            hands = c.who + ((c.target,) if c.action == "give" else ())
            for w in (w for w in hands if w in handless and not (c.action == "give" and handless[w] in BEAK)):  # a beak can give / take
                bad(f"{w} is {handless[w]} (no hands) and cannot {c.action}" + (" or be given things" if c.action == "give" else ""))
    for cid in named & set(by):  # undo the planner's move for every actor @do takes over
        pos[cid] = by[cid].start_pos[0]
    face = lambda d: "left" if d < 0 else "right"
    for c in clauses:
        if c.action == "give":
            g, t = c.who[0], c.target
            if (line, g) in fallen:  # handed over in the line's first shot; the receiver keeps it (engine propsByShot)
                continue
            fallen.add((line, g))
            dg = 1 if pos[t] >= pos[g] else -1
            by[g] = Actor(cast_id=g, action="give", target=t, prop=c.prop, start_pos=(pos[g], 0.0), facing=face(dg),
                          expression=by[g].expression)
            by[t] = Actor(cast_id=t, action="receive", target=g, start_pos=(pos[t], 0.0), facing=face(-dg),
                          expression=by[t].expression)
        elif c.action == "climb":
            for cid in c.who:
                if (line, cid) in fallen:  # climbed in the line's first shot; later shots stand where it ended
                    continue
                fallen.add((line, cid))
                by[cid] = _climb(c, cid, line, trail, seconds, by[cid], pos, elev, bad)
        elif c.action in GROUP_SPEED:
            held, holders = c.target, list(c.who)
            mid = pos[held]
            if len(holders) == 2:
                spots = [round(mid - HOLD_GAP, 3), round(mid + HOLD_GAP, 3)]
            else:
                spots = [round(mid + (HOLD_GAP if mid <= 0 else -HOLD_GAP), 3)]
            dx = _group_move(spots + [mid], c.action, seconds)
            facing = face(dx) if dx else "camera"
            for h, x in zip(holders, spots):
                end = (round(x + dx, 3), 0.0) if dx else None
                by[h] = Actor(cast_id=h, action=c.action, target=held, start_pos=(x, 0.0), end_pos=end, facing=facing,
                              expression=by[h].expression)
                pos[h] = end[0] if end else x
            by[held] = Actor(cast_id=held, action="carried" if c.action == "carry" else "supported",
                             start_pos=(mid, 0.0), facing=facing, expression=by[held].expression)
            pos[held] = round(mid + dx, 3)
        else:
            custom = (actions or {}).get(c.action)  # a library action (CustomAction), else None
            for cid in c.who:
                x, old = pos[cid], by[cid]
                toward = (1 if pos[c.target] >= x else -1) if c.target and c.action not in ITEM_ACTIONS else 0  # a custom action's target
                if c.action in MOVE_SPEED or (custom and custom.move):
                    key = ("do", line, cid) if dirs is not None else None
                    d = toward or {"left": -1, "right": 1}.get(c.prop) or (dirs[key] if key in (dirs or {}) else 1 if x <= 0 else -1)
                    speeds = (abs(custom.move), *custom_speeds(custom.move)) if custom else None
                    hw = halves or {}
                    move = fit_move(x, d, c.action, seconds, [(pos[o], hw.get(o, HUMAN_HALF)) for o in cast if o != cid],
                                    speeds, hw.get(cid, HUMAN_HALF))
                    if move and toward and (move[1] != toward or (x + move[1] * move[2] - pos[c.target]) * toward > 0):
                        move = None  # aimed: never away from the target or past it; plays in place facing it
                    if key is not None and not toward:  # the line's later shots walk on the same way, never back
                        if key in dirs and move and move[1] != dirs[key]:
                            move = None
                        elif key not in dirs and move:
                            dirs[key] = move[1]
                    if move:
                        act, dd, dist = move
                        pos[cid] = round(x + dd * dist, 3)
                        back = custom is not None and custom.move < 0  # a moonwalk faces away from where it goes
                        by[cid] = Actor(cast_id=cid, action=act, start_pos=(x, 0.0), end_pos=(pos[cid], 0.0),
                                        facing=face(-dd if back else dd), expression=old.expression)
                        continue
                    action = c.action if custom else "idle"  # no room to move: a custom move plays in place
                else:
                    action = c.action
                facing = old.facing
                if custom and custom.facing == "side" and (toward or facing == "camera"):
                    facing = face(toward or (1 if x <= 0 else -1))  # side on, toward the target, else the middle
                if action == "collapse":
                    action = "lie" if (line, cid) in fallen else action
                    fallen.add((line, cid))
                if action == "don":  # put on once, in the line's first shot; later shots just stand with it on (plan keeps it)
                    action = "idle" if (line, cid) in fallen else action
                    fallen.add((line, cid))
                by[cid] = Actor(cast_id=cid, action=action, start_pos=(x, 0.0), facing=facing,
                                expression=old.expression if old.expression != "neutral"
                                else ACTION_FACE.get(action, "neutral"),  # a mood word in the line wins
                                prop=c.prop if action == "eat" else None, wear=c.prop if c.action == "don" else None, item=c.target if action in ITEM_ACTIONS else None)
    return [by[a.cast_id] for a in actors]


def _chasers(actors, chases, spacers, named, pos, way, travel_speed, seconds, halves, seed, sid) -> list[Actor]:
    """@chase: each creature on stage (not named in this line's @do) runs after its targets that are on stage.
    Travel shot (way +1 / -1): it runs CHASE_GAP behind the rearmost target and gains on them at a seeded rate, as
    long as its legs can cover the gain (run speed); else it keeps the pack's pace. Otherwise it runs toward the nearest
    target and stops MIN_GAP short of anything in its way; too close to run: it stands there facing the target."""
    by = {a.cast_id: a for a in actors}
    for c, targets in chases.items():
        a = by.get(c)
        tx = [by[t].start_pos[0] for t in targets if t in by and t != c]
        if a is None or c in named or c not in spacers or not tx:
            continue
        h, z = halves.get(c, HUMAN_HALF), a.start_pos[1]
        others = [(pos[o], halves.get(o, HUMAN_HALF)) for o in spacers if o != c and o in pos]
        if way:
            rear = min(tx) if way > 0 else max(tx)
            try:
                x0 = place(round(rear - way * CHASE_GAP, 3), others, h)  # the stage edge may cut the gap short
            except StageError:
                continue
            gap = (rear - x0) * way  # how far behind the rearmost target it starts
            if gap < MIN_GAP + CHASE_MARGIN:  # no room behind them: it runs as it was planned
                continue
            need = max(0.0, RUN_SPEED[0] - travel_speed + 0.01)  # the gain that makes its legs a run
            room = (gap - MIN_GAP - CHASE_MARGIN) / seconds  # the most it may gain without touching the rearmost
            rate = max(random.Random(f"{seed}:chase:{c}:{sid}").uniform(*CHASE_CLOSE), need)
            run = need <= room
            end = round(x0 + way * min(rate, room) * seconds, 3) if run else x0
            if not _free(end, others, h):
                end = x0
            a.action, a.start_pos, a.end_pos = ("run" if run else a.action), (x0, z), (end, z)
        else:
            if a.end_pos is not None:
                continue
            x = a.start_pos[0]
            tgt = min(tx, key=lambda t: abs(t - x))
            d = 1 if tgt > x else -1
            dist = min(MOVE_SPEED["run"] * seconds, abs(tgt - x))
            while dist > 0 and not _free(round(x + d * dist, 3), others, h):
                dist = round(dist - 0.05, 3)
            a.facing = "right" if d > 0 else "left"
            if dist / seconds >= MIN_SPEED["run"]:
                a.action, a.end_pos, end = "run", (round(x + d * dist, 3), z), round(x + d * dist, 3)
            else:
                a.action, end = "idle", x
        pos[c] = end
    return actors


def _seat_riders(actors, rides, pos, subject=None, action=None) -> list[Actor]:
    """@ride: each rider (rides: rider -> mount, both on stage) sits on its mount: the mount's spot (the engine draws
    it wherever the mount goes), facing the mount's side, mount set; RIDE_ACTIONS only, else idle. subject / action:
    the shot's subject and its keyword action (planner shots): a mounted subject gets the action (talk by default)
    unless it is a move, and its mount stands still unless it moves."""
    by = {a.cast_id: a for a in actors}
    for r, m in rides.items():
        h = by[m]
        if h.facing == "camera":  # a mounted pair is seen side on
            h.facing = "right"
        a = by.get(r) or Actor(cast_id=r, action="idle", start_pos=h.start_pos, facing="right", expression="neutral")
        if r == subject:
            a.expression = h.expression
            act = action or "talk"
            if act in RIDE_ACTIONS:
                a.action = act
            if h.action not in MOVE_SPEED:
                h.action, h.expression, h.prop = "idle", "neutral", None
        if a.action not in RIDE_ACTIONS:
            a.action = "idle"
        a.start_pos, a.end_pos, a.mount = h.start_pos, None, m
        if a.action not in ("give", "receive"):  # a hand-off keeps its partner and prop (arms only, fine in the saddle)
            a.target, a.prop = None, None
        a.facing = "left" if h.facing == "left" else "right"
        by[r], pos[r] = a, pos[m]
    return [by[a.cast_id] for a in actors] + [by[r] for r in rides if r not in {a.cast_id for a in actors}]


def dog_variant(seed: int, dog_id: str) -> str:
    """dogN takes the N-th colour of a per-part seeded order: unique until every variant is used"""
    order = random.Random(f"{seed}:dog-colours").sample(DOG_VARIANTS, len(DOG_VARIANTS))
    return order[(int(dog_id.removeprefix("dog")) - 1) % len(order)]


def _dogs(n, xs, way, s0, s1, seed, sid, travel_speed=None):
    """(animals, bark cue or None) for a shot with n dogs. xs: x of everything on stage.
    Travel (way +1 right / -1 left): the pack runs behind (the side they run away from), CHASE_STEP+ apart in x and
    in alternating z bands, closing in together at one seeded rate and ending >= DOG_GAP behind the rearmost x.
    Otherwise: dogs idle or bark at the stage edges, alternating sides, outside every actor's path; one bark cue."""
    R, seconds = random.Random(f"{seed}:dogs:{sid}"), (s1 - s0) / FPS
    ids = [f"dog{j + 1}" for j in range(n)]
    out = []
    if travel_speed:
        facing = "right" if way > 0 else "left"
        rear = min(xs) if way > 0 else max(xs)
        min_close = DOG_RUN_SPEED[0] - travel_speed + 0.01  # a walk-speed scroll alone is too slow for a gallop
        close = math.ceil(max(R.uniform(*DOG_CLOSE), min_close) * seconds * 1000) / 1000
        gap = DOG_GAP + 0.15
        for j, did in enumerate(ids):
            gap += (CHASE_STEP + R.uniform(0, CHASE_JITTER)) if j else 0
            end = round(rear - way * gap, 3)
            z = round(R.uniform(0.1, DOG_Z) * (1 if j % 2 == 0 else -1), 2)
            out.append(Animal(id=did, kind="dog", action="run", start_pos=(round(end - way * close, 3), z),
                              end_pos=(end, z), facing=facing, variant=dog_variant(seed, did)))
        return out, None
    xs = xs or [0.0]
    side, used = R.choice((-1, 1)), {1: 0, -1: 0}
    for j, did in enumerate(ids):
        sd = side if j % 2 == 0 else -side
        edge = max(DOG_EDGE_X, (max(xs) if sd > 0 else -min(xs)) + DOG_EDGE_GAP)
        x = round(sd * (edge + used[sd] * DOG_STEP), 3)
        used[sd] += 1
        out.append(Animal(id=did, kind="dog", action=R.choice(("idle", "bark")),
                          start_pos=(x, round(R.uniform(-0.4, 0.2), 2)),
                          facing="left" if sd > 0 else "right", variant=dog_variant(seed, did)))
    if out and all(a.action != "bark" for a in out):
        out[0].action = "bark"
    return out, Cue(frame=s0 + R.randrange(max(1, (s1 - s0) * 2 // 3)), kind="bark") if out else None
