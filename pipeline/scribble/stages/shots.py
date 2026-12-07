"""shots: story.md directives + phrases.json + series cast -> story.json. Rule-based and seeded, no AI.

Each phrase gets a shot starting at its first word (pauses stay with the earlier shot); shots over
MAX_SHOT_FRAMES (45: a cut at least every 1.5 s) split into near-equal parts cut on words (beat_cuts). Directive state (@set, @cast, @dogs, @do, !!) is read at a phrase's first
word. @do overrides the named actors for every shot of the one line after it.
The output must pass the validator, otherwise nothing is written.
"""

import math
import random
import re
import zlib
from pathlib import Path
from typing import NamedTuple

from ..io import (LIBRARY_FILES, atomic_write_json, library_of, load_part, load_series, cast_body_problems, creature_bodies, creature_halves, creature_wardrobe, custom_actions,
                  custom_moves,
                  outdoor_sets,
                  prop_kinds, set_kinds, set_trails, set_weather, wardrobe_slots,
                  unknown_cast_props, world_object_kinds)
from ..schemas import (Speech, ITEM_ACTIONS, ITEM_ASPECT, FRAME_SIZE, BUILTIN_CREATURES, BUILTIN_SETS, BUILTIN_WARDROBE, HAND_RIGS, Prop, Top, Headwear, Legwear,
                       actions_with, Actor, FaceChange, Animal, Camera, Cue, EndCard, Extra, PhrasesModel, SeriesModel,
                       ItemSwitch, Shot, Mob, ShotItem, ShotTransition, StageEffect, CamShake, PopIn, Build, Popup, StoryModel, Strike, Travel, Go)
from ..validate import (CROWD_Z, DOG_RUN_SPEED, MAX_SHOT_FRAMES, MOODS, OUTDOOR_SETS, RUN_SPEED, SPEEDS,
                        custom_speeds, end_frame, validate)
from .prep import (FX_STAGE, parse_stage_fx, parse_transition, parse_flow, ITEM_MOVES, item_state_ok, parse_item, parse_cam, parse_at, parse_go, FX_LIGHTNING, FX_MODES, MARKER_RE, clean_markdown, mark_directives, parse_do, speakers,
                   parse_chase, chase, parse_herd, parse_mob, herd, HERD_ACTIONS, parse_face, parse_hold, parse_lightning, parse_look, parse_mood, parse_ride, parse_weather, ride, RIDE_ACTIONS)
from .. import background_music
from ..directives import canon
from ..autodirect import autodirect
from ..schemas import ACTIONS as BUILTIN_ACTIONS
from .runner import StageError
from .validate import load_model

INPUTS = ["story.md", "phrases.json", "../series.json", *(f"../../{f}" for f in LIBRARY_FILES)]
OUTPUTS = ["story.json"]

FPS = 30
END_TEXT = "Follow for more"  # the end screen's headline; finish adds the handles from library/settings.json
DEFAULT_SET = "room"
DEFAULT_CAST_SIZE = 2      # first N series cast members when story.md has no @cast
ANGLES = ["wide", "medium", "close", "low", "high", "over_shoulder"]
ESTABLISHING = "wide"      # first shot of the part and after each set change; if the previous shot was already
                           # wide, the first other angle in ANGLES (no-repeat wins)
MOVES = ["push_in", "pull_out", "truck_left", "truck_right", "crane_up", "crane_down"]
MOVE_FAMILY = {"push_in": "dolly", "pull_out": "dolly", "truck_left": "side", "truck_right": "side", "orbit_left": "side",
               "orbit_right": "side", "crane_up": "crane", "crane_down": "crane", "ascend": "crane", "descend": "crane"}  # two shots in a row never share one
