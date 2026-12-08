"""Steps of the shot planner (shots.plan), each a function of what it reads: plan() calls them in order for every
phrase and shot. The randomness stays in the order plan() always drew it, so a story plans the same as before."""

import random

from ..schemas import Actor, FaceChange, Go
from .runner import StageError
from .shot_actors import _walk_to
from .shot_base import (ACTIONS, ANGLES, BACK_Z, DRIVE_TRAVEL_SPEED, ESTABLISHING, EXPRESSIONS, FPS, MOVE_FAMILY, MOVE_SPEED,
                        MOVES, NEAR_Z, ORBIT_ANGLES, PRONOUNS, SPEED, TRAVEL_Z, action_word, token)
from .shot_extras import crowd_extras, herd_extras, runner_extras
from .shot_layout import _free, depth_lanes, place, split_rows


def frame_starts(phrases, total) -> tuple[list[int], list[int]]:
    """(first frame, end frame) of each phrase: strictly increasing so every phrase keeps >= 1 frame"""
    starts = []
    for i, p in enumerate(phrases):
        starts.append(0 if i == 0 else max(round(p.start * FPS), starts[-1] + 1))
    if starts[-1] >= total:
        raise StageError("phrases are too close together to give each one a frame")
    return starts, starts[1:] + [total]


def check_words(words, heard) -> None:
    """story.md and phrases.json must hold the same words"""
    if words != heard:
        i = next((i for i, (a, b) in enumerate(zip(words, heard)) if a != b), min(len(words), len(heard)))
        at = lambda ws: repr(ws[i]) if i < len(ws) else "(end)"
        raise StageError(f"story.md and phrases.json differ at word {i + 1}: story {at(words)}, phrases {at(heard)} "
                         f"({len(words)} vs {len(heard)} words). Re-run prep and timing after editing story.md.")


def cast_name_map(cast) -> dict[str, str]:
    """spoken name -> cast id (ids and names, and the plural of an id: "the runners" -> runner)"""
    names: dict[str, str] = {}
    for c in cast:
        names.setdefault(token(c.name), c.id)
        names[token(c.id)] = c.id
        names.setdefault(token(c.id) + "s", c.id)
    return names


def scene_rows(phrases, tags, names, heard) -> dict:
    """scenes: runs of phrases on one set with one @cast. Each scene's rows (front, back) are fixed for all its shots.
    -> phrase index -> split_rows(...)"""
    rows, scene, featured, key = {}, [], set(), None
    for i, p in enumerate(phrases + [None]):
        t = tags[p.word_start] if p else None
        if scene and (p is None or (t.set, t.cast) != key):
            for j in scene:
                rows[j] = split_rows(key[1], featured)
            scene, featured = [], set()
        if p is None:
            break
        key = (t.set, t.cast)
        scene.append(i)
        featured |= {names[w] for w in (token(x) for x in heard[p.word_start:p.word_end + 1]) if names.get(w) in key[1]}
        if t.do:  # @do: everyone named in it, actors and targets
            featured |= {w for c in t.do[1] for w in c.who + ((c.target,) if c.target else ()) if w in key[1]}
    return rows


def settle_positions(spacers, rides, prev_rides, prev_cast, pos, elev, placed, halves, home) -> None:
    """actors on stage last shot stay put; newcomers (start, set change, @cast change) and returners take the
    free spot nearest their even-spread one, clear of everyone already placed (_free: by body width). pos and placed
    are updated in place; a rider rides at its mount's spot"""
    try:
        # a rider who just got off steps down last, beside its mount (the mount keeps its spot)
        off = {r for r, m in prev_rides.items() if r not in rides and r in pos}
        for cid in sorted(spacers, key=lambda c: (c in off, c not in prev_cast or c not in pos)):
            if cid in off or cid not in pos or cid not in prev_cast or (cid not in elev and not _free(pos[cid], placed, halves[cid])):
                pos[cid] = place(pos[cid] if cid in off else home[cid], placed, halves[cid])
            placed.append((pos[cid], halves[cid]))
    except StageError:  # where earlier moves left people splits the free room into gaps too small for a
        pos.update(home)  # newcomer: everyone takes their even-spread spot (fits up to MAX_ON_STAGE)
    for r, m in rides.items():
        pos[r] = pos[m]


