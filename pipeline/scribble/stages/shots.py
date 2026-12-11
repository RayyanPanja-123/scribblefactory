"""shots: story.md directives + phrases.json + series cast -> story.json. Rule-based and seeded, no AI.

Each phrase gets a shot starting at its first word (pauses stay with the earlier shot); shots over
MAX_SHOT_FRAMES (45: a cut at least every 1.5 s) split into near-equal parts cut on words (beat_cuts). Directive state (@set, @cast, @dogs, @do, !!) is read at a phrase's first
word. @do overrides the named actors for every shot of the one line after it.
The output must pass the validator, otherwise nothing is written.
"""

# ruff: noqa: F401  (this module re-exports the names it and its shot_* modules define; other code imports them from here)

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
from .shot_steps import (aim_camera, cast_name_map, check_words, face_switches, frame_starts, go_object, lane_and_back_row,
                         note_keyword_walk, phrase_focus, pick_camera, pin_actors, scene_rows, settle_positions,
                         shot_extras, travel_setup)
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
    NEAR_Z,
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
from ..validate import (CLIMB_SHOT_FRAMES, CROWD_Z, DOG_RUN_SPEED, MAX_SHOT_FRAMES, MOODS, RUN_SPEED, SPEEDS, custom_speeds)  # noqa: F401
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
    check_words(words, heard)

    seed = seed_for(series.slug, part_number)
    rng = random.Random(seed)
    total = end_frame(phrases, FPS)
    end_card = None  # no "Follow for more" end screen any more (finish appends one only when story.json has an end_card)
    starts, ends = frame_starts(phrases.phrases, total)
    do_span = line_spans(phrases.phrases, tags, starts, ends, "do")  # @do story.md line -> [first frame, end frame] of the line it applies to
    to_span = line_spans(phrases.phrases, tags, starts, ends, "to")  # @to story.md line -> [first frame, end frame] of the line it applies to
    go_span = line_spans(phrases.phrases, tags, starts, ends, "go")  # @go: likewise
    to_from: dict = {}  # (@to line, cast id) -> where it starts: the same for every shot of the line
    names = cast_name_map(series.cast)

    rows = scene_rows(phrases.phrases, tags, names, heard)  # each scene's front / back rows, fixed for all its shots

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
        set_, cast, dogs, do, looks, holds, weather, face = (
            t.set, t.cast, t.dogs, t.do, t.looks, t.holds, t.weather, t.face)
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
        settle_positions(spacers, rides, prev_rides, prev_cast, pos, elev, placed, halves, home)
        prev_rides = rides
        if back and not back_pos:
            back_pos = back_spots(back, [pos[c] for c in cast])
        prev_cast = cast
        twist, pw, mentioned, subject, action, sp, go, talk, mood, expression = phrase_focus(
            p, tags, heard, names, cast, subject, stage.sitting, inside, said, outdoor, set_, moods, puncts)
        a, b = starts[i], ends[i]
        climb = (c0 := tags[p.word_start].cam) and c0[0] != cam_used and c0[1].get("move") in ("ascend", "descend") and b - a <= CLIMB_SHOT_FRAMES  # the phrase that takes the @cam
        cuts = [a, b] if climb else beat_cuts(a, b, [round(phrases.words[j].start * FPS) for j in range(p.word_start, p.word_end + 1)])  # a climb / dive is one shot over its whole line
        parts = len(cuts) - 1
        for k in range(parts):
            s0, s1 = cuts[k], cuts[k + 1]
            angle, move, speed, roll = pick_camera(rng, set_, prev_set, prev_angle, prev_move, sitters)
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
            sid = f"s{len(shots) + 1:02d}"
            driven, travel, tspeed, tdir, zs, travel_run = travel_setup(
                set_, outdoor, moves, inside, spacers, tags[p.word_start].line, stage, go, action, do, travel_run, prev_set, sid, seed, cast)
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
            actors = lane_and_back_row(actors, spacers, travel, back, do, subject, back_pos)  # depth lanes, the back row
            xs = [x for ac in actors for x in (ac.start_pos[0], (ac.end_pos or ac.start_pos)[0])]
            way = (1 if actors[0].facing == "right" else -1) if travel else 0
            animals, bark = _dogs(dogs, xs, way, s0, s1, seed, sid, tspeed if travel else None)
            extras, herd_set = shot_extras(t, seed, sid, set_, seconds, actors, way, tspeed, travel, outdoor, widths, series.cast, go)
            if bark:
                cues.append(bark)
            opened, switches = face_switches(phrases.words, moods, p, s0, s1)
            below = settle_elevation(actors, elev, elev_new, below, pos, (trails or {}).get(set_))
            apply_looks(actors, looks, holds, face, by_id, donned, subject, expression, opened, switches)
            cam_extra = {"forced": True} if group else {}  # a held, repeated wide: meant
            if cam_here:  # only the parts @cam gives; the rest keep the planner's (or the twist's) values
                cam_used = cam_here[0]
                angle, move, speed, roll = apply_cam(cam_here, angle, move, speed, roll, cam_extra, actors, is_twist)
            line_no = tags[p.word_start].line
            check_prop_needs(actors, actions, by_id, line_no)
            note_keyword_walk(notes, walk_note, actors, subject, action, mentioned, line_no, travel, do, heard, p)
            pin_actors(actors, t.at, t.to, elev, pos, to_from, to_span, s0, s1, do)  # @at / @to
            if said:  # the engine frames the first actor that is not idle, else the first: on a narrator line
                actors = sorted(actors, key=lambda ac: ac.cast_id != subject)  # (nobody talks) that is the subject
            shot_items = stage.shot(t.items, actors, subject, moves, t.do, do_span, s0, s1, pos, driven.who[0] if driven else None)
            here = {it.id: it for it in shot_items}
            if not (cam_here or group or is_twist) and k == 0 and subject:  # object of attention: the planner cuts away from the speaker
                angle = aim_camera(t.items, prev_items, here, actors, subject, herd_set, travel, len(shots), angle, prev_angle, cam_extra)
            if cam_here and "on" in cam_here[1]:
                cam_focus(cam_here, here, herd_set, extras, actors, cam_extra)
            cont = tags[p.word_start].cam  # a mount keeps riding for every later shot of its line (a drive is several shots)
            if not cam_here and cont and cont[0] == cam_used and cont[1].get("mount") and cont[1]["on"] in here:
                angle, move = "medium", ("pull_out" if prev_move == "push_in" else "push_in")  # the ride creeps in, then out
                cam_extra.update(on=cont[1]["on"], mount=cont[1]["mount"], forced=True)
            go_obj = go_object(go, go_span, s0, s1)  # @go: this shot's share of the line's walk
            shots.append(Shot(id=sid, start_frame=s0, end_frame=s1, set=set_,
                              phrase_range=(i, i), camera=Camera(angle=angle, move=move, speed=speed, roll_deg=roll, **cam_extra),
                              actors=actors, animals=animals, extras=extras, twist=is_twist,
                              travel=Travel(speed=tspeed, **({"go": go_obj} if go_obj and not go[3] else {})) if travel else None, hop=go_obj if go_obj and go[3] else None, weather=weather, mood=t.mood,
                              items=shot_items, mob=Mob(**t.mob) if t.mob and not travel else None, flow=t.flow, transition=ShotTransition(**trans_here[1]) if trans_here else None, hero=t.hero[1] if t.hero else None))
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