ORBIT_ANGLES = ("medium", "close", "low")  # framed on the subject: the planner turns their truck moves into orbits
WALK_MIN, WALK_MAX = SPEEDS["walk"]; RUN_MAX = SPEEDS["run"][1]  # @do climb: the walk / run speed the validator allows
SPEED = (0.3, 0.6)         # a move covers this share of its full size (style.js camera.move): visible, not a creep
TWIST_ROLL = (6.0, 10.0)   # degrees, sign seeded
FAST_SPEED = 0.8           # @cam fast: over the engine's fast push (style.js camera.life.punch.fastSpeed, 0.7)
STAGE_X = 1.0              # starting cast spread across -STAGE_X..STAGE_X, z = 0
BOUNDS = (-2.0, 2.0)       # x range a walk/run must end inside
MOVE_SPEED = {"walk": 1.2, "run": 2.5, "stagger": 0.6}  # units/s
MIN_SPEED = {a: SPEEDS[a][0] for a in MOVE_SPEED}  # shortened moves never go slower than the validator allows
NEEDS_HANDS = actions_with("hands")  # creatures without hands can still be carried or supported
GROUP_SPEED = {"carry": 0.9, "support": 0.8}  # @do carry / support: the group walks toward the stage centre
HOLD_GAP = 0.42            # carry / support: a holder stands this far (x) beside the held actor (engine actions.js)
BEAT_SNAP, MIN_PIECE = 8, 12  # a split phrase's cut moves at most this many frames onto a word; no piece shorter
MIN_GAP = 0.8              # actors at least this far apart in x at the start and end of every shot
HUMAN_HALF = MIN_GAP / 2   # half a stickman's width: two of them MIN_GAP apart touch; wider bodies keep their half
MAX_ON_STAGE = round((BOUNDS[1] - BOUNDS[0]) / MIN_GAP) + 1  # 6: that many fit side by side MIN_GAP apart
# A crowded scene (more @cast than MAX_ON_STAGE) gets a second row: whoever the scene features (named in its lines
# or in an @do) stands in front, the rest stand behind in the gaps between them, idle, smaller by perspective.
BACK_Z = -0.9              # just inside the stage clearance line (set props sit behind z -1.0)
# Depth: three or more on stage never stand in one line. Each takes a lane by @cast order (front, mid, back, mid, front...),
# fixed for the scene, so groups read as a 3D arrangement (perspective shrinks the back lane). Two stay level to talk.
DEPTH_LANES = (0.0, BACK_Z / 2, BACK_Z, BACK_Z / 2)
DEPTH_MIN_CAST = 3
MAX_CAST = 2 * MAX_ON_STAGE  # front row + back row
TRAVEL_Z = 0.3             # travel shots: each actor seeded in z -0.3..0.3 so a pack reads as a group
# dogs (@dogs N): ids dog1..dogN; colours from a seeded order of the variants, unique until all are used
MAX_DOGS = 6
DOG_VARIANTS = ["brown", "black", "tan", "white_patches"]
DOG_GAP = 0.6              # travel: a dog never gets closer than this to the rearmost actor (x, so also 2D)
DOG_STEP = 0.35            # x stagger between dogs on one stage edge
CHASE_STEP = 0.5           # travel: x spacing between neighbouring dogs in a chase pack (min) ...
CHASE_JITTER = 0.05        # ... plus up to this, seeded
CHASE_GAP = 1.4            # @chase, travel: the chaser runs this far (x) behind the rearmost target ...
CHASE_CLOSE = (0.15, 0.35)  # ... gaining on them at this rate (units/s on top of the scroll; seeded) ...
CHASE_MARGIN = 0.1         # ... and never closer than MIN_GAP + this
DOG_Z = 0.45               # travel: dogs alternate z bands 0.1..0.45 / -0.45..-0.1
DOG_CLOSE = (0.15, 0.35)   # travel: units/s the pack gains on the actors (on top of the scroll), one rate per shot
DRIVE_TRAVEL_SPEED = 4.0     # @do <item>: drive with riders inside: travel-shot scroll speed (units/s)
# extras (@crowd <mood> [N], named teams, and crowd wardrobe/props; all reset on a set change unless repeated)
CROWD_DEFAULT, CROWD_MAX = 8, 12
CROWD_W = 2.8              # crowd spread across x -2.8..2.8
CROWD_GAP = 0.55           # min x between neighbours in a crowd row
CROWD_ONE_ROW = 7          # more than this: a second row behind, offset half a step
CROWD_FRONT = (-1.3, -1.7)  # front row z (stadium: STADIUM_FRONT, behind the rail at z -1.6)
STADIUM_FRONT = (-1.85, -2.1)
CROWD_BACK = (-2.2, -2.8)   # second row z (indoors: no further back than INDOOR_BACK, the wall is at -2.6)
INDOOR_BACK = -2.5
MAX_RUNNERS = 6
RUNNER_SPEED = 2.6         # background runners' leg speed, units/s (inside RUN_SPEED)
RUNNER_GAP = 0.6           # min x between runners, and (travel) from the cast
RUNNER_Z = {"travel": (-1.6, -0.8), "cross": (-2.6, -2.0)}  # crossers run behind the crowd's front row
DOG_EDGE_X = 1.8           # non-travel: dogs stand at |x| >= this ...
DOG_EDGE_GAP = 0.9         # ... and at least this far (x) outside every actor's start/end, so cards never overlap
# World Items (@item <tag>: <item> [layer] [spot] [state]), reset on a set change: per layer, where a card stands
# (z, base height y; a sky / back card's base is its middle), how far out the far-left / far-right spots are (x)
# and how far out an "@do <tag>: fly" goes (off screen in a wide, either frame shape)
ITEM_PLACE = {"sky": {"z": -60.0, "y": 18.0, "far": 8.0, "reach": 40.0},  # y: clear of far hills in a low angle
              "back": {"z": -14.0, "y": 7.0, "far": 5.0, "reach": 22.0},  # y: overhead, clear of the heads in a low angle
              "mid": {"z": -2.4, "y": 0.0, "far": 4.0, "reach": 12.0},
              "stage": {"z": -0.6, "y": 0.0, "far": 3.0, "reach": 9.0}}