def phrase_focus(p, tags, heard, names, cast, subject, sitting, inside, said, outdoor, set_, moods, puncts):
    """who the phrase is about and what they do: -> (twist, words, mentioned, subject, action, speaker, @go, talk,
    mood, expression)"""
    t = tags[p.word_start]
    twist = any(x.twist for x in tags[p.word_start:p.word_end + 1])
    pw = [token(w) for w in heard[p.word_start:p.word_end + 1]]
    mentioned = next((names[w] for w in pw if names.get(w) in cast), None)
    subject = mentioned or (subject if subject in cast else cast[0])
    action = action_word(pw)
    if action and (subject in sitting or subject in inside):
        action = None  # seated on or inside an item: a walk word in the line moves nobody
    if t.to:
        action = None  # @to moves its people itself: no keyword walk or travel shot on its line
    if action in MOVE_SPEED and not mentioned and not PRONOUNS.intersection(pw):
        action = None  # "the saucer came back": a walk word moves only a character the phrase names (or a pronoun)
    sp = said.get(t.line)
    if sp in cast:  # a cast line: its speaker is the subject and talks (its words are no stage directions)
        subject, action = sp, None
    go = t.go
    if go and set_ not in outdoor:
        raise StageError(f"story.md line {go[0]}: @go: {set_} is not an outdoor set (the cast walks between outdoor places)")
    if go and not go[3]:  # the cast walks in place while the map slides past (a travel shot that faces right)
        action = action if action in MOVE_SPEED else "walk"
    talk = "talk" if not said or sp in cast else "idle"  # a story with cast lines: the narrator moves no mouth
    mood = moods[p.word_start] if p.word_start < len(moods) else None
    expression = mood or next((EXPRESSIONS[w] for w in pw if w in EXPRESSIONS), None) or (
        puncts[p.word_start] if p.word_start < len(puncts) else None) or "neutral"
    mood = mood or (expression if expression != "neutral" else None)  # _actors gives the subject this face
    return twist, pw, mentioned, subject, action, sp, go, talk, mood, expression


def pick_camera(rng, set_, prev_set, prev_angle, prev_move, sitters):
    """the planner's own angle, move, speed and roll for a shot (@cam and a twist override parts of it later)"""
    angle = rng.choice([x for x in ANGLES if x != prev_angle])
    if set_ != prev_set:  # first shot of the part or of a new set: establish it
        angle = ESTABLISHING if prev_angle != ESTABLISHING else next(x for x in ANGLES if x != prev_angle)
    if angle == "low" and sitters:  # a low camera loses a seated actor behind the seat
        angle = next(x for x in ("medium", "close", "wide") if x != prev_angle)
    move, speed, roll = rng.choice(MOVES), round(rng.uniform(*SPEED), 3), 0.0
    if move.startswith("truck") and angle in ORBIT_ANGLES:  # a sideways drift on a subject shot arcs around them instead
        move = move.replace("truck", "orbit")  # (no extra randomness: same plan otherwise; @cam below still wins)
    if move.startswith("crane") and angle in ("close", "low") and sitters:  # a crane on a seated subject slides down off them to the empty seat
        move = "push_in"
    if MOVE_FAMILY.get(move) == MOVE_FAMILY.get(prev_move) and prev_move:  # never the same kind of move twice running
        move = next(m for m in MOVES if MOVE_FAMILY[m] != MOVE_FAMILY[prev_move])
        if move.startswith("truck") and angle in ORBIT_ANGLES:
            move = move.replace("truck", "orbit")
    return angle, move, speed, roll


