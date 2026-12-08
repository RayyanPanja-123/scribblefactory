"""@item cards on a set: where each stands, who holds or sits in one, and the item actions of a shot."""

from ..schemas import (ITEM_ACTIONS, ITEM_ASPECT, Actor, ItemFall, ItemSwitch, ShotItem)
from ..validate import (SPEEDS)
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from .shot_base import (ACT_ROOM, APPROACH, APPROACH_SHARE, FLY_SPEED, ITEM_BODY, ITEM_BOUNDS, ITEM_FILL, GRAVITY, ITEM_PLACE, STAGE_EDGE, ITEM_SPOT, MOVE_SPEED, PUSH_D, REACH_TOL)


class ItemStage:
    """@item cards over a run of one set: where each stands (at: tag -> (x, facing, the place op that put it
    there)), fly paths per line, who holds one (pickup) or sits inside one (enter), states an open / close set.
    shot() builds a shot's ShotItems and plays the item actions of its actors."""

    def __init__(self, objects):
        self.objects = objects or {}
        self.reset()

    def reset(self):
        self.at, self.paths, self.held, self.inside, self.state = {}, {}, {}, {}, {}
        self.ys: dict = {}  # tag -> base height after a fall (gravity), until the item is placed again
        self.notes: list = []  # (story.md line, message): check-story warnings (an item too far to walk to)
        self.done: set = set()  # (@do line, cast id): its item action already happened (the line's first shot)
        self.walks: dict = {}  # (@do line, cast id) -> (x from, x to, first frame, arrival frame): an approach walk
        self.sitting: dict = {}  # cast id -> tag: sat down on an earlier line, seated until its next @do

    def _def(self, op):
        return self.objects.get(op.object)

    def _layer(self, op):
        o = self._def(op)
        return op.layer or (o.layer if o is not None else "mid")

    def half(self, op) -> float:
        """half the item's drawn width (world units)"""
        o = self._def(op)
        return 0.5 * ITEM_FILL * (o.size if o else 1.0) * (ITEM_ASPECT.get(o.draw, 1.0) if o and o.draw else 1.0)

    def obstacles(self, items: dict) -> list[tuple]:
        """the stage items standing now, as _free obstacles (x, half, body): actors keep clear of them"""
        return [(self.at[g][0], self.half(op), ITEM_BODY) for g, op in items.items()
                if g in self.at and g not in self.held and self._layer(op) == "stage"]

    def riders_on(self, items: dict, cast) -> dict:
        """cast id -> tag of everyone inside an item still on stage, with the rider on stage (others step out)"""
        self.inside = {c: g for c, g in self.inside.items() if g in items and c in cast}
        return dict(self.inside)

    def sitters_on(self, items: dict, cast) -> dict:
        """cast id -> tag of everyone still sitting on an item on stage (sit lasts until the sitter's next @do)"""
        return {c: g for c, g in self.sitting.items() if g in items and c in cast}

    def seat(self, actors, inside: dict, items: dict, do, pos: dict, placed, sitters=None) -> list:
        """riders inside items join the shot (action ride, at the item); their @do may only be exit, which needs a
        spot beside the item to step out to. Sitters join where they sat down (the engine seats them)."""
        out = list(actors)
        for c, g in (sitters or {}).items():
            x = pos[c] = self.at[g][0]  # the camera frames the sitter where the seat is, not where they stood before sitting
            out.append(Actor(cast_id=c, action="sit", item=g, start_pos=(x, 0.0), expression="neutral",
                             facing=self.at[g][1]))  # a sitter faces the way its seat does
        for c, g in inside.items():
            if do and any(c in cl.who and not (cl.action in ("exit", "enter") and cl.target == g) for cl in do[1]):
                raise StageError(f"story.md line {do[0]}: @do: {c} is inside {g} (exit first: @do {c}: exit {g})")
            x, facing, op = self.at[g]
            pos[c] = self._beside(x, 0.0, [p[0] for p in placed], items, 1 if facing == "right" else -1, exclude=g)
            out.append(Actor(cast_id=c, action="ride", start_pos=(x, ITEM_PLACE[self._layer(op)]["z"]), facing=facing,
                             expression="neutral"))
        return out

    def _beside(self, sx: float, half: float, actor_xs, items: dict, prefer: int, exclude=None) -> float:
        """x beside sx (an actor, or an item for one stepping out) with room for half, clear of the actors and the
        other stage items, inside ITEM_BOUNDS: the preferred side first, then the other, then the nearest free x"""
        others = [(self.at[g][0], self.half(op)) for g, op in items.items()
                  if g in self.at and g != exclude and g not in self.held and self._layer(op) == "stage"]
        ok = lambda x: (ITEM_BOUNDS[0] <= x <= ITEM_BOUNDS[1]  # noqa: E731
                        and all(abs(x - a) >= half + ITEM_BODY - 1e-9 for a in actor_xs)
                        and all(abs(x - ox) >= half + oh - 1e-9 for ox, oh in others))
        d = half + ITEM_BODY + 0.05
        for x in (round(sx + prefer * d, 3), round(sx - prefer * d, 3)):
            if ok(x):
                return x
        for k in range(1, 61):
            for x in (round(sx + prefer * (d + k / 10), 3), round(sx - prefer * (d + k / 10), 3)):
                if ok(x):
                    return x
        return round(sx + prefer * d, 3)

    def _approach(self, ac, line: int, items: dict, span: dict, s0: int, s1: int, pos: dict) -> None:
        """walk to an item out of reach before acting on it: the walk (worked out on the line's first shot) runs from
        the line's start; shots that end before arrival only walk, the arrival shot walks then acts (approach: the
        shot share where it arrives), later shots act on the spot"""
        g, key = ac.item, (line, ac.cast_id)
        if g not in self.at or (key not in self.walks and key in self.done):
            return
        if key not in self.walks:
            ix, ax = self.at[g][0], ac.start_pos[0]
            reach = self.half(items[g]) + ITEM_BODY + 0.05
            if abs(ax - ix) <= reach + REACH_TOL:
                self.walks[key] = None  # in reach: as before
                return
            L0, L1 = span[line]
            others = [v for c, v in pos.items() if c != ac.cast_id]
            near = 1 if ax > ix else -1  # the item's side facing the actor first, else the far side if that one's crowded
            side = next((sd for sd in (near, -near) if ITEM_BOUNDS[0] <= ix + sd * reach <= ITEM_BOUNDS[1]
                         and all(abs(ix + sd * reach - o) >= MIN_GAP - 1e-9 for o in others)), near)
            to, room = round(ix + side * reach, 3), APPROACH_SHARE * (L1 - L0) / FPS
            way = 1 if to > ax else -1
            speed = MOVE_SPEED["walk"]
            if abs(to - ax) / speed > room:  # too far for the line: the fastest walk, stopping short
                speed = SPEEDS["walk"][1] - 0.05
                if abs(to - ax) / speed > room:
                    to = round(ax + way * speed * room, 3)
                    self.notes.append((line, f"@do {ac.cast_id}: {ac.action} {g}: {g} is too far to walk to in this "
                                             f"line ({abs(ix - ax):.1f} units): place the item closer or add a line"))
            lo, hi = sorted((ax, to))  # actors standing in the way: the walk passes behind them
            behind = sorted(o for o in others if lo < o < hi)
            self.walks[key] = (ax, to, L0, L0 + max(1, round(abs(to - ax) / speed * FPS)), behind)
        walk = self.walks[key]
        if walk is None:
            return
        ax, to, f0, fa, behind = walk
        ac.behind = behind
        ac.facing = "right" if to > ax else "left"  # walking to it, then facing it
        at = lambda f: round(ax + (to - ax) * min(1.0, (f - f0) / (fa - f0)), 3)  # noqa: E731
        L1 = span[line][1]
        if s1 <= fa:  # only walking in this shot
            ac.action, ac.item, ac.start_pos, ac.end_pos = "walk", None, (at(s0), 0.0), (at(s1), 0.0)
        elif s0 < fa and (s1 - fa) < ACT_ROOM * (s1 - s0) and s1 < L1:  # arrives late: acts in the line's next shot
            ac.action, ac.item, ac.start_pos, ac.end_pos = "idle", None, (at(s0), 0.0), (to, 0.0)
            ac.approach = round((fa - s0) / (s1 - s0), 4)
        elif s0 < fa:  # arrives in this shot, then acts
            ac.start_pos, ac.end_pos, ac.approach = (at(s0), 0.0), (to, 0.0), round((fa - s0) / (s1 - s0), 4)
        else:
            ac.start_pos = (to, 0.0)
        pos[ac.cast_id] = (ac.end_pos or ac.start_pos)[0]

    def _act(self, ac, line: int, first: bool, items: dict, actors, s0: int, s1: int):
        """one actor's item action in this shot: checks, the effect (once per line), and the action it plays here"""
        g, act = ac.item, ac.action
        def bad(msg):
            raise StageError(f"story.md line {line}: @do: {msg}")
        if g not in items:
            bad(f"{g} is not an item on stage")
        op, o = items[g], self._def(items[g])
        if o is not None and ITEM_ACTIONS[act] not in o.capabilities:
            bad(f"{op.object} can't be used to {act} (it needs the {ITEM_ACTIONS[act]} capability)")
        x = self.at[g][0] if g in self.at else 0.0
        ax = ac.start_pos[0]
        if act == "sit" and g in self.at:
            ac.facing = self.at[g][1]  # seated: the way the seat faces
        elif act != "exit":
            ac.facing = "right" if x >= ax else "left"  # toward the item
        effect = None
        if first:
            holder = self.held.get(g)
            if act == "pickup":
                if holder is not None:
                    bad(f"{g} is already held by {holder}")
                if mine := next((h for h, c in self.held.items() if c == ac.cast_id), None):
                    bad(f"{ac.cast_id} already holds {mine} (drop it first)")
                if o is not None and not o.prop:
                    bad(f"{op.object} has no prop to hold")
            elif act == "drop" and holder != ac.cast_id:
                bad(f"{ac.cast_id} doesn't hold {g}")
            elif act == "enter":
                if ac.cast_id in self.inside:
                    bad(f"{ac.cast_id} is already inside {self.inside[ac.cast_id]}")
                if o is not None and sum(v == g for v in self.inside.values()) >= len(o.seats):
                    bad(f"{g} is full ({len(o.seats)} seats)")
            elif act == "exit" and self.inside.get(ac.cast_id) != g:
                bad(f"{ac.cast_id} is not inside {g}")
            elif act in ("open", "close"):
                to = "open" if act == "open" else "closed"
                self.state[g] = (to, op.state)  # kept until an "@item <tag>: state" line changes it again
                a0 = s0 + round((ac.approach or 0) * (s1 - s0))  # after an approach walk: once it arrives
                effect = ItemSwitch(frame=(a0 + s1) // 2, to=to)
            elif act == "push":
                way = 1 if x >= ax else -1
                self.paths[("push", line, g)] = (x, round(x + way * PUSH_D, 3))
            self.done.add((line, ac.cast_id))
            return act, effect
        return {"pickup": "idle", "drop": "idle", "open": "idle", "close": "idle", "push": "idle",
                "enter": "ride", "exit": "idle"}.get(act, act), None

    def shot(self, items: dict, actors, subject, moves, do, span: dict, s0: int, s1: int, pos: dict,
             driving: str | None = None) -> list[ShotItem]:
        """the @item cards of one shot [s0, s1), after playing its actors' item actions. A fly / drive goes from where
        the item stands to off screen that way, or from the far side when it already stands off screen that way; it
        spreads over the whole line, so the line's shots join up. A new stage item stands beside the subject."""
        line = do[0] if do else None
        switches, after = {}, []
        named = {w for c in do[1] for w in c.who} if do else set()
        for ac in actors:  # sat down on an earlier line: still sitting, until an @do of its own (stand gets up)
            g = self.sitting.get(ac.cast_id)
            own = ac.action == "sit" and ac.item == g  # a later shot of the line it sat down on
            if g is None or (ac.cast_id in named and not own) or g not in items:
                if g is not None and ac.action == "stand" and (line, ac.cast_id) not in self.done:
                    ac.item = g  # gets up off it on this shot
                    self.done.add((line, ac.cast_id))
                self.sitting.pop(ac.cast_id, None)
            else:
                ac.action, ac.item, ac.end_pos = "sit", g, None
            if ac.action == "stand" and ac.item is None:
                ac.action = "idle"  # not sitting (or a later shot of the stand line)
        for ac in actors:
            if ac.item is not None and ac.action in APPROACH and line is not None and ac.cast_id not in self.sitting:
                self._approach(ac, line, items, span, s0, s1, pos)  # (a sitter already sits: no walk)
        for ac in actors:
            if ac.item is None or ac.action not in ITEM_ACTIONS or (ac.cast_id in self.sitting and ac.action == "sit"):
                continue
            first = (line, ac.cast_id) not in self.done
            ac.action, sw = self._act(ac, line, first, items, actors, s0, s1)
            if sw:
                switches[ac.item] = sw
            if first:
                after.append((ac.action, ac.cast_id, ac.item))
            if ac.action == "ride":  # a later shot of the enter line: already inside
                x, facing, op = self.at[ac.item]
                ac.start_pos, ac.facing = (x, ITEM_PLACE[self._layer(op)]["z"]), facing
            if ac.action in ("idle", "ride"):  # done: holding it, or seated inside it (ShotItem riders)
                ac.item = None
        for act, c, g in after:  # drop: back on stage at the dropper's feet, before this shot's cards are built
            if act == "drop":
                del self.held[g]
                ax = next(a.start_pos[0] for a in actors if a.cast_id == c)
                facing = next(a.facing for a in actors if a.cast_id == c)
                xs = [a.start_pos[0] for a in actors if a.cast_id != c]
                self.at[g] = (self._beside(ax, self.half(items[g]), xs, items, 1 if facing == "right" else -1, exclude=g),
                              self.at.get(g, (0, "right", items[g]))[1], items[g])
        sx = next((a.start_pos[0] for a in actors if a.cast_id == subject), 0.0)
        actor_xs = [x for a in actors if a.action != "ride" for x in (a.start_pos[0], (a.end_pos or a.start_pos)[0])]
        out = []
        for tag, op in items.items():
            if tag in self.held:
                continue
            layer = self._layer(op)
            P = ITEM_PLACE[layer]
            if tag not in self.at or self.at[tag][2]._replace(state=None) != op._replace(state=None):  # newly placed
                exact = op.spot not in ITEM_SPOT  # "at <x>": the written x, kept inside the layer's edge
                x = round(max(-P["far"], min(P["far"], float(op.spot))), 3) if exact else round(ITEM_SPOT[op.spot] * P["far"], 3)
                if layer == "stage" and not exact:
                    prefer = -1 if "left" in op.spot else 1 if "right" in op.spot else (1 if sx <= 0 else -1)
                    x = self._beside(sx, self.half(op), actor_xs, items, prefer, exclude=tag)
                face = "right"  # a seat faces the rest of the cast, so whoever sits in it looks at them
                if (o := self._def(op)) is not None and "sit" in o.capabilities and actor_xs:
                    face = "right" if sum(actor_xs) / len(actor_xs) >= x else "left"
                self.at[tag] = (x, face, op)
                self.state.pop(tag, None)
                self.ys.pop(tag, None)
            x, facing, _ = self.at[tag]
            x0 = x1 = x
            move = next((c for c in moves if c.who[0] == tag), None)
            fall = None
            if move and move.action == "fall":  # gravity: from where it hangs (or "from H") to "to H", the line's first frame on
                if (do[0], tag) not in self.paths:
                    frm, to, slow, soft = move.fall
                    y0 = self.ys.get(tag, P["y"]) if frm is None else frm
                    self.paths[(do[0], tag)] = (span[do[0]][0], y0, to, GRAVITY / 4 if slow else GRAVITY, 0.0 if soft else 0.4)
                    self.ys[tag] = to
                fall, move = ItemFall(**dict(zip(("frame", "y0", "y1", "g", "e"), self.paths[(do[0], tag)]))), None
            if tag == driving:  # driving with riders: it stays put, the world scrolls past (Travel); it stands where it started
                facing = move.target
                self.at[tag] = (x, facing, op)
            elif move:
                way = 1 if move.target == "right" else -1
                if (do[0], tag) not in self.paths:
                    to = way * P["reach"]
                    a = x if (to - x) * way > P["reach"] / 2 else -to
                    room = FLY_SPEED[move.prop] * (span[do[0]][1] - span[do[0]][0]) / FPS  # as far as it may fly
                    if abs(to - a) > room:  # too fast for the line: the visible middle of the path, at the top speed
                        a, to = (round(-way * room / 2, 3), round(way * room / 2, 3)) if a == -way * P["reach"] \
                            else (a, round(a + way * room, 3))
                    self.paths[(do[0], tag)] = (a, to)
                    self.at[tag] = (to, "right" if way > 0 else "left", op)
                a, b = self.paths[(do[0], tag)]
                L0, L1 = span[do[0]]
                x0, x1 = (round(a + (b - a) * (f - L0) / (L1 - L0), 3) for f in (s0, s1))
                facing = "right" if way > 0 else "left"
            elif ("push", line, tag) in self.paths and (line, "pushed", tag) not in self.done:
                x0, x1 = self.paths[("push", line, tag)]  # the push shot: it slides; later shots: where it stopped
                self.at[tag] = (x1, facing, op)
                self.done.add((line, "pushed", tag))
            over = self.state.get(tag)
            state = over[0] if over and over[1] == op.state else op.state  # an @item state line wins again
            sw = switches.get(tag)
            if sw:  # an open / close shot starts in the other state
                state = "closed" if sw.to == "open" else "open"
            out.append(ShotItem(id=tag, object=op.object, layer=layer, start_pos=(x0, P["z"]),
                                end_pos=(x1, P["z"]) if x1 != x0 else None, y=self.ys.get(tag, P["y"]), fall=fall, facing=facing, state=state,
                                switch=sw, riders=[c for c, g in self.inside.items() if g == tag],
                                driving=tag == driving))
        for act, c, g in after:  # from the next shot on: held, inside, stepped out
            if act == "pickup":
                self.held[g] = c
            elif act == "enter":
                self.inside[c] = g
            elif act == "exit":
                self.inside.pop(c, None)
            elif act == "sit":
                self.sitting[c] = g
                x, facing, op = self.at[g]  # the engine seats them at the item's seat anchor: is that on the stage?
                o = self._def(op)
                sx = x + (o.anchors["seat"][0] if o and "seat" in o.anchors else 0.0) * (1 if facing == "right" else -1)
                if line is not None and abs(sx) > STAGE_EDGE:
                    self.notes.append((line, f"@do {c}: sit {g}: the seat is at x {sx:.1f}, off the stage (about +-{STAGE_EDGE:g} is "
                                             f"the edge): check {op.object}'s seat anchor (world units from its base, not canvas px)"))
        return out