ITEM_SPOT = {"far-left": -1.0, "left": -0.5, "center": 0.0, "right": 0.5, "far-right": 1.0}
# stage items (and dropped ones) stand beside an actor: a body's drawn half width (closer than MIN_GAP: within reach),
# inside ITEM_BOUNDS; an item's half width is ITEM_FILL of its card's (drawings don't fill their card)
ITEM_BODY, ITEM_FILL, ITEM_BOUNDS = 0.25, 0.8, (-3.0, 3.0)
PUSH_D = 0.6               # push: the item slides this far away from the pusher over the shot
FLY_SPEED = {"slow": 2.0, None: 4.0, "fast": 8.0}  # @do <item>: fly left [slow | fast]: top speed, units/s
# approach: pickup / open / close / push / sit / enter from further than REACH_TOL past arm's reach walks there first,
# at walk speed, in at most APPROACH_SHARE of the line (else as far as the fastest walk gets: a check-story warning)
APPROACH = {"pickup", "open", "close", "push", "sit", "enter"}
REACH_TOL, APPROACH_SHARE = 0.15, 0.6
ACT_ROOM = 0.4  # an arrival with less of its shot left than this (and more line to come) acts in the next shot

# Lexicons match lowercase words with punctuation and a trailing 's stripped. First match in the phrase wins.
ACTIONS = {
    **dict.fromkeys(["walk", "walks", "walked", "walking", "went", "came", "left"], "walk"),
    **dict.fromkeys(["run", "runs", "ran", "running", "rushed", "chased", "sprint", "sprinted", "sprinting", "dodging"],
                    "run"),
    # no "showed": it fires on "showed up"
    **dict.fromkeys(["point", "points", "pointed", "pointing", "shows"], "point"),
    **dict.fromkeys(["wave", "waves", "waved", "waving"], "wave"),
    **dict.fromkeys(["gasped", "froze", "frozen", "shocked", "collapsed", "collapse", "dizzy", "cramps", "hopped"],
                    "react"),
    **dict.fromkeys(["stagger", "staggers", "staggered", "staggering", "stumbled", "stumbling", "wobbled"], "stagger"),
    **dict.fromkeys(["lay", "lying", "napped"], "lie"),
    **dict.fromkeys(["fainted", "faints"], "collapse"),
    **dict.fromkeys(["eat", "eats", "ate", "eating"], "eat"),
}


def action_word(words: list[str]) -> str | None:
    """the action the first action word of a shot's words names, or None. A plural group's verb is not the subject's:
    "twenty thousand emus were eating" has nobody eating unless it is "we / they / you were"."""
    for i, w in enumerate(words):
        if w in ACTIONS and not (i >= 2 and words[i - 1] == "were" and words[i - 2] not in ("we", "they", "you")):
            return ACTIONS[w]
    return None
EXPRESSIONS = {
    **dict.fromkeys(["happy", "glad", "smiled", "smiles", "laughed", "laughs", "laughing", "grinned", "joy",
                     "cheerfully", "comfortably", "giggled", "giggles", "cheered", "proudly", "delighted"], "happy"),
    **dict.fromkeys(["sad", "cried", "cries", "sighed", "tears", "lonely", "upset", "cramps", "collapsed", "sobbed",
                     "wept", "weeping", "miserable"], "sad"),
    **dict.fromkeys(["angry", "mad", "furious", "furiously", "yelled", "shouted", "screamed", "stomped", "stomps",
                     "fuming", "raged", "rage", "glared", "scowled", "snapped", "gritted", "grumbled", "annoyed",
                     "tomato"], "angry"),
    **dict.fromkeys(["surprised", "shocked", "gasped", "wow", "stunned", "chased", "astonished", "amazed"], "surprised"),
    **dict.fromkeys(["worried", "nervous", "scared", "afraid", "terrified", "panicked", "trembled"], "worried"),
    **dict.fromkeys(["sleepy", "tired", "yawned", "yawns", "asleep", "nap", "napped", "slept", "dizzy", "exhaustion",
                     "exhausted"], "sleepy"),
    # the richer faces (only words no older group claims): the picture shows the exact feeling
    **dict.fromkeys(["smirked", "smirks", "sneered", "snickered"], "smirk"),
    **dict.fromkeys(["giggling", "chuckled", "chuckles", "snickering"], "giggle"),
    **dict.fromkeys(["swooned", "blushed", "adored", "adoring"], "smitten"),
    **dict.fromkeys(["blushing", "shyly", "bashful", "timid", "timidly"], "shy"),
    **dict.fromkeys(["sulked", "sulking", "pouted", "pouting"], "pout"),
    **dict.fromkeys(["begged", "begs", "pleaded", "pleads", "begging"], "pleading"),
    **dict.fromkeys(["sweating", "sweated", "nervously", "gulped", "fidgeted"], "nervous"),
    **dict.fromkeys(["horrified", "petrified", "horror", "dread"], "terrified"),
    **dict.fromkeys(["startled", "flinched"], "startled"),
    **dict.fromkeys(["heartbroken", "devastated", "mourned", "mourning"], "heartbroken"),
    **dict.fromkeys(["grumpily", "grouchy", "grumpy", "sulky"], "grumpy"),
    **dict.fromkeys(["unimpressed", "unfazed"], "unimpressed"),
    **dict.fromkeys(["defeated", "slumped", "surrendered"], "defeated"),
}
DIRECTIONS = {"left": -1, "right": 1}
# an @do action that is an emotion sets the face when the line names no mood (a "neutral" face shows the cast's
# default_expression, e.g. a cheeky smirk on someone stomping in rage)
ACTION_FACE = {"angry": "angry", "gasp": "surprised", "react": "surprised", "cheer": "happy", "don": "smug"}


