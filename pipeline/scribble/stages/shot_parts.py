"""Pieces of the shot planner (shots.plan) that need no planner state: each takes what it reads and returns or
mutates what it is handed. Split out of shots.py so plan() reads as the sequence of steps it is."""

from ..schemas import (Actor, Build, CamShake, Cue, Popup, PopIn, Prop, StageEffect)
from .runner import StageError

FPS = 30
MIN_GAP = 0.8              # actors at least this far apart in x at the start and end of every shot
FAST_SPEED = 0.8           # @cam fast: over the engine's fast push (style.js camera.life.punch.fastSpeed, 0.7)


def line_spans(phrases, tags, starts, ends, field) -> dict[int, list[int]]:
    """story.md line -> [first frame, end frame] of the phrases a directive (tags[...].<field>, whose first item is
    the line number) applies to"""
    spans: dict[int, list[int]] = {}
    for i, p in enumerate(phrases):
        if d := getattr(tags[p.word_start], field):
            span = spans.setdefault(d[0], [starts[i], ends[i]])
            span[0], span[1] = min(span[0], starts[i]), max(span[1], ends[i])
    return spans


def music_cues(phrases, tags, starts) -> list[Cue]:
    """one cue at each narration line where the selected background track changes (audio stretches/loops it)"""
    cues, previous = [], None
    for i, p in enumerate(phrases):
        selected = tags[p.word_start].bg_music
        if selected != previous and (selected is not None or previous is not None):
            cues.append(Cue(frame=starts[i], kind="background_music",
                            track=selected[0] if selected else None,
                            volume=selected[1] if selected else None))
            previous = selected
    return cues


def stage_effects(tags, phrases, shots, total):
    """@fx hit / fire / smoke / sparks / explode / debris / camshake / popup / build / popin: from the first word of the
    line after it. -> (effects, camshakes, popins, popups, builds)"""
    effects, camshakes, popins, popups, builds = [], [], [], [], []
    for w, t in enumerate(tags):
        for line, fx in t.fxs:
            frame = min(round(phrases.words[w].start * FPS), total - 1)
            shot = next(s for s in shots if s.start_frame <= frame < s.end_frame)
            if fx["kind"] == "camshake":
                camshakes.append(CamShake(frame=frame, frames=fx["frames"], intensity=fx["intensity"]))
                continue
            if fx["kind"] == "popup":
                popups.append(Popup(frame=frame, frames=fx["frames"], text=fx["text"], color=fx["color"], pos=fx["pos"]))
                continue
            if fx["kind"] == "build":
                builds.append(Build(set=shot.set, kind=fx["what"], frame=frame, frames=fx["frames"]))
                continue
            if fx["kind"] == "popin":
                if not any(a.cast_id == fx["on"] for a in shot.actors):
                    raise StageError(f"story.md line {line}: @fx popin {fx['on']}: not on stage on the next line ({shot.id})")
                popins.append(PopIn(frame=frame, frames=fx["frames"], on=fx["on"]))
                continue
            want = fx["on"]
            if want and not (any(a.cast_id == want for a in shot.actors) or any(i.id == want for i in shot.items)):
                raise StageError(f"story.md line {line}: @fx {fx['kind']} on {want}: not on stage on the next line (a cast "
                                 f"member or an @item tag in {shot.id})")
            effects.append(StageEffect(kind=fx["kind"], frame=frame, frames=fx["frames"], on=want, at=fx["at"],
                                       y=fx.get("y", 0.0), count=fx.get("count")))
    return effects, camshakes, popins, popups, builds


def apply_cam(cam_here, angle, move, speed, roll, cam_extra, actors, is_twist):
    """@cam: only the parts it gives; the rest keep the planner's (or the twist's) values.
    -> (angle, move, speed, roll); cam_extra (the Camera's extra fields) is filled in place"""
    c = cam_here[1]
    if "angle" in c and not (c["angle"] == "over_shoulder" and len(actors) < 2):  # needs someone's shoulder
        angle = c["angle"]
    move = c.get("move", move)
    if c.get("fast") and move != "hold" and ("move" in c or is_twist):  # fast needs a move (storycheck)
        speed = FAST_SPEED
    if "dutch" in c:  # replaces a twist's roll
        roll, cam_extra["dutch_deg"] = 0.0, c["dutch"]
    cam_extra.update(shake=bool(c.get("shake")), forced=True)
    if "at" in c:  # a free camera: its own position, look-at and field of view
        cam_extra.update(pos=c["at"], target=c["look"], fov=c.get("fov"))
    if "amount" in c:
        cam_extra["amount"] = c["amount"]
    if "zoom" in c:
        cam_extra["fov_to"] = c["zoom"]
    if c.get("vertigo"):
        if move not in ("push_in", "pull_out"):
            raise StageError(f"story.md line {cam_here[0]}: @cam vertigo needs push_in or pull_out (this shot's move is {move})")
        cam_extra["vertigo"] = True
    if "path" in c:
        move = "hold"
        cam_extra["path"] = c["path"]
    return angle, move, speed, roll


