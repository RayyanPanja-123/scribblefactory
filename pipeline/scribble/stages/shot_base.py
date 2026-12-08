"""Constants and small helpers shared by the shot planner's modules (shots.py re-exports them)."""

import re
import zlib
from ..schemas import (actions_with)
from ..validate import (SPEEDS)
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED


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





SPEED = (0.15, 0.35)       # a move covers this share of its full size (style.js camera.move): a gentle creep, not a busy camera


TWIST_ROLL = (6.0, 10.0)   # degrees, sign seeded


STAGE_X = 1.0              # starting cast spread across -STAGE_X..STAGE_X, z = 0


BOUNDS = (-2.0, 2.0)       # x range a walk/run must end inside


MOVE_SPEED = {"walk": 1.2, "run": 2.5, "stagger": 0.6}  # units/s


MIN_SPEED = {a: SPEEDS[a][0] for a in MOVE_SPEED}  # shortened moves never go slower than the validator allows


NEEDS_HANDS = actions_with("hands")  # creatures without hands can still be carried or supported


GROUP_SPEED = {"carry": 0.9, "support": 0.8}  # @do carry / support: the group walks toward the stage centre


HOLD_GAP = 0.42            # carry / support: a holder stands this far (x) beside the held actor (engine actions.js)


BEAT_SNAP, MIN_PIECE = 8, 12  # a split phrase's cut moves at most this many frames onto a word; no piece shorter


HUMAN_HALF = MIN_GAP / 2   # half a stickman's width: two of them MIN_GAP apart touch; wider bodies keep their half


MAX_ON_STAGE = round((BOUNDS[1] - BOUNDS[0]) / MIN_GAP) + 1  # 6: that many fit side by side MIN_GAP apart


# A crowded scene (more @cast than MAX_ON_STAGE) gets a second row: whoever the scene features (named in its lines
# or in an @do) stands in front, the rest stand behind in the gaps between them, idle, smaller by perspective.
BACK_Z = -0.9              # just inside the stage clearance line (set props sit behind z -1.0)


# Depth: three or more on stage never stand in one line. Each takes a lane by @cast order (front, mid, back, mid, front...),
# fixed for the scene, so groups read as a 3D arrangement (perspective shrinks the back lane). Two stay level to talk.
DEPTH_LANES = (0.0, BACK_Z / 2, BACK_Z, BACK_Z / 2)


DEPTH_MIN_CAST = 3


# A scene with a back row (more than MAX_ON_STAGE cast) has three depths: the front row alternates NEAR_Z (close to the
# camera, drawn larger) and 0 (middle) by @cast order, the back row stands far at BACK_Z (small).
NEAR_Z = 0.7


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
              "stage": {"z": -0.6, "y": 0.0, "far": 3.0, "reach": 9.0},
              "front": {"z": 1.0, "y": 0.0, "far": 3.0, "reach": 9.0}}  # nearer than the front lane (z 0)


ITEM_SPOT = {"far-left": -1.0, "left": -0.5, "center": 0.0, "right": 0.5, "far-right": 1.0}


# stage items (and dropped ones) stand beside an actor: a body's drawn half width (closer than MIN_GAP: within reach),
# inside ITEM_BOUNDS; an item's half width is ITEM_FILL of its card's (drawings don't fill their card)
ITEM_BODY, ITEM_FILL, ITEM_BOUNDS = 0.25, 0.8, (-3.0, 3.0)


STAGE_EDGE = 4.0           # a sitter whose seat is farther than this (x, world units) is off the stage: the camera finds an empty set


PUSH_D = 0.6               # push: the item slides this far away from the pusher over the shot


GRAVITY = 9.8  # @do <item>: fall: world units / s^2 (slow: a quarter, twice as long)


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


HERD_SPEED = {"walk": 0.7, "run": 2.8}  # units/s: inside WALK_SPEED / RUN_SPEED


HERD_GAP = 0.9             # min x between neighbours of a herd (and at least their body width + 0.2)


HERD_Z = {"rows": (-1.9, -2.5), "travel": (-1.6, -0.8)}  # standing herds: two rows behind the cast; travel: like runners


HERD_FALLBACK = "#8a7a66"


PUNCT_FACES = {"twist": "shocked", "!": "surprised", "?": "confused"}  # a line's face when nothing else sets one