# a walk word moves the line's subject only when the phrase names it or points back at it with one of these
PRONOUNS = frozenset("i me my we us our you your he him his she her they them their".split())


def token(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"['’]s\W*$", "", word.lower()))


def seed_for(slug: str, part_number: int) -> int:
    return zlib.crc32(slug.encode()) + part_number  # stable across runs (unlike hash())


class Tag(NamedTuple):
    """the staging state of one spoken word (read by field name: a new field can't shift the others)"""
    set: str
    cast: tuple
    twist: bool  # a twist starts here
    dogs: int
    do: "tuple | None"
    crowd: dict
    crowd_wardrobe: dict
    runners: int
    looks: dict
    holds: dict  # @hold: {cast id: {hand: prop kind, or None for an empty hand}}
    weather: "Weather | None"
    strike: "tuple | None"
    face: "dict | None"
    bg_music: "tuple | None"
    rides: dict = {}  # @ride: {rider cast id: mount cast id}, kept across @set changes until "@ride <rider>: none"
    shake: bool = False  # @fx shake: the first word of the line after it (camera shake, story.shakes)
    cam: "tuple | None" = None  # @cam: (story.md line, prep.parse_cam parts) for the words of the line after it
    at: "dict | None" = None  # @at: {cast id: (x, z, facing or None)} for the words of the line after it
    to: "tuple | None" = None  # @to: (story.md line, {cast id: (x, z)}): walk / run there over the line after it
    items: dict = {}  # @item: {tag: prep.ItemOp (op "place", state updated by "@item <tag>: state <s>")}, per set
    mood: "str | None" = None  # @mood: from the directive until the next @mood or @set
    line: int = 0  # the story.md line the word is on
    chases: dict = {}  # @chase: {creature cast id: its target cast ids}, kept across @set changes until "@chase <c>: none"
    herds: dict = {}  # @herd: {creature body id: {n, action}}, per set (a set change clears them)
    transition: "tuple | None" = None  # @transition: (story.md line, {kind, frames}) for the words of the line after it
    mob: "dict | None" = None  # @mob: {action, count, width}, per set (a set change clears it)
    flow: bool = False  # @flow on / off: from the directive until changed (kept across @set)
    go: "tuple | None" = None  # @go: (story.md line, place, route id or None): the cast travels there over the line after it
    fxs: tuple = ()  # @fx hit / fire / smoke / sparks / explode: ((story.md line, parsed), ...) on the first word of the line after


