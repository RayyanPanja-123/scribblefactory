"""shots: story.md directives + phrases.json + series cast -> story.json. Rule-based and seeded, no AI.

Each phrase gets a shot starting at its first word (pauses stay with the earlier shot); shots over
MAX_SHOT_FRAMES (45: a cut at least every 1.5 s) split into near-equal parts cut on words (beat_cuts). Directive state (@set, @cast, @dogs, @do, !!) is read at a phrase's first
word. @do overrides the named actors for every shot of the one line after it.
The output must pass the validator, otherwise nothing is written.
"""

import math
import random
from pathlib import Path
from ..io import (LIBRARY_FILES, atomic_write_json, library_of, load_part, load_series, cast_body_problems, creature_bodies, creature_halves, creature_wardrobe, custom_actions,
                  custom_moves,
                  outdoor_sets,
                  prop_kinds, set_kinds, set_trails, set_weather, wardrobe_slots,
                  unknown_cast_props, world_object_kinds)
from ..schemas import (Speech, FRAME_SIZE, BUILTIN_CREATURES, BUILTIN_SETS, HAND_RIGS, Actor, FaceChange, Camera, Cue, EndCard, PhrasesModel, SeriesModel,
                       Shot, Mob, ShotTransition, StoryModel, Strike, Travel, Go)
from ..validate import (OUTDOOR_SETS, end_frame, validate)
from .prep import (ITEM_MOVES, speakers)
from ..directives import canon
from ..autodirect import autodirect
from ..schemas import ACTIONS as BUILTIN_ACTIONS
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from .validate import load_model
from .shot_actors import _actors, _apply_do, _chasers, _dogs, _seat_riders, _walk_to
from .shot_base import (ACTIONS, ANGLES, BACK_Z, DEFAULT_CAST_SIZE, DRIVE_TRAVEL_SPEED, END_TEXT, ESTABLISHING, EXPRESSIONS, HUMAN_HALF, MOVES, MOVE_FAMILY, MOVE_SPEED, ORBIT_ANGLES, PRONOUNS, SPEED, TRAVEL_Z, TWIST_ROLL, action_word, seed_for, token)
from .shot_extras import crowd_extras, herd_extras, runner_extras
from .shot_items import ItemStage
from .shot_layout import (_free, back_spots, beat_cuts, depth_lanes, place, split_rows, spread)
from .shot_tags import line_moods, punct_faces, tag_words
# re-exports: everything shots.py used to define (storycheck, the tests and the other stages import these from here)
from .shot_actors import (  # noqa: F401
    _climb,
    _group_move,
    dog_variant,
)
from .shot_base import (  # noqa: F401
    ACTION_FACE,
    ACT_ROOM,
    APPROACH,
    APPROACH_SHARE,
    BEAT_SNAP,
    BOUNDS,
    CHASE_CLOSE,
    CHASE_GAP,
    CHASE_JITTER,
    CHASE_MARGIN,
    CHASE_STEP,
    CROWD_BACK,
    CROWD_DEFAULT,
    CROWD_FRONT,
    CROWD_GAP,
    CROWD_MAX,
    CROWD_ONE_ROW,
    CROWD_W,
    DEFAULT_SET,
    DEPTH_LANES,
    DEPTH_MIN_CAST,
    DIRECTIONS,
    DOG_CLOSE,
    DOG_EDGE_GAP,
    DOG_EDGE_X,
    DOG_GAP,
    DOG_STEP,
    DOG_VARIANTS,
    DOG_Z,
    FLY_SPEED,
    GROUP_SPEED,
    HERD_FALLBACK,
    HERD_GAP,
    HERD_SPEED,
    HERD_Z,
    HOLD_GAP,
    INDOOR_BACK,
    ITEM_BODY,
    ITEM_BOUNDS,
    ITEM_FILL,
    ITEM_PLACE,
    ITEM_SPOT,
    MAX_CAST,
    MAX_DOGS,
    MAX_ON_STAGE,
    MAX_RUNNERS,
    MIN_PIECE,
    MIN_SPEED,
    NEEDS_HANDS,
    PUNCT_FACES,
    PUSH_D,
    REACH_TOL,
    RUNNER_GAP,
    RUNNER_SPEED,
    RUNNER_Z,
    RUN_MAX,
    STADIUM_FRONT,
    STAGE_X,
    WALK_MAX,
    WALK_MIN,
)
from .shot_extras import (  # noqa: F401
    _clear,
    _runner_spot,
    parse_crowd,
    parse_crowd_look,
    parse_crowd_weapon,
)
from .shot_layout import (  # noqa: F401
    fit_move,
)
from .shot_tags import (  # noqa: F401
    Tag,
    auto_stage,
)
# the imports the old shots module exposed (other modules read them off shots)
import re  # noqa: F401
import zlib  # noqa: F401
from typing import (NamedTuple)  # noqa: F401
from ..schemas import (ITEM_ACTIONS, ITEM_ASPECT, BUILTIN_WARDROBE, Prop, Top, Headwear, Legwear, actions_with, Animal, Extra, ItemSwitch, ShotItem, StageEffect, CamShake)  # noqa: F401
from ..validate import (CROWD_Z, DOG_RUN_SPEED, MAX_SHOT_FRAMES, MOODS, RUN_SPEED, SPEEDS, custom_speeds)  # noqa: F401
from .prep import (FX_STAGE, parse_stage_fx, parse_transition, parse_flow, item_state_ok, parse_item, parse_cam, parse_at, parse_go, FX_LIGHTNING, FX_MODES, MARKER_RE, clean_markdown, mark_directives, parse_do, parse_chase, chase, parse_herd, parse_mob, herd, HERD_ACTIONS, parse_face, parse_hold, parse_lightning, parse_look, parse_mood, parse_ride, parse_weather, ride, RIDE_ACTIONS)  # noqa: F401
from .. import (background_music)  # noqa: F401