def travel_setup(set_, outdoor, moves, inside, spacers, line, stage, go, action, do, travel_run, prev_set, sid, seed, cast):
    """is this a travel shot (the world scrolls past actors running in place), and how: -> (driven @do, travel,
    travel speed, direction, per-actor z stagger, travel_run). A driven item turns its riders (stage.at is updated)"""
    tdir, zs = 0, None
    # "@do <item>: drive left" with riders inside, outdoors: a travel shot, the item keeps pace with the camera
    driven = next((m for m in moves if m.action == "drive" and m.who[0] in inside.values()), None) if set_ in outdoor else None
    if driven and spacers:
        raise StageError(f"story.md line {line}: @do: {driven.who[0]} drives off with "
                         f"{', '.join(inside)} inside, but {', '.join(spacers)} stand outside it (get in with "
                         f"\"enter {driven.who[0]}\" or leave the cast first)")
    if driven:  # riders sit facing the way it drives (stage.seat reads the item's facing)
        x_, _, op_ = stage.at[driven.who[0]]
        stage.at[driven.who[0]] = (x_, driven.target, op_)
    travel = set_ in outdoor and (bool(driven) or bool(go and not go[3]) or (action in MOVE_SPEED and not do))
    tspeed = DRIVE_TRAVEL_SPEED if driven else MOVE_SPEED.get(action)
    if travel:  # direction and z stagger seeded once per run of travel shots, so the run keeps them
        if travel_run is None or set_ != prev_set:
            travel_run = sid
        tdir = 1 if go and not go[3] else (1 if driven.target == "right" else -1) if driven else random.Random(f"{seed}:travel:{travel_run}").choice((-1, 1))
        zs = {c: round(random.Random(f"{seed}:travel:{travel_run}:{c}").uniform(-TRAVEL_Z, TRAVEL_Z), 2) for c in cast}
    else:
        travel_run = None
    return driven, travel, tspeed, tdir, zs, travel_run


def lane_and_back_row(actors, spacers, travel, back, do, subject, back_pos):
    """depth: each actor stands in its lane (a targeted @do shares one lane so contact lines up), unless a back row
    gives the depth; the back row itself: idle, looking at the subject (not in travel shots: the world scrolls past)"""
    if not travel:
        # big scene: near / middle alternate in the front row (the back row is far); else the usual lanes
        lane = {c: (NEAR_Z if i % 2 == 0 else 0.0) for i, c in enumerate(spacers)} if back else depth_lanes(spacers)
        tied = [c for cl in do[1] if cl.target for c in (*cl.who, cl.target) if c in lane] if do else []
        for ac in actors:
            if ac.cast_id in lane and ac.start_pos[1] == 0.0:
                z = lane[tied[0]] if ac.cast_id in tied else lane[ac.cast_id]
                ac.start_pos = (ac.start_pos[0], z)
                if ac.end_pos:
                    ac.end_pos = (ac.end_pos[0], z)
    if back and not travel:
        sx = next(ac.start_pos[0] for ac in actors if ac.cast_id == subject)
        actors = list(actors) + [
            Actor(cast_id=c, action="idle", start_pos=(back_pos[c], BACK_Z), expression="neutral",
                  facing="camera" if back_pos[c] == sx else "left" if sx < back_pos[c] else "right")
            for c in back]
    return actors


def shot_extras(t, seed, sid, set_, seconds, actors, way, tspeed, travel, outdoor, widths, cast, go):
    """crowd, runners and herd extras of a shot (no crowd in a travel shot: the world scrolls past and a standing
    crowd would seem to keep pace) -> (extras, herd extras)"""
    indoor = set_ not in outdoor
    groups = list(t.crowd.items())
    herd_set = herd_extras(t.herds, seed, sid, set_, seconds, actors, way, tspeed if travel else 0.0,
                           indoor, widths or {}, cast, bool(go and not go[3]))
    extras = ([e for gi, (group, spec) in enumerate(groups)
               for e in crowd_extras(group, spec, seed, set_, indoor, gi, len(groups),
                                     t.crowd_wardrobe.get(group))] if t.crowd and not travel else []) + runner_extras(
        t.runners, seed, sid, seconds, actors, way, tspeed if travel else 0.0, indoor) + herd_set
    return extras, herd_set