def tag_words(md: str, cast_ids: list[str], default_cast: list[str], props=(), looks_of=None, actions=(),
              weather_of=None, wardrobe=None, creatures=None, handless=None, objects=None, bodies=None,
              cast_names=None, set_ids=()):
    """Return (words, [Tag]) from
    story.md, words as prep's script has them. do: (story.md line, @do clauses) for the words of the line after an
    @do, else None. crowd: (mood, N) or None. A set change resets crowd and runners. looks: {cast id: look name} set
    by @look, kept for the rest of the part (default drops it). looks_of: cast id -> its look names. weather: Weather
    or None (clear), from @weather until the next @weather or @set; @set starts weather_of[set] (custom sets'
    default_weather), else clear. strike: (story.md line, target) on the first word after an @fx lightning, else None.
    face: {cast id: expression} for the words of the line after an @face, else None. holds: @hold, kept like looks.
    handless: cast id -> "a <rig>" for creatures without hands (they cannot @hold). items: @item, reset by a set
    change; objects: World Item id -> WorldObject (io.world_object_kinds; None: not checked). bodies: creature body
    id -> (rig, ...), for @herd (None: its syntax only). cast_names: name/id token -> cast id and set_ids: set ids,
    for the guesses a story without @cast / @set gets (auto_cast, auto_sets)."""
    text, directives = mark_directives(md)
    set_, cast, twist_next, dogs, do = DEFAULT_SET, tuple(default_cast), False, 0, None
    bg_music = None
    crowd, crowd_wardrobe, runners, looks, strike, face = {}, {}, 0, {}, None, None
    holds, rides, shake_next, cam, items, at, to = {}, {}, False, None, {}, None, None
    chases, mood, herds = {}, None, {}
    transition, fx_now, mob, go = None, (), None, None
    flow = False
    weather_of = weather_of or {}
    weather = weather_of.get(set_)
    looks_of = looks_of if looks_of is not None else {c: [] for c in cast_ids}
    words, tags = [], []
    for tok in clean_markdown(text).split():
        m = MARKER_RE.match(tok)
        if not m:
            words.append(tok)
            tags.append(Tag(set=set_, cast=cast, twist=twist_next, dogs=dogs, do=do,
                            crowd={k: dict(v) for k, v in crowd.items()},
                            crowd_wardrobe={k: dict(v) for k, v in crowd_wardrobe.items()}, runners=runners,
                            looks=dict(looks), holds={k: dict(v) for k, v in holds.items()}, weather=weather, strike=strike, face=face, bg_music=bg_music,
                            rides=dict(rides), shake=shake_next, cam=cam, at=at, to=to, items=dict(items), mood=mood, chases=dict(chases),
                            herds={k: dict(v) for k, v in herds.items()}, transition=transition, fxs=fx_now, mob=mob, go=go, flow=flow))
            twist_next, strike, shake_next, fx_now = False, None, False, ()
        elif m[1] == "!":
            twist_next = True
        elif m[1].startswith("L"):  # the end of a text line: its words get its story.md line
            no = int(m[1][1:])
            for k in range(len(tags) - 1, -1, -1):
                if tags[k].line:
                    break
                tags[k] = tags[k]._replace(line=no)
        elif m[1] == "/":
            do = face = cam = at = to = transition = go = None  # the @do / @face / @cam / @at / @to / @transition / @go line is over
        else:
            line, d = directives[int(m[1])]
            name, _, arg = d.strip().partition(" ")
            arg = arg.strip()
            if name == "set" and arg:
                if arg != set_:
                    crowd, crowd_wardrobe, runners, items, herds, mob = {}, {}, 0, {}, {}, None  # extras and items belong to a set
                set_, weather, mood = arg, weather_of.get(arg), None
            elif name == "weather":
                weather = parse_weather(arg, line)
            elif name == "mood":
                mood = parse_mood(arg, line)
            elif name == "cast":
                ids = [x.strip() for x in arg.split(",") if x.strip()]
                if not ids:
                    raise StageError(f"story.md line {line}: @cast needs at least one cast id")
                unknown = [x for x in ids if x not in cast_ids]
                if unknown:
                    raise StageError(f"story.md line {line}: @cast: unknown cast id {', '.join(unknown)} "
                                     f"(series cast: {', '.join(cast_ids)}; add with cast-add)")
                if len(ids) > MAX_CAST:
                    raise StageError(f"story.md line {line}: @cast: {len(ids)} on stage, at most {MAX_CAST} fit "
                                     f"({MAX_ON_STAGE} in front, {MAX_ON_STAGE} behind); split the scene, or use "
                                     f"@crowd for a group in the background")
                cast = tuple(ids)
            elif name == "dogs" and arg.isdigit() and int(arg) <= MAX_DOGS:
                dogs = int(arg)
            elif name == "car":
                raise StageError(f"story.md line {line}: @car is gone: a car is a World Item now (@item ride: car stage, then @do <cast>: enter ride, and @do ride: drive left to drive them away; @do <cast>: exit ride gets out)")
            elif name == "fx" and arg in FX_MODES:
                shake_next = arg == "shake"  # caption effect (finish); a shake also shakes the camera (engine)
            elif name == "fx" and arg.split()[:1] == [FX_LIGHTNING]:
                strike = (line, parse_lightning(arg, line, cast_ids, props))
            elif name == "fx" and arg.split()[:1] and arg.split()[0] in FX_STAGE:
                fx_now = (*fx_now, (line, parse_stage_fx(arg, line, cast_ids)))
            elif name == "transition":
                transition = (line, parse_transition(arg, line))
            elif name == "go":
                go = (line, *parse_go(arg, line))
            elif name == "do":
                new = tuple(parse_do(arg, line, cast_ids, props, actions))
                for c in new:
                    if c.action == "don" and wardrobe is not None and wardrobe.get(c.prop) not in ("headwear", "back"):
                        raise StageError(f"story.md line {line}: @do: don {c.prop!r} is not a headwear or back wardrobe item "
                                         f"(add it on the Wardrobe page)")
                if do is not None:  # another @do before the same narration line: both apply (different targets)
                    seen = {w for c in do[1] for w in c.who}
                    if dup := next((w for c in new for w in c.who if w in seen), None):
                        raise StageError(f"story.md line {line}: @do: two @do for {dup} on one line (put both in one "
                                         f"@do, or move one to its own line)")
                    do = (do[0], do[1] + new)
                else:
                    do = (line, new)
                for c in new:
                    g = c.who[0] if c.action in ITEM_MOVES else c.target if c.action in ITEM_ACTIONS else None
                    if g is not None and g not in items:
                        raise StageError(f"story.md line {line}: @do: {g} is not an item on stage (place it "
                                         f"first: @item {g}: <item>)")
            elif name == "item":
                op = parse_item(arg, line, objects, cast_ids)
                if op.op == "remove":
                    if items.pop(op.tag, None) is None:
                        raise StageError(f"story.md line {line}: @item: {op.tag} is not on stage")
                elif op.op == "state":
                    item_state_ok(op, line, objects, {k: v.object for k, v in items.items()})
                    items[op.tag] = items[op.tag]._replace(state=op.state)
                else:
                    items[op.tag] = op
            elif name == "crowd":
                group, spec = parse_crowd(arg, line)
                if spec is None:
                    crowd.pop(group, None)
                else:
                    if spec["mood"] == "fight" and group in crowd:
                        spec["n"] = crowd[group]["n"]
                    crowd[group] = spec
            elif name == "crowd-look":
                group, costume = parse_crowd_look(arg, line, wardrobe or set())
                crowd_wardrobe[group] = {**crowd_wardrobe.get(group, {}), **costume}
            elif name == "crowd-weapon":
                group, weapon = parse_crowd_weapon(arg, line, props)
                crowd_wardrobe[group] = {**crowd_wardrobe.get(group, {}), "props": [Prop(kind=weapon, hand="right")]}
            elif name == "runners" and arg.isdigit() and int(arg) <= MAX_RUNNERS:
                runners = int(arg)
            elif name == "cam":
                cam = (line, parse_cam(arg, line))
            elif name == "face":
                face = {**(face or {}), **parse_face(arg, line, cast_ids)}
            elif name == "at":
                at = {**(at or {}), **parse_at(arg, line, cast_ids)}
            elif name == "to":
                to = (line, {**(to[1] if to else {}), **{k: v[:2] for k, v in parse_at(arg, line, cast_ids, "to").items()}})
            elif name == "flow":
                flow = parse_flow(arg, line)
            elif name == "sfx":
                pass  # sound effect: the audio stage reads it
            elif name in ("pause", "pace", "voice-speed"):
                pass  # the TTS voice's timing: the tts stage reads them (check-story checks them)
            elif name == "background-music":
                bg_music = background_music.parse(arg, line)
            elif name == "look":
                who, look = parse_look(arg, line, looks_of, creatures)
                looks = {**{k: v for k, v in looks.items() if k not in who}, **({w: look for w in who} if look != "default" else {})}
            elif name == "hold":
                who, hand, kind = parse_hold(arg, line, cast_ids, props, handless)
                for w in who:
                    holds[w] = {**holds.get(w, {}), **dict.fromkeys(["left", "right"] if hand == "both" else [hand], kind)}  # "both": @hold none empties both hands
            elif name == "ride":  # lasts until "none" or the part's end; a @set keeps it (the horse goes along)
                rides = ride(rides, *parse_ride(arg, line, cast_ids, creatures), line)
            elif name == "chase":  # lasts until "none" or the part's end; a @set keeps it
                chases = chase(chases, *parse_chase(arg, line, cast_ids, creatures))
            elif name == "mob":
                mob = parse_mob(arg, line)
            elif name == "herd":  # background creatures of a library body; a @set clears them like a crowd
                herds = herd(herds, *parse_herd(arg, line, bodies))
            else:
                raise StageError(f"story.md line {line}: bad directive @{d.strip()} (use @set <name>, @cast a, b, "
                                 f"@dogs 0-{MAX_DOGS}, @fx {' | '.join(FX_MODES)} | lightning [target] | {' | '.join(FX_STAGE)} [on <id>] [at x z] [for s], @transition <kind> [frames], @flow <on|off>, "
                                 f"@weather <type> [intensity], @mood <tense|dark|flashback|bright|off>, @go <place> [via <route>], "
                                 f"@do <cast>: <action>, @cam <angle> [move] [fast] [shake] [dutch <deg>], @look <cast>: <look>, @hold <cast>: <prop> [hand], @ride <cast>: <creature>, @chase <creature>: <cast>[, <cast>] | none, @herd <creature> <N> [idle|wander|graze|run|chase] | off, @face <cast>: <expression>, @at <cast>: <x> <z> [left|right|camera|away], @to <cast>: <x> <z>, @sfx <id>, "
                                 f"@crowd <mood> [N] | <group> <mood> [N] | off, @crowd-look <group>: <wardrobe ids>, "
                                 f"@crowd-weapon <group>: <prop>, @item <tag>: <item> | state <s> | remove, or @runners 0-{MAX_RUNNERS})")
    kinds = {d.strip().partition(" ")[0] for _, d in directives}
    kinds = {d.strip().partition(" ")[0] for _, d in directives}
    auto_cast_on, auto_set_on = "cast" not in kinds and bool(cast_names), "set" not in kinds and bool(set_ids)
    if (auto_cast_on or auto_set_on) and tags:
        tags = auto_stage(words, tags, cast_names if auto_cast_on else None, set_ids if auto_set_on else (), weather_of)
    return words, tags