INPUTS = ["story.md", "phrases.json", "../series.json", *(f"../../{f}" for f in LIBRARY_FILES)]


OUTPUTS = ["story.json"]


def plan(md: str, phrases: PhrasesModel, series: SeriesModel, part_number: int, props=(),
         outdoor=OUTDOOR_SETS, bodies=BUILTIN_CREATURES, actions=(), weather_of=None, wardrobe=None,
         widths=None, objects=None, notes=None, trails=None, set_ids=tuple(BUILTIN_SETS)) -> StoryModel:
    """bodies: creature id -> (rig, has a stump), io.creature_bodies (built-ins + library/creatures.json).
    actions: the library's custom actions (io.custom_actions), which @do may ask for. weather_of: custom set id ->
    its default_weather (io.set_weather). widths: creature id -> half width in world units (io.creature_halves; none:
    every body spaces like a stickman). objects: World Item id -> WorldObject (io.world_object_kinds), for @item.
    notes: a list that gets (story.md line, message) warnings the plan can't fix (an item too far to walk to)"""
    if not series.cast:
        raise StageError("series.json has no cast: add some with cast-add")
    ids = [c.id for c in series.cast]
    md = autodirect(md, {token(c.name): c.id for c in series.cast} | {token(c.id): c.id for c in series.cast},
                    {*BUILTIN_ACTIONS, *(k for k, v in (actions or {}).items() if not v.requires_prop)})
    handless = {c.id: f"a {bodies[c.body][0]}" for c in series.cast
                if c.body in bodies and bodies[c.body][0] not in HAND_RIGS}
    by_id = {c.id: c for c in series.cast}
    cast_names = {token(c.name): c.id for c in series.cast} | {token(c.id): c.id for c in series.cast}
    halves = {c.id: max(HUMAN_HALF, (widths or {}).get(c.body, 0.0)) for c in series.cast}
    words, tags = tag_words(md, ids, ids[:DEFAULT_CAST_SIZE], props, {c.id: list(c.looks) for c in series.cast}, actions,
                            weather_of, wardrobe, creature_wardrobe(series.cast, bodies), handless, objects, bodies,
                            cast_names, set_ids)
    heard = [w.text for w in phrases.words]
    moods = line_moods(md, words)
    puncts = punct_faces(md, words, tags)
    if words != heard:
        i = next((i for i, (a, b) in enumerate(zip(words, heard)) if a != b), min(len(words), len(heard)))
        at = lambda ws: repr(ws[i]) if i < len(ws) else "(end)"
        raise StageError(f"story.md and phrases.json differ at word {i + 1}: story {at(words)}, phrases {at(heard)} "
                         f"({len(words)} vs {len(heard)} words). Re-run prep and timing after editing story.md.")

    seed = seed_for(series.slug, part_number)
    rng = random.Random(seed)
    total = end_frame(phrases, FPS)
    end_card = EndCard(start_frame=total, text=END_TEXT)  # every part: finish appends the silent end screen after it
    starts = []
    for i, p in enumerate(phrases.phrases):  # strictly increasing so every phrase keeps >= 1 frame
        starts.append(0 if i == 0 else max(round(p.start * FPS), starts[-1] + 1))
    if starts[-1] >= total:
        raise StageError("phrases are too close together to give each one a frame")
    ends = starts[1:] + [total]
    do_span = line_spans(phrases.phrases, tags, starts, ends, "do")  # @do story.md line -> [first frame, end frame] of the line it applies to
    to_span = line_spans(phrases.phrases, tags, starts, ends, "to")  # @to story.md line -> [first frame, end frame] of the line it applies to
    go_span = line_spans(phrases.phrases, tags, starts, ends, "go")  # @go: likewise
    to_from: dict = {}  # (@to line, cast id) -> where it starts: the same for every shot of the line
    names = {}
    for c in series.cast:
        names.setdefault(token(c.name), c.id)
        names[token(c.id)] = c.id
        names.setdefault(token(c.id) + "s", c.id)  # plural: "the runners" -> runner

    # scenes: runs of phrases on one set with one @cast. Each scene's rows are fixed for all its shots.
    rows, scene, featured, key = {}, [], set(), None
    for i, p in enumerate(phrases.phrases + [None]):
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

    shots, cues = [], [Cue(frame=0, kind="music_start")]
    prev_angle = prev_set = subject = cam_used = prev_move = trans_used = None
    prev_items: dict = {}  # tag -> (object, state) at the previous shot: a change is a reveal the camera cuts to
    said, prev_sp, prev_group, prev_line = speakers(md), None, False, None  # cast lines ("kai: line"): their speaker talks, a narrator line nobody
    back_pos: dict[str, float] = {}  # back row of the current scene (a scene's first shot places it)
    scene_key = None
    prev_cast, travel_run = (), None  # travel_run: first shot id of the current run of travel shots on one set
    pos: dict[str, float] = {}  # where each actor stands now; reset on a set change
    prev_rides: dict[str, str] = {}  # @ride pairs on stage in the last shot's phrase
    elev: dict = {}      # cast id -> (z, y) where a @do climb left it: it stands there until the set changes
    below: set = set()   # cast on stage before the first climb of the scene
    elev_new: dict = {}  # climbs planned in the shot being built: they start from the trail, not from elev
    donned: dict = {}  # cast id -> (wardrobe item it put on (@do don), its @look then): worn from then on while the look holds
    fallen: set = set()  # (@do line, cast id) that already collapsed
    stage = ItemStage(objects)  # @item cards: where they stand, who holds or sits in them; reset by a set change
    walk_dir: dict = {}  # (story.md line, cast id) -> the way a walk on that line goes: its shots never turn back
    walk_note: set = set()  # story.md lines already noted for a keyword walk
    for i, p in enumerate(phrases.phrases):
        t = tags[p.word_start]
        set_, cast, dogs, do, crowd, crowd_wardrobe, runners, looks, holds, weather, face = (
            t.set, t.cast, t.dogs, t.do, t.crowd, t.crowd_wardrobe, t.runners, t.looks, t.holds, t.weather, t.face)
        if (set_, cast) != scene_key:
            scene_key, back_pos = (set_, cast), {}
        cast, back = rows[i]  # from here on, cast is the front row
        if set_ != prev_set:
            pos = {}
            elev.clear()
            stage.reset()
        moves = [c for c in do[1] if c.action in ITEM_MOVES] if do else []
        if moves:  # item paths are the items' own; the cast's @do is what is left of the line
            rest = tuple(c for c in do[1] if c.action not in ITEM_MOVES)
            do = (do[0], rest) if rest else None
        # @ride: a rider whose mount is on stage with it is part of the mount's spot (one wider actor)
        rides = {r: m for r, m in t.rides.items() if r in cast and m in cast}
        inside = stage.riders_on(t.items, cast)  # cast inside an item (enter): seated there, not spaced on stage
        sitters = stage.sitters_on(t.items, cast)  # cast sitting on an item from an earlier line: likewise
        spacers = tuple(c for c in cast if c not in rides and c not in inside and c not in sitters)
        home, placed = spread(spacers), stage.obstacles(t.items)
        # actors on stage last shot stay put; newcomers (start, set change, @cast change) and returners take the
        # free spot nearest their even-spread one, clear of everyone already placed (_free: by body width)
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
        prev_rides = rides
        if back and not back_pos:
            back_pos = back_spots(back, [pos[c] for c in cast])
        prev_cast = cast
        twist = any(x.twist for x in tags[p.word_start:p.word_end + 1])
        pw = [token(w) for w in heard[p.word_start:p.word_end + 1]]
        mentioned = next((names[w] for w in pw if names.get(w) in cast), None)
        subject = mentioned or (subject if subject in cast else cast[0])
        action = action_word(pw)
        if action and (subject in stage.sitting or subject in inside):
            action = None  # seated on or inside an item: a walk word in the line moves nobody
        if tags[p.word_start].to:
            action = None  # @to moves its people itself: no keyword walk or travel shot on its line
        if action in MOVE_SPEED and not mentioned and not PRONOUNS.intersection(pw):
            action = None  # "the saucer came back": a walk word moves only a character the phrase names (or a pronoun)
        sp = said.get(tags[p.word_start].line)
        if sp in cast:  # a cast line: its speaker is the subject and talks (its words are no stage directions)
            subject, action = sp, None
        go = tags[p.word_start].go
        if go and set_ not in outdoor:
            raise StageError(f"story.md line {go[0]}: @go: {set_} is not an outdoor set (the cast walks between outdoor places)")
        if go and not go[3]:  # the cast walks in place while the map slides past (a travel shot that faces right)
            action = action if action in MOVE_SPEED else "walk"
        talk = "talk" if not said or sp in cast else "idle"  # a story with cast lines: the narrator moves no mouth
        mood = moods[p.word_start] if p.word_start < len(moods) else None
        expression = mood or next((EXPRESSIONS[w] for w in pw if w in EXPRESSIONS), None) or (
            puncts[p.word_start] if p.word_start < len(puncts) else None) or "neutral"
        mood = mood or (expression if expression != "neutral" else None)  # _actors gives the subject this face
        a, b = starts[i], ends[i]
        cuts = beat_cuts(a, b, [round(phrases.words[j].start * FPS) for j in range(p.word_start, p.word_end + 1)])
        parts = len(cuts) - 1
        for k in range(parts):
            s0, s1 = cuts[k], cuts[k + 1]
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
            is_twist = twist and k == 0
            # @cam: the line's first shot only, drawn after the planner's own choices (same randomness either way)
            cam_here = tags[p.word_start].cam if k == 0 else None
            trans_here = tags[p.word_start].transition if k == 0 else None
            if trans_here and trans_here[0] == trans_used:
                trans_here = None  # a later phrase of the same line
            if trans_here and not shots:
                raise StageError(f"story.md line {trans_here[0]}: @transition: there is no shot before the first one to cut from")
            if cam_here and cam_here[0] == cam_used:
                cam_here = None  # a later phrase of the same line
            if is_twist:
                move = "push_in"
                roll = round(rng.uniform(*TWIST_ROLL), 2) * rng.choice((-1, 1))
                cues += [Cue(frame=s0, kind="music_stop"), Cue(frame=s0, kind="low_hit")]
            group = k == 0 and sp in cast and set_ == prev_set and not is_twist and (  # a new voice, or the rest of a line
                prev_sp not in (None, sp) or (prev_group and prev_line == tags[p.word_start].line))
            if group:  # a back-and-forth between the cast: one held wide shot (it frames everyone), no cut per voice
                angle, move = "wide", "hold"
            if prev_set is not None and set_ != prev_set or (trans_here and trans_here[1]["kind"] == "whip"):
                cues.append(Cue(frame=s0, kind="whoosh"))  # a set change's wipe, or a whip pan
            sid, tdir, zs = f"s{len(shots) + 1:02d}", 0, None
            # "@do <item>: drive left" with riders inside, outdoors: a travel shot, the item keeps pace with the camera
            driven = next((m for m in moves if m.action == "drive" and m.who[0] in inside.values()), None) if set_ in outdoor else None
            if driven and spacers:
                raise StageError(f"story.md line {tags[p.word_start].line}: @do: {driven.who[0]} drives off with "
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
                zs = {c: round(random.Random(f"{seed}:travel:{travel_run}:{c}").uniform(-TRAVEL_Z, TRAVEL_Z), 2)
                      for c in cast}
            else:
                travel_run = None
            seconds = (s1 - s0) / FPS
            # a mounted subject: the mount does the moving, the rider the talking / gesturing (_seat_riders)
            actors = _actors(spacers, pos, rides.get(subject, subject), pw, seconds, tdir, zs, mood, halves,
                             walk_dir, tags[p.word_start].line, action or talk)
            actors = _seat_riders(actors, rides, pos, subject, action if talk == "talk" else (action or "idle"))
            actors = stage.seat(actors, inside, t.items, do, pos, placed, sitters)
            if do:
                actors = _apply_do(do[1], do[0], spacers + tuple(inside) + tuple(sitters), pos, actors, seconds, fallen,
                                   handless, actions, halves, walk_dir, (trails or {}).get(set_), elev_new)
                actors = _seat_riders(actors, rides, pos)
                if any(ac.action == "give" for ac in actors):  # a hand-over needs both people in frame: wide
                    angle = "wide" if prev_angle != "wide" else "medium"  # fits everyone; medium: the pair (engine)
            if t.chases:
                actors = _chasers(actors, t.chases, spacers, {w for c in do[1] for w in c.who} if do else (), pos,
                                  tdir if travel else 0, tspeed if travel else 0.0, seconds, halves, seed, sid)
            if not travel and not back:  # (a crowded scene's back row is its depth) depth: each actor stands in its lane; a targeted @do (attack, give...) shares one lane so contact lines up
                lane = depth_lanes(spacers)
                tied = [c for cl in do[1] for c in (*cl.who, cl.target) if c in lane] if do else []
                for ac in actors:
                    if ac.cast_id in lane and ac.start_pos[1] == 0.0:
                        z = lane[tied[0]] if ac.cast_id in tied else lane[ac.cast_id]
                        ac.start_pos = (ac.start_pos[0], z)
                        if ac.end_pos:
                            ac.end_pos = (ac.end_pos[0], z)
            if back and not travel:  # the back row: idle, looking at the subject (not in travel shots:
                sx = next(ac.start_pos[0] for ac in actors if ac.cast_id == subject)  # the world scrolls past them)
                actors = list(actors) + [
                    Actor(cast_id=c, action="idle", start_pos=(back_pos[c], BACK_Z), expression="neutral",
                          facing="camera" if back_pos[c] == sx else "left" if sx < back_pos[c] else "right")
                    for c in back]
            xs = [x for ac in actors for x in (ac.start_pos[0], (ac.end_pos or ac.start_pos)[0])]
            way = (1 if actors[0].facing == "right" else -1) if travel else 0
            animals, bark = _dogs(dogs, xs, way, s0, s1, seed, sid, tspeed if travel else None)
            # no crowd in a travel shot: the world scrolls past and a standing crowd would seem to keep pace
            groups = list(crowd.items())
            herd_set = herd_extras(t.herds, seed, sid, set_, seconds, actors, way, tspeed if travel else 0.0,
                                   set_ not in outdoor, widths or {}, series.cast, bool(go and not go[3]))
            extras = ([e for gi, (group, spec) in enumerate(groups)
                       for e in crowd_extras(group, spec, seed, set_, set_ not in outdoor, gi, len(groups),
                                             crowd_wardrobe.get(group))] if crowd and not travel else []) + runner_extras(
                runners, seed, sid, seconds, actors, way, tspeed if travel else 0.0, set_ not in outdoor) + herd_set
            if bark:
                cues.append(bark)
            # a mood word later in the phrase switches the subject's face on that word (a phrase split into several
            # shots: a later shot opens with the face switched to before it)
            turns = [(round(phrases.words[j].start * FPS), moods[j]) for j in range(p.word_start + 1, p.word_end + 1)
                     if j < len(moods) and moods[j] and moods[j] != moods[j - 1]]
            opened = [e for f, e in turns if f <= s0]
            switches = [FaceChange(frame=f, expression=e) for f, e in turns if s0 < f < s1]
            below = settle_elevation(actors, elev, elev_new, below, pos, (trails or {}).get(set_))
            apply_looks(actors, looks, holds, face, by_id, donned, subject, expression, opened, switches)
            cam_extra = {"forced": True} if group else {}  # a held, repeated wide: meant
            if cam_here:  # only the parts @cam gives; the rest keep the planner's (or the twist's) values
                cam_used = cam_here[0]
                angle, move, speed, roll = apply_cam(cam_here, angle, move, speed, roll, cam_extra, actors, is_twist)
            line_no = tags[p.word_start].line
            check_prop_needs(actors, actions, by_id, line_no)
            moved = next((ac for ac in actors if ac.cast_id == subject and ac.action in MOVE_SPEED), None)
            if notes is not None and action in MOVE_SPEED and not mentioned and line_no not in walk_note and (travel or moved) and not (
                    do and subject in {w for c in do[1] for w in c.who}):
                word = next(w for w in heard[p.word_start:p.word_end + 1] if ACTIONS.get(token(w)) == action)
                walk_note.add(line_no)
                notes.append((line_no, f"'{word.strip('.,!?;:')}' starts a {'travel shot' if travel else action} for "
                                       f"{subject}; add @do {subject}: idle to stop it"))
            for ac in actors:  # @at: this spot for the whole line (and from then on: pos), the planner's own for the rest
                if (pin := (tags[p.word_start].at or {}).get(ac.cast_id)) and ac.cast_id not in elev:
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
                if (tg := tags[p.word_start].to) and (tp := tg[1].get(ac.cast_id)) and ac.cast_id not in elev:
                    _walk_to(ac, tg[0], tp, to_from, to_span[tg[0]], s0, s1, do, pos)
            if said:  # the engine frames the first actor that is not idle, else the first: on a narrator line
                actors = sorted(actors, key=lambda ac: ac.cast_id != subject)  # (nobody talks) that is the subject
            shot_items = stage.shot(t.items, actors, subject, moves, t.do, do_span, s0, s1, pos, driven.who[0] if driven else None)
            here = {it.id: it for it in shot_items}
            if not (cam_here or group or is_twist) and k == 0 and subject:  # object of attention: the planner cuts away from the speaker
                changed = [tag for tag, op in t.items.items() if prev_items.get(tag) != (op.object, op.state)
                           and tag in here and here[tag].layer in ("stage", "mid") and not here[tag].end_pos]
                listener = next((ac.cast_id for ac in actors if ac.cast_id != subject), None) if len(actors) > 1 else None
                aim = None
                if changed:  # a new or changed World Item: its reveal
                    aim = (changed[0], ("macro", "medium"))
                elif herd_set and not travel and len(shots) % 3 == 1:  # the herd is the story: look up at it
                    aim = ("herd", ("low", "medium"))
                elif listener and angle != "wide" and len(shots) % 3 == 2:  # cut to the one being spoken to
                    aim = (listener, ("medium", "close"))
                if aim:
                    on_, cands = aim
                    angle = next(a for a in (*cands, "close", "high") if a != prev_angle)
                    cam_extra["on"] = on_
            if cam_here and "on" in cam_here[1]:
                cam_focus(cam_here, here, herd_set, extras, actors, cam_extra)
            cont = tags[p.word_start].cam  # a mount keeps riding for every later shot of its line (a drive is several shots)
            if not cam_here and cont and cont[0] == cam_used and cont[1].get("mount") and cont[1]["on"] in here:
                angle, move = "medium", ("pull_out" if prev_move == "push_in" else "push_in")  # the ride creeps in, then out
                cam_extra.update(on=cont[1]["on"], mount=cont[1]["mount"], forced=True)
            span0, span1 = go_span[go[0]] if go else (0, 1)  # @go: this shot's share of the line's walk
            go_obj = Go(to=go[1], route=go[2], p0=round((s0 - span0) / (span1 - span0), 4), p1=round((s1 - span0) / (span1 - span0), 4), army=go[4]) if go else None
            shots.append(Shot(id=sid, start_frame=s0, end_frame=s1, set=set_,
                              phrase_range=(i, i), camera=Camera(angle=angle, move=move, speed=speed, roll_deg=roll, **cam_extra),
                              actors=actors, animals=animals, extras=extras, twist=is_twist,
                              travel=Travel(speed=tspeed, **({"go": go_obj} if go_obj and not go[3] else {})) if travel else None, hop=go_obj if go_obj and go[3] else None, weather=weather, mood=t.mood,
                              items=shot_items, mob=Mob(**t.mob) if t.mob and not travel else None, flow=t.flow, transition=ShotTransition(**trans_here[1]) if trans_here else None))
            if trans_here:
                trans_used = trans_here[0]
            prev_angle, prev_set, prev_move, prev_items = angle, set_, move, {tag: (op.object, op.state) for tag, op in t.items.items()}
        prev_sp, prev_line = (sp if sp in cast else None), tags[p.word_start].line
        prev_group = said and group
    lightning = [strike(shots, line, target, min(round(phrases.words[w].start * FPS), total - 1), series)
                 for w, (line, target) in ((w, t.strike) for w, t in enumerate(tags) if t.strike)]
    # @fx shake: the frame finish shows the line's first caption chunk on (finish._frame), so captions and camera hit together
    shakes = [min(math.ceil(phrases.words[w].start * FPS - 1e-6), total - 1) for w, t in enumerate(tags) if t.shake]
    cues += music_cues(phrases.phrases, tags, starts)
    if notes is not None:
        notes.extend(stage.notes)
    width, height = FRAME_SIZE[series.style.aspect]
    speech = None
    if said:  # who says which words, for speaker name tags (sfx.line_words: story.md line -> its word indices)
        from ..sfx import line_words  # sfx imports the stages package
        speech = [Speech(word_start=a, word_end=b, cast_id=said[no]) for no, (a, b) in sorted(line_words(md).items())
                  if said.get(no) in by_id]
    effects, camshakes, popins, popups, builds = stage_effects(tags, phrases, shots, total)
    return StoryModel(width=width, height=height, duration_frames=total, seed=seed, shots=shots, cues=cues, end_card=end_card, lightning=lightning,
                      effects=effects, shakes=shakes, camshakes=camshakes, popins=popins, builds=builds, popups=popups, speech=speech or None)


def strike(shots: list[Shot], line: int, target: str | None, frame: int, series: SeriesModel) -> Strike:
    """@fx lightning at frame: a target cast id must be on stage then; a prop target becomes whoever holds it (their
    cast or look props, or the prop of an eat / give)"""
    if target is None:
        return Strike(frame=frame)
    shot = next(s for s in shots if s.start_frame <= frame < s.end_frame)
    cast = {c.id: c for c in series.cast}

    def holds(a: Actor) -> bool:
        held = a.props if a.props is not None else cast[a.cast_id].with_look(a.look).props
        return a.prop == target or any(p.kind == target for p in held)
    who = next((a.cast_id for a in shot.actors if a.cast_id == target), None)
    who = who or next((a.cast_id for a in shot.actors if holds(a)), None)
    if who is None:
        on = ", ".join(a.cast_id for a in shot.actors) or "nobody"
        raise StageError(f"story.md line {line}: @fx lightning: {target} is not on stage on the next line "
                         f"(on stage: {on})" if target in cast else
                         f"story.md line {line}: @fx lightning: nobody on stage holds {target} on the next line "
                         f"(on stage: {on})")
    return Strike(frame=frame, target=who)


def plan_part(part_dir: Path, notes=None):
    """(story, phrases, series, library): the part's shot plan as this stage makes it, nothing written or validated.
    Raises StageError / FileNotFoundError when it cannot be planned yet (no story.md or phrases.json, stale timing)."""
    story_md = part_dir / "story.md"
    if not story_md.exists():
        raise StageError("story.md not found")
    phrases = load_model(part_dir / "phrases.json", PhrasesModel)
    series = load_series(part_dir.parent / "series.json")
    library = library_of(part_dir)
    if unknown := unknown_cast_props(series.cast, library):
        raise StageError(f"cast holds a prop that is not in library/props.json: {', '.join(unknown)}")
    if problems := cast_body_problems(series.cast, library):
        raise StageError(f"cast body: {'; '.join(problems)}")
    story = plan(canon(story_md.read_text(encoding="utf-8")), phrases, series, load_part(part_dir / "part.json").number,
                 prop_kinds(library), outdoor_sets(library), creature_bodies(library), custom_actions(library),
                 set_weather(library), wardrobe_slots(library), creature_halves(library), world_object_kinds(library),
                 notes, set_trails(library), tuple(set_kinds(library)))
    return story, phrases, series, library


def run(part_dir: Path) -> None:
    story, phrases, series, library = plan_part(part_dir)
    if unknown := sorted({s.set for s in story.shots} - set(set_kinds(library))):  # the engine would throw mid-render
        raise StageError(f"unknown set: {', '.join(unknown)} (built in: {', '.join(BUILTIN_SETS)}, or add it on the "
                         f"dashboard's Sets page)")
    errors = validate(story, phrases, {c.id for c in series.cast}, outdoor_sets(library), custom_moves(library))
    for e in errors:
        print(f"  {e.shot_id or '-'}  {e.rule}: {e.message}")
    if errors:
        raise StageError(f"planned story.json fails validation ({len(errors)} error(s)); nothing written")
    atomic_write_json(part_dir / "story.json", story.model_dump(mode="json"))
    print(f"shots: {len(story.shots)}, frames: {story.duration_frames}, seed: {story.seed}")