def cam_focus(cam_here, here, herd_set, extras, actors, cam_extra):
    """@cam on <who>: the subject the camera looks at (alone / mount too); checks it is on stage in this shot"""
    want = cam_here[1]["on"]
    if not (want in here or want == "world"  # world: the whole map of this set's world (a plain climb when it has none)
            or (want == "herd" and herd_set) or (want == "crowd" and any(e.kind == "crowd" for e in extras))
            or any(ac.cast_id == want for ac in actors)):
        raise StageError(f"story.md line {cam_here[0]}: @cam on {want}: not on stage in this shot (a cast member, an @item tag, herd or crowd)")
    cam_extra["on"] = want
    if cam_here[1].get("alone"):  # only that item is drawn: it has to be an item of this shot
        if want not in here:
            raise StageError(f"story.md line {cam_here[0]}: @cam on {want} alone: {want} is not an @item tag on stage in this shot")
        cam_extra["alone"] = True
    if cam_here[1].get("mount"):  # the camera rides that item: front (looking back at the driver) or behind (down the road)
        if want not in here:
            raise StageError(f"story.md line {cam_here[0]}: @cam on {want} mount: {want} is not an @item tag on stage in this shot")
        cam_extra["mount"] = cam_here[1]["mount"]


def check_prop_needs(actors, actions, by_id, line_no):
    """a prop-exclusive action (CustomAction.requires_prop) needs one of its props in hand"""
    for ac in actors:
        need = getattr((actions or {}).get(ac.action), "requires_prop", None)
        held = ac.props if ac.props is not None else by_id[ac.cast_id].with_look(ac.look).props
        if need and not any(h.kind in need for h in held):
            raise StageError(f"story.md line {line_no}: @do {ac.cast_id}: {ac.action} needs {ac.cast_id} to hold "
                             f"{' or '.join(need)} (holding: {', '.join(h.kind for h in held) or 'nothing'}); "
                             f"add @hold {ac.cast_id}: {need[0]} before it")


def apply_looks(actors, looks, holds, face, by_id, donned, subject, expression, opened, switches):
    """@look / @hold / @face (and a worn @do don) on each actor; donned (cast id -> (item, its look)) is kept across shots"""
    for ac in actors:
        if ac.action == "don" and ac.wear:
            donned[ac.cast_id] = (ac.wear, looks.get(ac.cast_id))
        elif ac.cast_id in donned:  # worn until the cast member's @look changes
            if donned[ac.cast_id][1] == looks.get(ac.cast_id):
                ac.wear = donned[ac.cast_id][0]
            else:
                del donned[ac.cast_id]
        ac.look = looks.get(ac.cast_id)
        if held := holds.get(ac.cast_id):  # @hold: the look's props, with each held hand replaced
            ac.props = [p for p in by_id[ac.cast_id].with_look(ac.look).props if p.hand not in held] + [
                Prop(kind=k, hand=h) for h, k in held.items() if k]
        if face and ac.cast_id in face:  # @face: this face for the whole line, nothing else
            ac.expression, ac.faces = face[ac.cast_id], []
        elif ac.cast_id == subject and ac.expression == expression:
            ac.expression, ac.faces = (opened[-1] if opened else expression), switches


def settle_elevation(actors: list[Actor], elev, elev_new, below, pos, trail):
    """where actors stand after a @do climb: climbers stay up on the trail's top (or foot) in later shots, and a
    newcomer after the climb enters up there, level beside the climber. Updates elev / pos; -> who stays at the foot"""
    for ac in actors:  # a climber stays up on the trail's top (or foot) in the shots after its climb
        if ac.cast_id in elev and ac.cast_id not in elev_new and ac.start_y == 0.0:
            z, ac.start_y = elev[ac.cast_id]
            ac.start_pos = (ac.start_pos[0], z)
            if ac.end_pos:
                ac.end_pos = (ac.end_pos[0], z)
    if not elev:
        below = {ac.cast_id for ac in actors}  # who was on stage before anyone climbed: they stay at the foot
    elif trail:  # a newcomer after the climb enters up there, level beside the climber
        ref = next(iter(elev))
        sgn = 1 if trail.end[0] >= trail.start[0] else -1
        n = 0
        for ac in actors:
            if ac.cast_id not in elev and ac.cast_id not in below and ac.start_y == 0.0 and ref in pos:
                n += 1
                x = round(pos[ref] + sgn * MIN_GAP * n, 3)  # beyond the trail's end: level with the climber, on the top
                fr = min(max((x - trail.start[0]) / (trail.end[0] - trail.start[0]), 0.0), 1.0)
                if trail.steps:
                    fr = (min(int(fr * trail.steps), trail.steps - 1) + 1) / trail.steps  # the top of the step it stands on
                y = round(trail.start[1] + fr * (trail.end[1] - trail.start[1]), 3)
                pos[ac.cast_id] = x
                ac.start_pos, ac.start_y = (x, elev[ref][0]), y
                if ac.end_pos:
                    ac.end_pos = (x, elev[ref][0])
                elev[ac.cast_id] = (elev[ref][0], y)
    elev.update(elev_new)
    elev_new.clear()
    return below