def auto_stage(words: list[str], tags: list, cast_names, set_ids, weather_of) -> list:
    """A story with no @cast and / or no @set is staged from its text, sentence by sentence. Cast: whoever the
    sentence or the two before it name (first mention first, at most MAX_ON_STAGE); a sentence naming nobody keeps
    the previous cast, and the sentences before the first name use the first one. Set: the one whose id words
    (a whole id first, else any word of 4+ letters: "wheat" for wheat-farm) the sentence mentions, else the previous
    sentence's. Nothing mentioned at all: the planner's defaults stay."""
    spans, start = [], 0
    for end, w in enumerate(words):
        if end + 1 == len(words) or re.search(r"[.!?][\"')\]*_”’]*$", w):
            spans.append((start, end + 1))
            start = end + 1
    joined = [" " + " ".join(map(token, words[a:b])) + " " for a, b in spans]
    named = [list(dict.fromkeys(cast_names[t] for t in map(token, words[a:b]) if t in cast_names)) if cast_names else []
             for a, b in spans]
    for n, (a, b) in zip(named, spans):  # whoever a sentence's @do (a @beat's reaction) involves is on stage too
        n += [w for t in tags[a:b] if t.do for c in t.do[1] for w in (*c.who, c.target) if w in (cast_names or {}).values()]
    cast = [tuple(dict.fromkeys(sum(named[max(0, i - 2):i + 1], [])))[:MAX_ON_STAGE] for i in range(len(spans))]
    lead = next((c for c in cast if c), None)
    sets = {i: [i.replace("_", " ").replace("-", " ")] + [w for w in re.split(r"[-_]", i) if len(w) >= 4] for i in set_ids}
    def hit(text):
        has = lambda w: f" {w} " in text  # noqa: E731
        return next((i for i, ws in sets.items() if has(ws[0])), None) \
            or next((i for i, ws in sets.items() if any(map(has, ws[1:]))), None)
    hits = [hit(t) for t in joined]
    out, cur_cast, cur_set = [], lead, next((h for h in hits if h), None)
    for (a, b), h, c in zip(spans, hits, cast):
        cur_cast = c or cur_cast
        cur_set = h or cur_set
        for t in tags[a:b]:
            if cur_cast:
                t = t._replace(cast=cur_cast)
            if cur_set:
                t = t._replace(set=cur_set, weather=t.weather or (weather_of or {}).get(cur_set))
            out.append(t)
    return out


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
    for wid in ids:
        slot = slots.get(wid)
        if not slot or slot not in {"top", "headwear", "legwear"}:
            raise StageError(f"story.md line {line}: bad directive @crowd-look {arg.strip()} (unknown or unsupported wardrobe item {wid})")
        value = {"style": wid, "color": "#536b82"} if slot == "top" else {"kind": wid, "color": "#334455"}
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