def face_switches(words, moods, p, s0, s1):
    """a mood word later in the phrase switches the subject's face on that word (a phrase split into several shots:
    a later shot opens with the face switched to before it) -> (faces the shot opens with, FaceChanges inside it)"""
    turns = [(round(words[j].start * FPS), moods[j]) for j in range(p.word_start + 1, p.word_end + 1)
             if j < len(moods) and moods[j] and moods[j] != moods[j - 1]]
    return [e for f, e in turns if f <= s0], [FaceChange(frame=f, expression=e) for f, e in turns if s0 < f < s1]


def note_keyword_walk(notes, walk_note, actors, subject, action, mentioned, line_no, travel, do, heard, p):
    """a walk word that starts a walk nobody asked for: a note (once per line) on how to stop it"""
    moved = next((ac for ac in actors if ac.cast_id == subject and ac.action in MOVE_SPEED), None)
    if notes is not None and action in MOVE_SPEED and not mentioned and line_no not in walk_note and (travel or moved) and not (
            do and subject in {w for c in do[1] for w in c.who}):
        word = next(w for w in heard[p.word_start:p.word_end + 1] if ACTIONS.get(token(w)) == action)
        walk_note.add(line_no)
        notes.append((line_no, f"'{word.strip('.,!?;:')}' starts a {'travel shot' if travel else action} for "
                               f"{subject}; add @do {subject}: idle to stop it"))


def pin_actors(actors, at, to, elev, pos, to_from, to_span, s0, s1, do) -> None:
    """@at: this spot for the whole line (and from then on: pos), the planner's own for the rest; @to: walk there"""
    for ac in actors:
        if (pin := (at or {}).get(ac.cast_id)) and ac.cast_id not in elev:
            dx = pin[0] - ac.start_pos[0]
            ac.start_pos = (pin[0], pin[1])
            if ac.end_pos:  # a walk keeps its length, from the pinned spot
                ac.end_pos = (round(ac.end_pos[0] + dx, 3), pin[1])
            if pin[2]:
                ac.facing, ac.back = ("camera", True) if pin[2] == "away" else (pin[2], False)  # away: seen from behind
            if len(pin) > 3:  # @at ... y / scale / rot
                ac.scale, ac.rot_y_deg = pin[3].get("scale", 1.0), pin[3].get("rot", 0.0)
                if "y" in pin[3]:
                    ac.start_y, ac.end_y = pin[3]["y"], None
            pos[ac.cast_id] = pin[0]
        if (tg := to) and (tp := tg[1].get(ac.cast_id)) and ac.cast_id not in elev:
            _walk_to(ac, tg[0], tp, to_from, to_span[tg[0]], s0, s1, do, pos)


def aim_camera(items, prev_items, here, actors, subject, herd_set, travel, n_shots, angle, prev_angle, cam_extra):
    """object of attention: the planner cuts away from the speaker to a new World Item, the herd, or the listener.
    -> the angle; cam_extra gets "on" """
    changed = [tag for tag, op in items.items() if prev_items.get(tag) != (op.object, op.state)
               and tag in here and here[tag].layer in ("stage", "mid") and not here[tag].end_pos]
    listener = next((ac.cast_id for ac in actors if ac.cast_id != subject), None) if len(actors) > 1 else None
    aim = None
    if changed:  # a new or changed World Item: its reveal
        aim = (changed[0], ("macro", "medium"))
    elif herd_set and not travel and n_shots % 3 == 1:  # the herd is the story: look up at it
        aim = ("herd", ("low", "medium"))
    elif listener and angle != "wide" and n_shots % 3 == 2:  # cut to the one being spoken to
        aim = (listener, ("medium", "close"))
    if aim:
        on_, cands = aim
        angle = next(a for a in (*cands, "close", "high") if a != prev_angle)
        cam_extra["on"] = on_
    return angle


def go_object(go, go_span, s0, s1):
    """@go: this shot's share of the line's walk"""
    if not go:
        return None
    span0, span1 = go_span[go[0]]
    return Go(to=go[1], route=go[2], p0=round((s0 - span0) / (span1 - span0), 4), p1=round((s1 - span0) / (span1 - span0), 4), army=go[4])