HERD_SPEED = {"walk": 0.7, "run": 2.8}  # units/s: inside WALK_SPEED / RUN_SPEED
HERD_GAP = 0.9             # min x between neighbours of a herd (and at least their body width + 0.2)
HERD_Z = {"rows": (-1.9, -2.5), "travel": (-1.6, -0.8)}  # standing herds: two rows behind the cast; travel: like runners
HERD_FALLBACK = "#8a7a66"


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


def line_moods(md: str, words: list[str]) -> list[str | None]:
    """per script word: the mood (EXPRESSIONS) in effect there. A line opens with its first mood word's mood (so every
    shot of a line split over several phrases has it) and each later mood word switches it from that word on ("Bob
    grinned, then screamed": happy, then angry at "screamed"). All None when story.md and the words disagree."""
    from ..sfx import line_words
    out = [None] * len(words)
    spans = line_words(md)
    if sum(b - a + 1 for a, b in spans.values()) != len(words):
        return out
    for a, b in spans.values():
        toks = [token(w) for w in words[a:b + 1]]
        mood = next((EXPRESSIONS[t] for t in toks if t in EXPRESSIONS), None)
        for j, t in enumerate(toks):
            mood = EXPRESSIONS.get(t, mood)
            out[a + j] = mood
    return out


PUNCT_FACES = {"twist": "shocked", "!": "surprised", "?": "confused"}  # a line's face when nothing else sets one


def punct_faces(md: str, words: list[str], tags) -> list[str | None]:
    """per script word: the face its line's punctuation gives (PUNCT_FACES): a twist line (!!) shocked, a line ending
    in "!" surprised, in "?" confused (a "!" or "?" mid-line counts for nothing). Only for a line nothing else gives a
    face (no @face, mood word or face keyword: plan decides). All None when story.md and the words disagree."""
    from ..sfx import line_words
    out = [None] * len(words)
    spans = line_words(md)
    if sum(b - a + 1 for a, b in spans.values()) != len(words):
        return out
    for a, b in spans.values():
        end = words[b].rstrip("\"')]}*_”’")
        face = (PUNCT_FACES["twist"] if tags[a].twist else PUNCT_FACES["!"] if end.endswith("!")
                else PUNCT_FACES["?"] if end.endswith("?") else None)
        out[a:b + 1] = [face] * (b - a + 1)
    return out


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
            for w in (w for w in hands if w in handless):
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
    do_span: dict[int, list[int]] = {}  # @do story.md line -> [first frame, end frame] of the line it applies to
    for i, p in enumerate(phrases.phrases):
        if d := tags[p.word_start].do:
            span = do_span.setdefault(d[0], [starts[i], ends[i]])
            span[0], span[1] = min(span[0], starts[i]), max(span[1], ends[i])
    to_span: dict[int, list[int]] = {}  # @to story.md line -> [first frame, end frame] of the line it applies to
    for i, p in enumerate(phrases.phrases):
        if tg := tags[p.word_start].to:
            span = to_span.setdefault(tg[0], [starts[i], ends[i]])
            span[0], span[1] = min(span[0], starts[i]), max(span[1], ends[i])
    go_span: dict[int, list[int]] = {}  # @go story.md line -> [first frame, end frame] of the line it applies to
    for i, p in enumerate(phrases.phrases):
        if tg := tags[p.word_start].go:
            span = go_span.setdefault(tg[0], [starts[i], ends[i]])
            span[0], span[1] = min(span[0], starts[i]), max(span[1], ends[i])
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
            for ac in actors:  # a climber stays up on the trail's top (or foot) in the shots after its climb
                if ac.cast_id in elev and ac.cast_id not in elev_new and ac.start_y == 0.0:
                    z, ac.start_y = elev[ac.cast_id]
                    ac.start_pos = (ac.start_pos[0], z)
                    if ac.end_pos:
                        ac.end_pos = (ac.end_pos[0], z)
            if not elev:
                below = {ac.cast_id for ac in actors}  # who was on stage before anyone climbed: they stay at the foot
            elif tr := (trails or {}).get(set_):  # a newcomer after the climb enters up there, level beside the climber
                ref = next(iter(elev))
                sgn = 1 if tr.end[0] >= tr.start[0] else -1
                k = 0
                for ac in actors:
                    if ac.cast_id not in elev and ac.cast_id not in below and ac.start_y == 0.0 and ref in pos:
                        k += 1
                        x = round(pos[ref] + sgn * MIN_GAP * k, 3)  # beyond the trail's end: level with the climber, on the top
                        fr = min(max((x - tr.start[0]) / (tr.end[0] - tr.start[0]), 0.0), 1.0)
                        if tr.steps:
                            fr = (min(int(fr * tr.steps), tr.steps - 1) + 1) / tr.steps  # the top of the step it stands on
                        y = round(tr.start[1] + fr * (tr.end[1] - tr.start[1]), 3)
                        pos[ac.cast_id] = x
                        ac.start_pos, ac.start_y = (x, elev[ref][0]), y
                        if ac.end_pos:
                            ac.end_pos = (x, elev[ref][0])
                        elev[ac.cast_id] = (elev[ref][0], y)
            elev.update(elev_new)
            elev_new.clear()
            for ac in actors:  # @look: the look each cast member has on this line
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
            cam_extra = {"forced": True} if group else {}  # a held, repeated wide: meant
            if cam_here:  # only the parts @cam gives; the rest keep the planner's (or the twist's) values
                cam_used, c = cam_here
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
            line_no = tags[p.word_start].line
            for ac in actors:  # a prop-exclusive action (CustomAction.requires_prop) needs one of its props in hand
                need = getattr((actions or {}).get(ac.action), "requires_prop", None)
                held = ac.props if ac.props is not None else by_id[ac.cast_id].with_look(ac.look).props
                if need and not any(h.kind in need for h in held):
                    raise StageError(f"story.md line {line_no}: @do {ac.cast_id}: {ac.action} needs {ac.cast_id} to hold "
                                     f"{' or '.join(need)} (holding: {', '.join(h.kind for h in held) or 'nothing'}); "
                                     f"add @hold {ac.cast_id}: {need[0]} before it")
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
    # Add one cue at each narration line where the selected track changes. The audio stage stretches/loops it.
    previous = None
    for i, p in enumerate(phrases.phrases):
        selected = tags[p.word_start].bg_music
        if selected != previous and (selected is not None or previous is not None):
            cues.append(Cue(frame=starts[i], kind="background_music",
                            track=selected[0] if selected else None,
                            volume=selected[1] if selected else None))
            previous = selected
    if notes is not None:
        notes.extend(stage.notes)
    width, height = FRAME_SIZE[series.style.aspect]
    speech = None
    if said:  # who says which words, for speaker name tags (sfx.line_words: story.md line -> its word indices)
        from ..sfx import line_words  # sfx imports the stages package
        speech = [Speech(word_start=a, word_end=b, cast_id=said[no]) for no, (a, b) in sorted(line_words(md).items())
                  if said.get(no) in by_id]
    effects, camshakes, popins, popups, builds = [], [], [], [], []
    for w, t in enumerate(tags):  # @fx hit / fire / smoke / sparks / explode / debris: from the first word of the line after it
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
    return StoryModel(width=width, height=height, duration_frames=total, seed=seed, shots=shots, cues=cues, end_card=end_card, lightning=lightning,
                      effects=effects, shakes=shakes, camshakes=camshakes, popins=popins, builds=builds, popups=popups, speech=speech or None)


class ItemStage:
    """@item cards over a run of one set: where each stands (at: tag -> (x, facing, the place op that put it
    there)), fly paths per line, who holds one (pickup) or sits inside one (enter), states an open / close set.
    shot() builds a shot's ShotItems and plays the item actions of its actors."""

    def __init__(self, objects):
        self.objects = objects or {}
        self.reset()

    def reset(self):
        self.at, self.paths, self.held, self.inside, self.state = {}, {}, {}, {}, {}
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
            x, facing, _ = self.at[tag]
            x0 = x1 = x
            move = next((c for c in moves if c.who[0] == tag), None)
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
                                end_pos=(x1, P["z"]) if x1 != x0 else None, y=P["y"], facing=facing, state=state,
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
        return out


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
