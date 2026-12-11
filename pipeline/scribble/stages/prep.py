"""prep: story.md -> script-for-tts.txt (plain text for pasting into freetts.ai).

story.md directives (one per line) are stripped from the script:
  @set office        set for the following lines
  @cast bob, karen   cast on stage for the following lines
  @dogs 4            dog pack size (0-6) for the following lines
  @fx drop           caption effect for the next line's chunks: drop | shake | pop | none
  @fx lightning [id] one lightning strike at the next line (near cast id, or whoever holds prop id)
  @weather rain heavy  weather until the next @weather or @set: clear | rain | snow | fog | wind | storm
                     [light | medium | heavy, default medium]; @set starts the set's default_weather (else clear)
  @mood tense        scene tone until the next @mood or @set: tense | dark | flashback | bright | dawn | dusk | night | off (see parse_mood)
  @do fred: collapse actions for the next line's shots, overriding keyword guessing (see parse_do)
  @look mike: headless  a cast member's named look from the next line on (default: its own; see parse_look)
  @hold mike: trident  a prop in a cast member's hand from the next line on, over its look's (see parse_hold)
  @ride charro: charro-horse  a person rides a creature from the next line on, until "@ride charro: none" or the
                     end of the part; it stays mounted across @set changes (see parse_ride)
  @go harbour via sea-lane [map]  the cast walks to another place of the world (via a route id, optional) over the next line, the
                     map sliding past them (map: seen from the sky, red line between two banners); follow it with @set harbour (see parse_go)
  @face mike: angry  a cast member's face for the next line only (see parse_face)
  @cam close push_in fast  the camera for the next line's first shot (see parse_cam)
  @crowd cheer 10    crowd extras behind the stage: cheer | angry | gasp | salute | neutral [N, default 8, max 12] | off
  @runners 4         background runner extras (0-6)
  @herd emu 6 wander background creatures of a library body: idle | wander | graze | run | chase [N 1-12] | off
  @item ship: saucer sky right  a World Item on stage until "@item ship: remove" or a set change (see parse_item);
                     "@item ship: state landed" changes its state; "@do ship: fly left" flies it across the next line
  @sfx riser 0.6     a sound effect (library/sfx/sfx.json id, optional volume 0-1) for the next line (see sfx.py)
  @background-music <track> [volume]  a named music bed from assets/music/stickman-history-shorts; use off to stop
  !! text            this line is the twist (prefix stripped, text kept)
  kai: text          kai (a cast id) says this line; quotes around it are optional and dropped. "!! kai: text" for
                     a spoken twist. Every other text line is the narrator's
"""

import re
from pathlib import Path
from typing import NamedTuple, get_args

from ..io import (CREATURE_HINT, CREATURE_SLOTS, LIBRARY_FILES, atomic_write_text, custom_actions, library_of, load_series, series_exists,
                  prop_kinds)
from ..schemas import (ITEM_ACTIONS, ITEM_KEYWORDS, CamAngle, CamMove, Expression, Intensity, ItemLayer, Mood, Weather, WeatherKind,
                       actions_with)
from ..directives import canon
from .runner import StageError

INPUTS = ["story.md", *(f"../../{f}" for f in LIBRARY_FILES)]
OUTPUTS = ["script-for-tts.txt"]
WPM = 150
MAX_SECONDS = 90  # parts may run ~70 s
FX_MODES = ("drop", "shake", "pop", "none")  # @fx: read by finish (captions); the shot planner ignores it
FX_LIGHTNING = "lightning"                  # @fx lightning [target]: read by the shot planner (engine), not finish
MAX_LIGHTNING = 3                           # strikes per part
WEATHER_KINDS = ("clear", *get_args(WeatherKind))
INTENSITIES = get_args(Intensity)
MOODS = get_args(Mood)
EXPRESSIONS = get_args(Expression)

QUOTES = str.maketrans({"‘": "'", "’": "'", "‚": "'", "‛": "'",
                        "“": '"', "”": '"', "„": '"', "‟": '"'})


TWIST_PREFIX = re.compile(r"^([ \t]*)!![ \t]+")
SPEAKER = re.compile(r"^([ \t]*)([a-z0-9]+(?:-[a-z0-9]+)*):[ \t]+")  # "kai: line": a lowercase cast id first
SAID = re.compile(r'^[ \t]*["“„‟](.*)["”‟][ \t]*$')                     # kai: "line": the quotes go


def spoken(line: str) -> str:
    """a text line as spoken: without the twist marker, the speaker and the quotes around a speaker's words (a
    narrator line is only stripped of its "!!", as it always was)"""
    line = TWIST_PREFIX.sub(r"\1", line)
    if not (m := SPEAKER.match(line)):
        return line
    rest = line[m.end():]
    return m[1] + (q[1] if (q := SAID.match(rest)) else rest)


def speaker(line: str) -> str | None:
    """the cast id that says this text line, or None (the narrator)"""
    m = SPEAKER.match(TWIST_PREFIX.sub(r"\1", line))
    return m[2] if m else None


def speakers(md: str) -> dict[int, str]:
    """story.md line number -> the cast id that says it (narrator lines left out)"""
    return {no: s for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1)
            if not _is_directive(line) and (s := speaker(line))}


PACE = {"slow": 0.85, "fast": 1.15}  # @pace: the next line's TTS speed, times its voice's own
MAX_PAUSE = 3.0                     # @pause <seconds>: the silence before the next line in a TTS voice


def parse_pause(arg: str, line: int) -> float:
    try:
        s = float(arg)
    except ValueError:
        s = -1.0
    if not 0 <= s <= MAX_PAUSE:
        raise StageError(f"story.md line {line}: bad directive @pause {arg} (use @pause <seconds 0-{MAX_PAUSE:g}>, "
                         "e.g. @pause 1.2: the silence before the next line in a TTS voice)")
    return s


def parse_pace(arg: str, line: int) -> float:
    """slow | fast, or a speed 0.5-2 (0.8: a fifth slower)"""
    if arg in PACE:
        return PACE[arg]
    try:
        x = float(arg)
    except ValueError:
        x = 0.0
    if not 0.5 <= x <= 2.0:
        raise StageError(f"story.md line {line}: bad directive @pace {arg} (use @pace {' | '.join(PACE)} or a speed "
                         "0.5-2, e.g. @pace 0.8: the next line spoken slower or faster)")
    return x


VOICE_SPEED = (0.6, 1.25)  # @voice-speed: the whole voice's speed, times 1 (below 1: slower)


def voice_speed(md: str) -> float:
    """@voice-speed <0.6..1.25>: the whole part's voice slowed (or sped up); 1.0 without it. The last one wins. A TTS voice
    is made at that speed (times each line's @pace); a recorded voice is stretched in the timing stage, pitch kept."""
    speed = 1.0
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        name, _, arg = line.strip()[1:].partition(" ") if line.strip().startswith("@") else ("", "", "")
        if name == "voice-speed":
            try:
                speed = float(arg)
            except ValueError:
                speed = 0.0
            if not VOICE_SPEED[0] <= speed <= VOICE_SPEED[1]:
                raise StageError(f"story.md line {no}: bad directive @voice-speed {arg} (use @voice-speed "
                                 f"{VOICE_SPEED[0]}-{VOICE_SPEED[1]}, e.g. 0.85: the whole voice 15% slower)")
    return speed


def voice_marks(md: str) -> dict[int, dict]:
    """story.md line number -> {"pause": s, "pace": x} from the @pause / @pace lines before it (text lines with words
    that have any)"""
    out, pending = {}, {}
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        s = line.strip()
        if s.startswith("@"):
            name, _, arg = s[1:].partition(" ")
            if name == "pause":
                pending["pause"] = parse_pause(arg.strip(), no)
            elif name == "pace":
                pending["pace"] = parse_pace(arg.strip(), no)
        elif pending and clean_markdown(spoken(line)):
            out[no], pending = pending, {}
    return out


MARKER = "⟦{}⟧"  # a token for the n-th @ line, "!" before a twist line, "/" after the line an @do applies to
MARKER_RE = re.compile("^⟦([0-9]+|!|/|L[0-9]+)⟧$")

# @do <cast>[, <cast>]: <action> [<target>|<prop>] [, <cast>: <action> ...]
DO_ACTIONS = actions_with("do")  # built in; plus the library's custom actions (io.custom_actions)
ITEM_MOVES = ("fly", "drive", "fall")  # fall: gravity drop (below); the rest: "@do <item tag>: fly left | right": the item crosses the next line (shots.py)
ITEM_LAYERS = get_args(ItemLayer)
ITEM_SPOTS = ("left", "center", "right", "far-left", "far-right")
ITEM_AT_MAX = 8.0  # "@item ... at <x>": the widest layer (sky) reaches this far; narrower layers clamp to their own edge
HOLDERS = {"carry": (2, 2), "support": (1, 2)}


class DoClause(NamedTuple):
    who: tuple[str, ...]
    action: str
    target: str | None = None
    prop: str | None = None
    fall: tuple | None = None  # fall: (from height | None = where it is, to height, slow, soft)


def parse_do(arg: str, line: int, cast_ids=None, props=(), actions=()) -> list[DoClause]:
    """Parse an @do directive (the text after "@do"). With cast_ids, cast and targets must be in the series too.
    props: the prop kinds eat / give may name (io.prop_kinds: library/props.json). actions: the
    library's custom actions (io.custom_actions), which take no prop and at most one target to face / move toward.
    Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @do: {msg}")
    segs = arg.split(":")
    if len(segs) < 2:
        bad('expected "@do <cast>: <action> [<target>|<prop>]", e.g. "@do fred: collapse"')
    out, seen, who_txt = [], set(), segs[0]
    for k, body in enumerate(segs[1:], 1):
        nxt = ""
        if k < len(segs) - 1:  # action words end at the first comma; the next clause's cast list follows
            body, sep, nxt = body.partition(",")
            if not sep:
                bad('separate clauses with a comma, e.g. "@do fred: lie, amy: wave"')
        who = tuple(w.strip() for w in who_txt.split(",") if w.strip())
        words = body.split()
        if not who or not words:
            bad('each clause needs a cast id and an action, e.g. "fred: collapse"')
        act, args = words[0], words[1:]
        if act == "fall":  # a World Item drops under gravity: fall [from H] [to H] [slow]
            if len(who) != 1:
                bad('fall takes one item, e.g. "apple: fall from 3 to 1.2 slow"')
            frm, to, slow, soft, i = None, 0.0, False, False, 0
            try:
                while i < len(args):
                    if args[i] == "slow" and not slow:
                        slow, i = True, i + 1
                    elif args[i] == "soft" and not soft:
                        soft, i = True, i + 1
                    elif args[i] == "from" and frm is None:
                        frm, i = float(args[i + 1]), i + 2
                    elif args[i] == "to" and to == 0.0:
                        to, i = float(args[i + 1]), i + 2
                    else:
                        raise ValueError
            except (ValueError, IndexError):
                bad('fall reads "fall [from <height>] [to <height>] [slow] [soft]", heights in world units, e.g. "apple: fall from 3 to 1.2 slow"')
            out.append(DoClause(who, act, fall=(frm, to, slow, soft)))
            who_txt = nxt
            continue
        if act in ITEM_MOVES:  # a World Item's path; the tag is checked against the items on stage (shots, check-story)
            if len(who) != 1 or args[:1] not in (["left"], ["right"]) or len(args) > 2 or args[1:] not in ([], ["slow"], ["fast"]):
                bad(f'an item move takes one item, a direction and maybe a speed, e.g. "ship: {act} left [slow | fast]"')
            out.append(DoClause(who, act, target=args[0], prop=args[1] if len(args) == 2 else None))  # prop: the speed
            who_txt = nxt
            continue
        if act in ITEM_ACTIONS:  # an interaction with a World Item: its tag (checked against the items on stage later)
            if len(args) != 1:
                bad(f'{act} takes one item, e.g. "{act} crystal" (the @item tag)')
            if cast_ids is not None and (bad_who := [w for w in who if w not in cast_ids]):
                bad(f"unknown cast id {bad_who[0]!r} (series cast: {', '.join(cast_ids)}; add with cast-add)")
            if len(who) != 1:
                bad(f"{act}: one cast member at a time")
            if who[0] in seen:
                bad(f"{who[0]} is given two actions")
            seen.add(who[0])
            out.append(DoClause(who, act, target=args[0]))
            who_txt = nxt
            continue
        if act not in DO_ACTIONS and act not in actions:
            bad(f"unknown action {act!r} (use {', '.join(sorted(DO_ACTIONS | set(actions)))})")
        target = prop = None
        if act == "eat":
            if len(args) > 1:
                bad('eat takes one prop, e.g. "eat apple"')
            prop = args[0] if args else "apple"
        elif act == "climb":
            if args not in ([], ["up"], ["down"]):
                bad('climb takes "up" (default) or "down", e.g. "@do danny: climb" or "@do danny: climb down"')
            prop = args[0] if args else "up"  # the direction
        elif act in ("walk", "run") and args in (["left"], ["right"]):
            prop = args[0]  # the way to go (default: toward the middle of the stage)
        elif act == "don":
            if len(args) != 1:
                bad('don needs one wardrobe item, e.g. "don crown" (headwear or back)')
            prop = args[0]
        elif act == "give":
            named = [w for w in args if w in props]
            if len(args) == 2 and not named and cast_ids is not None and len(other := [w for w in args if w not in cast_ids]) == 1:
                bad(f"unknown prop {other[0]!r} (props: {', '.join(props)})")  # "give trident amy": name the missing prop
            if len(args) != 2 or len(named) != 1:
                bad(f'give needs a prop and a target, e.g. "give medal fred" (props: {", ".join(props)})')
            prop, target = named[0], next(w for w in args if w != named[0])
        elif act in HOLDERS:
            lo, hi = HOLDERS[act]
            if len(args) != 1:
                bad(f'{act} needs one target, e.g. "{act} thomas"')
            if not lo <= len(who) <= hi:
                bad(f"{act} needs {lo if lo == hi else f'{lo}-{hi}'} cast before the colon, got {len(who)}")
            target = args[0]
        elif act in actions and len(args) == 1:  # a custom action aimed at someone: faces / moves toward them
            target = args[0]
        elif args:
            bad(f"{act} takes no target or prop (got {' '.join(args)!r})")
        if prop is not None and act not in ("don", "climb", "walk", "run") and prop not in props:
            bad(f"unknown prop {prop!r} (props: {', '.join(props)})")
        if target is not None and target in who:
            bad(f"{target} cannot {act} itself")
        for w in who + ((target,) if target else ()):
            if cast_ids is not None and w not in cast_ids:
                role = "target" if w == target else "cast id"
                bad(f"unknown {role} {w!r} (series cast: {', '.join(cast_ids)}; add with cast-add)")
        for w in who:
            if w in seen:
                bad(f"{w} is given two actions")
            seen.add(w)
        out.append(DoClause(who, act, target, prop))
        who_txt = nxt
    return out



def parse_look(arg: str, line: int, looks_of=None, creatures=None) -> tuple[tuple[str, ...], str]:
    """@look <cast>[, <cast>]: <look> -> (cast ids, look name); "default" is the cast member's own look. looks_of:
    cast id -> its look names (series.json), or None to check the syntax only. creatures: io.creature_wardrobe (the
    non-humanoids and what of their wardrobe is not drawn). Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @look: {msg}")
    who_txt, sep, name = arg.partition(":")
    who, name = tuple(w.strip() for w in who_txt.split(",") if w.strip()), name.strip()
    if not sep or not who or not name or " " in name:
        bad('expected "@look <cast>: <look>", e.g. "@look mike: headless" (or "@look mike: default")')
    for w in who if looks_of is not None else ():
        if w not in looks_of:
            bad(f"unknown cast id {w!r} (series cast: {', '.join(looks_of)})")
        rig, worn = (creatures or {}).get(w, (None, {}))
        if worn.get(name):
            bad(f"{w} is a {rig}, not a humanoid: look {name!r} puts on {', '.join(worn[name])}, and {CREATURE_HINT}")
        if name != "default" and name not in looks_of[w]:
            bad(f"{w} has no look {name!r} (its looks: {', '.join(['default', *looks_of[w]])}; add one under "
                f'"looks" in its series.json cast entry'
                + (f"; {w} is a {rig}: a look can change its colours, flame, stump or its {', '.join(CREATURE_SLOTS)} items)" if rig else ")"))
    return who, name


# what a rider can do in the saddle (upper body only); any other action falls back to idle (storycheck warns)
RIDE_ACTIONS = ("idle", "talk", "point", "wave", "react", "gasp", "angry", "cheer", "give", "receive")


def parse_ride(arg: str, line: int, cast_ids=None, creatures=None) -> tuple[str, str | None]:
    """@ride <rider>: <creature> | none -> (rider, mount cast id, or None to get off). cast_ids: the series cast, or
    None to check the syntax only. creatures: cast id -> anything, for the cast members that are not humanoids (the
    only mounts; a rider must be a humanoid). Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @ride: {msg}")
    rider, sep, mount = (x.strip() for x in arg.partition(":"))
    if not sep or not rider or not mount or " " in rider or " " in mount:
        bad('expected "@ride <rider>: <creature>", e.g. "@ride charro: charro-horse" (or "@ride charro: none")')
    if cast_ids is not None:
        creatures = creatures or {}
        for w in (rider, mount) if mount != "none" else (rider,):
            if w not in cast_ids:
                bad(f"unknown cast id {w!r} (series cast: {', '.join(cast_ids)})")
        if rider in creatures:
            bad(f"{rider} is not a humanoid: only people ride")
        if mount != "none" and mount not in creatures:
            bad(f"{mount} is a humanoid, not a creature to ride (creatures in the cast: {', '.join(creatures) or 'none'})")
    return rider, None if mount == "none" else mount


def ride(rides: dict, rider: str, mount: str | None, line: int) -> dict:
    """the rides (rider -> mount) after one @ride. Refused: getting on while already riding (get off first with
    "none"), or a mount that already has a rider (one rider per creature)."""
    if mount is None:
        return {k: v for k, v in rides.items() if k != rider}
    if rider in rides and rides[rider] != mount:
        raise StageError(f"story.md line {line}: @ride: {rider} already rides {rides[rider]} (\"@ride {rider}: none\" first)")
    if (other := next((r for r, m in rides.items() if m == mount and r != rider), None)):
        raise StageError(f"story.md line {line}: @ride: {mount} already carries {other} (one rider per creature)")
    return {**rides, rider: mount}


def parse_chase(arg: str, line: int, cast_ids=None, creatures=None) -> tuple[str, tuple[str, ...]]:
    """@chase <creature>: <target>[, <target>...] | none -> (chaser cast id, its targets; () to stop). cast_ids: the
    series cast, or None to check the syntax only. creatures: cast id -> anything, for the cast members that are not
    humanoids (only they chase). Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @chase: {msg}")
    chaser, sep, rest = (x.strip() for x in arg.partition(":"))
    targets = [x.strip() for x in rest.split(",") if x.strip()]
    if not sep or not chaser or " " in chaser or not targets or any(" " in t for t in targets):
        bad('expected "@chase <creature>: <target>[, <target>...]", e.g. "@chase rex: fred, amy" (or "@chase rex: none")')
    if targets == ["none"]:
        targets = []
    if cast_ids is not None:
        for w in (chaser, *targets):
            if w not in cast_ids:
                bad(f"unknown cast id {w!r} (series cast: {', '.join(cast_ids)})")
        if chaser not in (creatures or {}):
            bad(f"{chaser} is a humanoid: only a creature chases (creatures in the cast: {', '.join(creatures or {}) or 'none'})")
        if chaser in targets:
            bad(f"{chaser} can't chase itself")
    return chaser, tuple(targets)


def chase(chases: dict, chaser: str, targets: tuple[str, ...]) -> dict:
    """the chases (chaser -> targets) after one @chase; no targets: it stops. A new @chase for the chaser replaces its
    targets."""
    return {**{k: v for k, v in chases.items() if k != chaser}, **({chaser: targets} if targets else {})}


HERD_MAX = 12
# @herd action -> the creature action it draws (chase and run both run; the planner aims chase at the cast)
HERD_ACTIONS = {"idle": "idle", "wander": "walk", "graze": "eat", "eat": "eat", "run": "run", "chase": "run"}


MOB_MAX = 400
MOB_MOODS = ("cheer", "angry", "gasp", "salute", "neutral")


def parse_mob(arg: str, line: int) -> dict | None:
    """@mob <cheer|angry|gasp|salute|neutral> <N 1-400> [width 3-24] | @mob off -> {action, count, width} or None (off)"""
    parts = arg.split()
    use = f"@mob <{' | '.join(MOB_MOODS)}> <N 1-{MOB_MAX}> [width 3-24], or @mob off"
    if parts == ["off"]:
        return None
    if len(parts) not in (2, 4) or parts[0] not in MOB_MOODS or not parts[1].isdigit() or (len(parts) == 4 and parts[2] != "width"):
        raise StageError(f"story.md line {line}: @mob: expected {use}")
    n = int(parts[1])
    if not 1 <= n <= MOB_MAX:
        raise StageError(f"story.md line {line}: @mob: {n} people is outside 1-{MOB_MAX}")
    width = 9.0
    if len(parts) == 4:
        try:
            width = float(parts[3])
        except ValueError:
            raise StageError(f"story.md line {line}: @mob: width must be a number, got {parts[3]!r}") from None
        if not 3 <= width <= 24:
            raise StageError(f"story.md line {line}: @mob: width {width:g} is outside 3..24")
    return {"action": parts[0], "count": n, "width": width}


def parse_herd(arg: str, line: int, bodies=None) -> tuple[str | None, int, str]:
    """@herd <creature> <N> [action] | <creature> off | off -> (creature body id or None for all, N (0 clears),
    action: a HERD_ACTIONS key, default wander). bodies: creature body id -> (rig, ...), or None to check the syntax
    only. A humanoid body is a @crowd, not a herd. Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @herd: {msg}")
    use = '@herd <creature> <N 1-12> [idle | wander | graze | run | chase], @herd <creature> off, or @herd off'
    parts = arg.split()
    if parts == ["off"]:
        return None, 0, "wander"
    if len(parts) == 2 and parts[1] == "off":
        parts = [parts[0], "0"]
    if len(parts) not in (2, 3) or not parts[1].isdigit():
        bad(f"expected {use}")
    body, n, action = parts[0], int(parts[1]), parts[2] if len(parts) == 3 else "wander"
    if n > HERD_MAX:
        bad(f"at most {HERD_MAX} in a herd, got {n}")
    if action not in HERD_ACTIONS:
        bad(f"{action!r} is not a herd action (use {', '.join(HERD_ACTIONS)})")
    if bodies is not None:
        if body not in bodies:
            bad(f"unknown creature {body!r} (creatures: {', '.join(k for k, v in bodies.items() if v[0] != 'humanoid')})")
        if bodies[body][0] == "humanoid":
            bad(f"{body} is a humanoid: use @crowd for people")
    return body, n, action


def herd(herds: dict, body: str | None, n: int, action: str) -> dict:
    """the herds (body -> {n, action}) after one @herd: off clears all, N 0 clears one, else it replaces that body's"""
    if body is None:
        return {}
    return {**{k: v for k, v in herds.items() if k != body}, **({body: {"n": n, "action": action}} if n else {})}


def parse_hold(arg: str, line: int, cast_ids=None, props=None, handless=None) -> tuple[tuple[str, ...], str, str | None]:
    """@hold <cast>[, <cast>]: <prop> [left | right] -> (cast ids, hand, prop kind or None for an empty hand).
    "none" empties the hand, "none" without a hand both hands (hand "both", only ever with none). Kept for the rest of the part, over the look's
    props. cast_ids / props: the series cast and prop kinds, or None to check the syntax only. handless: cast id ->
    "a <rig>" for creatures without hands. Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @hold: {msg}")
    who_txt, sep, rest = arg.partition(":")
    who, words = tuple(w.strip() for w in who_txt.split(",") if w.strip()), rest.split()
    if not sep or not who or not 1 <= len(words) <= 2 or (len(words) == 2 and words[1] not in ("left", "right")):
        bad('expected "@hold <cast>: <prop> [left | right]", e.g. "@hold ethan: flip-phone" (or "@hold ethan: none")')
    kind, hand = words[0], words[1] if len(words) == 2 else ("both" if words[0] == "none" else "right")
    for w in who if cast_ids is not None else ():
        if w not in cast_ids:
            bad(f"unknown cast id {w!r} (series cast: {', '.join(cast_ids)})")
        if w in (handless or {}):
            bad(f"{w} is {handless[w]} (no hands) and cannot hold things")
    if kind != "none" and props is not None and kind not in props:
        bad(f"unknown prop {kind!r} (props: {', '.join(props)})")
    return who, hand, None if kind == "none" else kind


CAM_ANGLES, CAM_MOVES = get_args(CamAngle), (*get_args(CamMove), "hold")
CAM_DUTCH = 25  # @cam dutch: at most this many degrees either way


CAM_EASES = ("linear", "in-out", "back-out", "cubic-in-out", "quintic-out")  # engine actions.js EASES
CAM_AMOUNTS = {"big": 2.0, "epic": 3.0}  # @cam big / epic: how many times further the move goes
CAM_WORDS = ("fast", "shake", "dutch", "at", "look", "fov", "on", "zoom", "vertigo", "path", "alone", "mount", *CAM_AMOUNTS)


def _cam_point(toks: list[str], line: int, usage: str) -> dict:
    """one waypoint: x y z look x y z [fov N] [t 0..1] [ease <name>] [cut] -> {pos, look, fov, [t, ease, cut]}"""
    extra = {}
    toks = list(toks)
    try:
        k = 9 if toks[7:8] == ["fov"] else 7
        tail, toks = toks[k:], toks[:k]
        j = 0
        while j < len(tail):
            if tail[j] == "t" and "t" not in extra:
                extra["t"] = float(tail[j + 1])
                j += 2
            elif tail[j] == "ease" and "ease" not in extra and tail[j + 1] in CAM_EASES:
                extra["ease"] = tail[j + 1]
                j += 2
            elif tail[j] == "cut" and "cut" not in extra:
                extra["cut"] = True
                j += 1
            else:
                raise ValueError
        ok = len(toks) in (7, 9) and toks[3] == "look" and (len(toks) == 7 or toks[7] == "fov")
        nums = [float(x) for x in (toks[:3] + toks[4:7] + toks[8:9])] if ok else []
    except (ValueError, IndexError):
        ok, nums = False, []
    if not ok:
        raise StageError(f"story.md line {line}: @cam: a path point is <x y z> look <x y z> [fov <20..90>] "
                         f"[t <0..1>] [ease {' | '.join(CAM_EASES)}] [cut] ({usage})")
    fov = nums[6] if len(nums) == 7 else None
    if fov is not None and not 20 <= fov <= 90:
        raise StageError(f"story.md line {line}: @cam: fov {fov:g} is outside 20..90")
    if any(abs(v) > 100 for v in nums[:6]):
        raise StageError(f"story.md line {line}: @cam: path coordinates stay within -100..100")
    if "t" in extra and not 0 <= extra["t"] <= 1:
        raise StageError(f"story.md line {line}: @cam: t is 0..1 of the shot")
    return {"pos": tuple(nums[:3]), "look": tuple(nums[3:6]), "fov": fov, **extra}


def parse_cam(arg: str, line: int) -> dict:
    """@cam [angle] [move | hold] [big | epic] [fast] [shake] [dutch <deg>] [on <target> [alone]] [zoom <fov>] [vertigo]
    [at <x y z> look <x y z> [fov N] | path <point> -> <point> [-> <point>...]], in any order (path last), at least
    one -> only the parts given: {angle, move, fast: True, shake: True, dutch: degrees, amount, on, zoom, vertigo, path}.
    The shot planner applies them to the next line's first shot and keeps its own choice for the rest."""
    toks, out = arg.split(), {}
    usage = (f'expected "@cam [{" | ".join(CAM_ANGLES)}] [{" | ".join(CAM_MOVES)}] [big | epic] [fast] [shake] '
             f'[dutch <-{CAM_DUTCH}..{CAM_DUTCH}>] [on <cast | item | herd | crowd> [alone]] [zoom <20..90>] [vertigo] '
             f'[at <x> <y> <z> look <x> <y> <z> [fov <20..90>] | path <x y z look x y z> -> <x y z look x y z>]", '
             f'e.g. "@cam close push_in fast"')
    if not toks:
        raise StageError(f"story.md line {line}: @cam: {usage}")
    i = 0
    while i < len(toks):
        t = toks[i]
        key = "angle" if t in CAM_ANGLES else "move" if t in CAM_MOVES else "amount" if t in CAM_AMOUNTS else t if t in CAM_WORDS else None
        if key is None:
            raise StageError(f"story.md line {line}: @cam: unknown {t!r} ({usage})")
        if key in out:
            both = f" ({out[key]!r} and {t!r})" if key in ("angle", "move") else ""
            raise StageError(f"story.md line {line}: @cam: {key} given twice{both}")
        if key == "dutch":
            deg = toks[i + 1] if i + 1 < len(toks) else ""
            try:
                out["dutch"] = float(deg)
            except ValueError:
                raise StageError(f"story.md line {line}: @cam: dutch needs degrees, e.g. \"dutch 12\" "
                                 f"(-{CAM_DUTCH}..{CAM_DUTCH})") from None
            if not -CAM_DUTCH <= out["dutch"] <= CAM_DUTCH:
                raise StageError(f"story.md line {line}: @cam: dutch {deg} is outside -{CAM_DUTCH}..{CAM_DUTCH}")
            i += 2
            continue
        if key == "on":
            if i + 1 >= len(toks) or toks[i + 1] in CAM_WORDS:
                raise StageError(f"story.md line {line}: @cam: on needs a target: a cast id, an item tag, herd or crowd")
            out["on"] = toks[i + 1]
            i += 2
            continue
        if key == "mount":
            if toks[i + 1:i + 2] not in (["front"], ["behind"]):
                raise StageError(f'story.md line {line}: @cam: mount needs front or behind, e.g. "@cam on car mount front"')
            out["mount"] = toks[i + 1]
            i += 2
            continue
        if key == "zoom":
            try:
                out["zoom"] = float(toks[i + 1])
            except (ValueError, IndexError):
                raise StageError(f"story.md line {line}: @cam: zoom needs a field of view, e.g. \"zoom 30\" (20..90)") from None
            if not 20 <= out["zoom"] <= 90:
                raise StageError(f"story.md line {line}: @cam: zoom {out['zoom']:g} is outside 20..90")
            i += 2
            continue
        if key == "path":
            pts = [[]]
            for x in toks[i + 1:]:
                pts.append([]) if x == "->" else pts[-1].append(x)
            if not 2 <= len(pts) <= 8:
                raise StageError(f"story.md line {line}: @cam: a path has 2 to 8 points joined by -> ({usage})")
            out["path"] = [_cam_point(p, line, usage) for p in pts]
            ts = [p.get("t") for p in out["path"]]
            if any(t is not None for t in ts):
                if None in ts or ts[0] != 0 or ts[-1] != 1 or any(b <= a for a, b in zip(ts, ts[1:])):
                    raise StageError(f"story.md line {line}: @cam: path t goes on every point, from t 0 to t 1, rising")
            elif len(pts) > 4 or any(p.get("ease") or p.get("cut") for p in out["path"]):
                raise StageError(f"story.md line {line}: @cam: more than 4 points, ease and cut need t on every point")
            i = len(toks)
            continue
        if key in ("at", "look", "fov"):  # a free camera: numbers follow
            n = 1 if key == "fov" else 3
            try:
                nums = [float(x) for x in toks[i + 1:i + 1 + n]]
            except ValueError:
                nums = []
            if len(nums) != n:
                raise StageError(f"story.md line {line}: @cam: {key} needs {n} number{'s' if n > 1 else ''} ({usage})")
            if key == "fov" and not 20 <= nums[0] <= 90:
                raise StageError(f"story.md line {line}: @cam: fov {nums[0]:g} is outside 20..90")
            out[key] = nums[0] if key == "fov" else tuple(nums)
            i += 1 + n
            continue
        out[key] = (t if key in ("angle", "move") else CAM_AMOUNTS[t] if key == "amount" else True)
        i += 1
    if ("at" in out) != ("look" in out):
        raise StageError(f"story.md line {line}: @cam: at <x y z> and look <x y z> go together ({usage})")
    if "alone" in out and ("on" not in out or out["on"] in ("herd", "crowd", "world")):
        raise StageError(f"story.md line {line}: @cam: alone goes with an item: \"@cam macro push_in on <item tag> alone\" "
                         f"shows only that item")
    if "mount" in out and ("on" not in out or out["on"] in ("herd", "crowd", "world") or "alone" in out):
        raise StageError(f"story.md line {line}: @cam: mount rides a vehicle item: \"@cam on <item tag> mount front|behind\"")
    if "fov" in out and "at" not in out:
        raise StageError(f"story.md line {line}: @cam: fov only goes with a free camera (at ... look ...)")
    if "path" in out and ({"at", "look", "on", "alone"} & out.keys() or out.get("move", "hold") != "hold"):
        raise StageError(f"story.md line {line}: @cam: a path is the whole move: leave out at / look / on and the move "
                         f"(or say hold)")
    if "vertigo" in out and out.get("move") not in (None, "push_in", "pull_out"):
        raise StageError(f"story.md line {line}: @cam: vertigo goes with push_in or pull_out, not {out['move']}")
    return out


class ItemOp(NamedTuple):
    """one @item line: op "place" (object, layer or None: the item's own, spot, state or None), "state" or "remove" """
    tag: str
    op: str
    object: str | None = None
    layer: str | None = None
    spot: str = "center"
    state: str | None = None


def parse_item(arg: str, line: int, objects=None, cast_ids=()) -> ItemOp:
    """@item <tag>: <object> [layer] [spot] [state] | state <state> | remove. objects: World Item id -> WorldObject
    (io.world_object_kinds; None: check the syntax only); a placed object must be a card. The tag names the item in
    later @item and @do lines; it may not be a cast id. Errors name the story.md line."""
    def bad(msg):
        raise StageError(f"story.md line {line}: @item: {msg}")
    tag, sep, rest = arg.partition(":")
    tag, words = tag.strip(), rest.split()
    if not sep or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", tag) or not words:
        bad('expected "@item <tag>: <item> [layer] [spot] [state]", "@item <tag>: state <state>" or '
            '"@item <tag>: remove", e.g. "@item ship: saucer sky right"')
    if tag in cast_ids:
        bad(f"{tag!r} is a cast id: give the item its own tag")
    if words == ["remove"]:
        return ItemOp(tag, "remove")
    if words[0] == "state":
        if len(words) != 2:
            bad('state takes one state, e.g. "@item pod: state open"')
        return ItemOp(tag, "state", state=words[1])
    if words[0] in ITEM_KEYWORDS:
        bad(f"{words[0]} takes no item before it")
    obj, layer, spot, state = words[0], None, None, None
    rest_, skip = words[1:], False
    for k, w in enumerate(rest_):
        if skip:
            skip = False
        elif w in ITEM_LAYERS and layer is None:
            layer = w
        elif w in ITEM_SPOTS and spot is None:
            spot = w
        elif w == "at" and spot is None:  # "at <x>": exact spot across the stage, world units (the layer limits it)
            try:
                x = float(rest_[k + 1])
            except (IndexError, ValueError):
                bad('"at" needs a number, e.g. "@item ship: saucer stage at 1.2"')
            if abs(x) > ITEM_AT_MAX:
                bad(f"at {x:g} is off the stage (-{ITEM_AT_MAX:g}..{ITEM_AT_MAX:g}; a layer stops at its own edge)")
            spot, skip = f"{x:g}", True
        elif w not in ITEM_LAYERS + ITEM_SPOTS and state is None:
            state = w
        else:
            bad(f"unexpected {w!r} (layers: {', '.join(ITEM_LAYERS)}; spots: {', '.join(ITEM_SPOTS)} or at <x>; one state)")
    if objects is not None:
        o = objects.get(obj)
        if o is None:
            bad(f"unknown World Item {obj!r} (items: {', '.join(objects) or 'none yet: add one on the World Items page'})")
        if o.look != "card":
            bad(f"{obj} is built from set pieces: place it in a set (only card items go on stage with @item)")
        if state is not None and state not in o.states:
            bad(f"{obj} has no state {state!r} (states: {', '.join(o.states) or 'none'})")
    return ItemOp(tag, "place", obj, layer, spot or "center", state)


def item_state_ok(op: ItemOp, line: int, objects, placed: dict) -> None:
    """an "@item <tag>: state <s>" line: the tag is on stage and its item has that state. placed: tag -> object id"""
    if op.tag not in placed:
        raise StageError(f"story.md line {line}: @item: {op.tag} is not on stage (place it first: "
                         f"@item {op.tag}: <item>)")
    o = objects.get(placed[op.tag]) if objects is not None else None
    if o is not None and op.state not in o.states:
        raise StageError(f"story.md line {line}: @item: {placed[op.tag]} has no state {op.state!r} "
                         f"(states: {', '.join(o.states) or 'none'})")


def parse_face(arg: str, line: int, cast_ids=None) -> dict[str, str]:
    """@face <cast>[, <cast>]: <expression> -> {cast id: expression} for the next narration line. cast_ids: the
    series cast, or None to check the syntax only. Errors name the story.md line."""
    who_txt, sep, face = arg.partition(":")
    who, face = [w.strip() for w in who_txt.split(",") if w.strip()], face.strip()
    if not sep or not who or face not in EXPRESSIONS:
        raise StageError(f'story.md line {line}: @face: expected "@face <cast>: <{" | ".join(EXPRESSIONS)}>", '
                         'e.g. "@face caligula: angry"')
    for w in who if cast_ids is not None else ():
        if w not in cast_ids:
            raise StageError(f"story.md line {line}: @face: unknown cast id {w!r} (series cast: {', '.join(cast_ids)})")
    return dict.fromkeys(who, face)


AT_X, AT_Z = (-2.0, 2.0), (-0.9, 3.0)  # @at: where an actor may stand (x range; z from the back lane to well in front of the front lane)


def parse_at(arg: str, line: int, cast_ids=None, name: str = "at") -> dict[str, tuple]:
    """@at <cast>[, <cast>]: <x> <z> [left|right|camera|away] -> {cast id: (x, z, facing or None)} for the next narration
    line: they stand there instead of where the planner would put them (spread several by giving each its own @at)."""
    who_txt, sep, rest = arg.partition(":")
    who, toks = [w.strip() for w in who_txt.split(",") if w.strip()], rest.split()
    usage = ('expected "@at <cast>: <x> <z> [left|right|camera|away] [y <n>] [scale <n>] [rot <deg>]", e.g. "@at kai: -1.2 0 right"' if name == "at"
             else f'expected "@{name} <cast>: <x> <z>", e.g. "@{name} kai: 1.2 0"')
    extra = {}
    if name == "at":  # optional tail: y <n> scale <n> rot <deg>, after the facing
        for key, lo, hi in (("rot", -180, 180), ("scale", 0.2, 4), ("y", 0, 20)):
            if key in toks[2:]:
                k = toks.index(key, 2)
                try:
                    extra[key] = float(toks[k + 1])
                except (IndexError, ValueError):
                    raise StageError(f"story.md line {line}: @at: {key} needs a number ({lo:g}..{hi:g})") from None
                if not lo <= extra[key] <= hi:
                    raise StageError(f"story.md line {line}: @at: {key} {extra[key]:g} is outside {lo:g}..{hi:g}")
                toks = toks[:k] + toks[k + 2:]
    try:
        x, z = float(toks[0]), float(toks[1])
    except (IndexError, ValueError):
        raise StageError(f"story.md line {line}: @{name}: {usage}") from None
    if not sep or not who or len(toks) > (3 if name == "at" else 2) or (len(toks) == 3 and toks[2] not in ("left", "right", "camera", "away")):
        raise StageError(f"story.md line {line}: @{name}: {usage}")
    if not AT_X[0] <= x <= AT_X[1] or not AT_Z[0] <= z <= AT_Z[1]:
        raise StageError(f"story.md line {line}: @{name}: ({x:g}, {z:g}) is off the stage (x {AT_X[0]:g}..{AT_X[1]:g}, "
                         f"z {AT_Z[0]:g}..{AT_Z[1]:g}; z 0 is the front, lower is further back)")
    for w in who if cast_ids is not None else ():
        if w not in cast_ids:
            raise StageError(f"story.md line {line}: @{name}: unknown cast id {w!r} (series cast: {', '.join(cast_ids)})")
    return dict.fromkeys(who, (x, z, toks[2] if len(toks) == 3 else None, *([extra] if extra else [])))


def parse_weather(arg: str, line: int) -> Weather | None:
    """@weather <type> [intensity] -> Weather, or None for clear. Errors name the story.md line."""
    kind, *rest = arg.split() or [""]
    if kind not in WEATHER_KINDS or len(rest) > 1 or any(r not in INTENSITIES for r in rest) or kind == "clear" and rest:
        raise StageError(f"story.md line {line}: bad directive @weather {arg.strip()} (use @weather "
                         f"{' | '.join(WEATHER_KINDS)} [{' | '.join(INTENSITIES)}, default medium]; clear takes none)")
    return None if kind == "clear" else Weather(kind=kind, intensity=rest[0] if rest else "medium")


GO_ARMY_MAX = 100000


def parse_go(arg: str, line: int) -> tuple[str, str | None, bool, int | None]:
    """@go <place> [via <route id>] [map [army N]] -> (place set id, route id or None, map?, army size or None): the cast walks to
    that place of the world, the map sliding past them over the next narration line; `map` shows the trip instead from the sky:
    banners on the two places only and a red navigation line drawn between them, and with `army N` a column of blue squads marching
    along it. Whether the place is in the world is storycheck's / the engine's business."""
    toks, usage = arg.split(), f"story.md line {line}: bad directive @go {arg.strip()} (use @go <place> [via <route id>] [map [army N]], a place of the world)"
    army = None
    if len(toks) > 2 and toks[-2] == "army" and toks[-3] == "map":
        if not toks[-1].isdigit() or not 1 <= int(toks[-1]) <= GO_ARMY_MAX:
            raise StageError(f"story.md line {line}: @go: army takes a number of people 1-{GO_ARMY_MAX}")
        army, toks = int(toks[-1]), toks[:-2]
    flag = toks[-1:] == ["map"] and len(toks) > 1
    rest = toks[:-1] if flag else toks
    if not rest or rest[0] in ("map", "via") or not re.fullmatch(r"[A-Za-z0-9_-]+", rest[0]) or len(rest) not in (1, 3) or (len(rest) == 3 and (rest[1] != "via" or not re.fullmatch(r"[a-z0-9_-]+", rest[2]))):
        raise StageError(usage)
    return rest[0], rest[2] if len(rest) == 3 else None, flag, army


def parse_mood(arg: str, line: int) -> str | None:
    """@mood <tense|dark|flashback|bright|dawn|dusk|night|off> -> the mood, or None for neutral (off). Errors name the story.md line."""
    word = arg.strip()
    if word not in (*MOODS, "off"):
        raise StageError(f"story.md line {line}: bad directive @mood {word} (use @mood {' | '.join(MOODS)} | off)")
    return None if word == "off" else word


def parse_lightning(arg: str, line: int, cast_ids=None, props=()) -> str | None:
    """@fx lightning [cast id | prop id] (arg: the text after "@fx") -> the target or None. With cast_ids, the target
    must be a series cast id or a prop kind."""
    words = arg.split()
    if words[:1] != [FX_LIGHTNING] or len(words) > 2:
        raise StageError(f'story.md line {line}: @fx lightning takes one optional target, e.g. "@fx lightning zeus"')
    target = words[1] if len(words) == 2 else None
    if target and cast_ids is not None and target not in cast_ids and target not in props:
        raise StageError(f"story.md line {line}: @fx lightning: {target!r} is neither a cast id "
                         f"({', '.join(cast_ids)}) nor a prop ({', '.join(props)})")
    return target


TRANSITIONS = {"dissolve": 10, "glitch": 10, "flash": 8, "redflash": 8, "smear": 14, "whip": 8, "zoom": 14, "fade": 12}  # @transition <kind> [frames]: default frames
FX_STAGE = {"hit": 12, "fire": 90, "smoke": 90, "sparks": 24, "explode": 45, "debris": 45, "dust": 45, "build": 90,
            "camshake": 18, "popin": 12, "popup": 45}  # @fx <kind>: default frames lasted (camshake / popin: story.camshakes / popins)
TRANSITION_FRAMES = (4, 24)
BUILD_KINDS = ("road", "tree", "lamppost", "building", "barrier")  # @fx build <kind>: what a set's road / scenery list builds up


def parse_transition(arg: str, line: int) -> dict:
    """@transition <dissolve|glitch|flash|redflash|smear|whip|zoom|fade> [frames 4-24] -> {kind, frames}"""
    words = arg.split()
    usage = f'expected "@transition <{" | ".join(TRANSITIONS)}> [frames {TRANSITION_FRAMES[0]}-{TRANSITION_FRAMES[1]}]"'
    if not words or len(words) > 2 or words[0] not in TRANSITIONS:
        raise StageError(f"story.md line {line}: @transition: {usage}")
    frames = TRANSITIONS[words[0]]
    if len(words) == 2:
        try:
            frames = int(words[1])
        except ValueError:
            raise StageError(f"story.md line {line}: @transition: frames must be a whole number ({usage})") from None
        if not TRANSITION_FRAMES[0] <= frames <= TRANSITION_FRAMES[1]:
            raise StageError(f"story.md line {line}: @transition: {frames} frames is outside {TRANSITION_FRAMES[0]}..{TRANSITION_FRAMES[1]}")
    return {"kind": words[0], "frames": frames}


HERO_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]*$")


def parse_hero(arg: str, line: int) -> str:
    """@hero <module>: the lines after it are drawn by the custom renderer <part>/hero/<module>.js (else <series>/hero/<module>.js)"""
    if not HERO_NAME.match(arg):
        raise StageError(f'story.md line {line}: @hero: expected "@hero <module>" (lowercase letters, digits, - and _), got {arg!r}')
    return arg


def hero_file(part_dir, name: str):
    """the module file of a hero shot: the part's own hero/ folder first, then the series'; None when neither has it"""
    return next((f for f in (part_dir / "hero" / f"{name}.js", part_dir.parent / "hero" / f"{name}.js") if f.is_file()), None)


def parse_flow(arg: str, line: int) -> bool:
    """@flow <on|off>: the camera glides across shot boundaries (on) or cuts as usual (off); lasts until changed"""
    if arg not in ("on", "off"):
        raise StageError(f"story.md line {line}: @flow: expected \"@flow on\" or \"@flow off\", got {arg!r}")
    return arg == "on"


def parse_stage_fx(arg: str, line: int, cast_ids=None) -> dict:
    """@fx <hit|fire|smoke|sparks|explode> [on <cast | item tag>] [at <x> <z>] [for <seconds>] -> {kind, on, at, frames}.
    A hit needs no place (it lands on the shot's subject); the others need `on` or `at`."""
    if arg.split()[0] == "popup":
        return _parse_popup(arg, line)
    if arg.split()[0] in ("camshake", "popin", "build"):
        return _parse_cam_fx(arg, line, cast_ids)
    toks, out = arg.split(), {"kind": arg.split()[0], "on": None, "at": None, "frames": FX_STAGE[arg.split()[0]]}
    usage = f'expected "@fx {out["kind"]} [on <cast | item>] [at <x> <z>] [for <seconds>]"'
    i = 1
    while i < len(toks):
        t = toks[i]
        try:
            if t == "on" and out["on"] is None:
                out["on"] = toks[i + 1]
                i += 2
            elif t == "at" and out["at"] is None:
                out["at"] = (float(toks[i + 1]), float(toks[i + 2]))
                i += 3
            elif t == "for":
                out["frames"] = round(float(toks[i + 1]) * 30)
                i += 2
            elif t == "y" and out["kind"] == "debris" and "y" not in out:
                out["y"] = float(toks[i + 1])
                i += 2
            elif t == "count" and out["kind"] == "debris" and "count" not in out:
                out["count"] = int(toks[i + 1])
                i += 2
            else:
                raise ValueError
        except (ValueError, IndexError):
            raise StageError(f"story.md line {line}: @fx {out['kind']}: {usage}") from None
    if not 0 <= out.get("y", 0) <= 40 or not 1 <= out.get("count", 1) <= 200:
        raise StageError(f"story.md line {line}: @fx debris: y 0..40, count 1..200")
    if not 1 <= out["frames"] <= 300:
        raise StageError(f"story.md line {line}: @fx {out['kind']}: for 0.04..10 seconds")
    if out["on"] and out["at"]:
        raise StageError(f"story.md line {line}: @fx {out['kind']}: give on or at, not both")
    if out["kind"] != "hit" and not (out["on"] or out["at"]):
        raise StageError(f"story.md line {line}: @fx {out['kind']}: say where: on <cast | item tag> or at <x> <z>")
    if out["at"] and (abs(out["at"][0]) > 40 or abs(out["at"][1]) > 40):
        raise StageError(f"story.md line {line}: @fx {out['kind']}: at stays within -40..40")
    if out["on"] and cast_ids is not None and out["kind"] == "hit" and out["on"] not in cast_ids:
        raise StageError(f"story.md line {line}: @fx hit: {out['on']!r} is not a cast id ({', '.join(cast_ids)})")
    return out


POPUP_COLORS = ("red", "green", "yellow", "blue", "white")
POPUP_POS = ("top", "middle", "bottom")


def _parse_popup(arg: str, line: int) -> dict:
    """@fx popup [red|green|yellow|blue|white] [top|middle|bottom] <text> [for <seconds>] -> {kind, text, color, pos, frames}"""
    toks = arg.split()[1:]
    out = {"kind": "popup", "frames": FX_STAGE["popup"], "color": "red", "pos": "middle"}
    usage = 'expected "@fx popup [red|green|yellow|blue|white] [top|middle|bottom] <text> [for <seconds>]"'
    try:
        if "for" in toks:
            k = toks.index("for")
            out["frames"] = round(float(toks[k + 1]) * 30)
            if toks[k + 2:]:
                raise ValueError
            toks = toks[:k]
        while toks and (toks[0] in POPUP_COLORS or toks[0] in POPUP_POS):
            word = toks.pop(0)
            out["color" if word in POPUP_COLORS else "pos"] = word
    except (ValueError, IndexError):
        raise StageError(f"story.md line {line}: @fx popup: {usage}") from None
    out["text"] = " ".join(toks)
    if not out["text"] or len(out["text"]) > 60:
        raise StageError(f"story.md line {line}: @fx popup: the text is 1-60 characters ({usage})")
    if not 1 <= out["frames"] <= 300:
        raise StageError(f"story.md line {line}: @fx popup: for 0.04..10 seconds")
    return out


def _parse_cam_fx(arg: str, line: int, cast_ids=None) -> dict:
    """@fx camshake [<intensity 0.05..1>] [for <seconds>] -> {kind, intensity, frames};
    @fx popin <cast> [for <seconds>] -> {kind, on, frames}"""
    kind, *toks = arg.split()
    out = {"kind": kind, "frames": FX_STAGE[kind]}
    usage = {"camshake": 'expected "@fx camshake [<0.05..1>] [for <seconds>]"',
             "build": f'expected "@fx build <{" | ".join(BUILD_KINDS)}> [for <seconds>]"'}.get(kind, 'expected "@fx popin <cast id> [for <seconds>]"')
    try:
        if "for" in toks:
            k = toks.index("for")
            out["frames"] = round(float(toks[k + 1]) * 30)
            toks = toks[:k] + toks[k + 2:]
        if kind == "camshake":
            out["intensity"] = float(toks.pop(0)) if toks else 0.6
        elif kind == "build":
            out["what"] = toks.pop(0)
            if out["what"] not in BUILD_KINDS:
                raise ValueError
        else:
            out["on"] = toks.pop(0)
        if toks:
            raise ValueError
    except (ValueError, IndexError):
        raise StageError(f"story.md line {line}: @fx {kind}: {usage}") from None
    top = 300 if kind in ("camshake", "build") else 90
    if not 1 <= out["frames"] <= top:
        raise StageError(f"story.md line {line}: @fx {kind}: for 0.04..{top / 30:g} seconds")
    if kind == "camshake" and not 0.05 <= out["intensity"] <= 1:
        raise StageError(f"story.md line {line}: @fx camshake: intensity 0.05..1")
    if kind == "popin" and cast_ids is not None and out["on"] not in cast_ids:
        raise StageError(f"story.md line {line}: @fx popin: {out['on']!r} is not a cast id ({', '.join(cast_ids)})")
    return out


def _is_directive(line: str) -> bool:
    return line.lstrip().startswith("@")


def strip_directives(md: str) -> str:
    lines = md.replace("\r\n", "\n").split("\n")
    return "\n".join(spoken(line) for line in lines if not _is_directive(line))


def mark_directives(md: str) -> tuple[str, list[tuple[int, str]]]:
    """Like strip_directives, but leaves a marker token where each directive was.

    Returns (text, [(line number, directive without the @)]). Run clean_markdown on the text: it yields the
    same words as prep's script plus the marker tokens, and markers inside dropped blocks vanish with them. Every text
    line ends in an "L<line number>" marker: the words before it are that story.md line's.
    """
    out, found, close = [], [], False
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        if _is_directive(line):
            out.append(MARKER.format(len(found)))
            found.append((no, line.strip()[1:]))
            head = line.strip()[1:].split(None, 2)[:2]
            close = close or head[:1] in (["do"], ["face"], ["cam"], ["at"], ["to"], ["transition"], ["hero"], ["go"]) or (
                head[:1] == ["fx"] and head[1:2] and head[1] in FX_STAGE)
        else:
            twist = TWIST_PREFIX.match(line)
            line = spoken(line)
            if twist:  # "!! [kai:] text" -> "⟦!⟧ text", as a twist line always was
                line = re.sub(r"^([ \t]*)", lambda m: m[1] + MARKER.format("!") + " ", line, count=1)
            if line.strip():
                line = f"{line} {MARKER.format(f'L{no}')}"
            if close and line.strip():  # an @do covers exactly the next text line
                line, close = f"{line} {MARKER.format('/')}", False
            out.append(line)
    return "\n".join(out), found


def check_do(md: str, props=(), actions=()) -> None:
    """syntax, actions and props of every @do line (cast ids are checked by the shots stage)"""
    for no, d in mark_directives(md)[1]:
        name, _, arg = d.partition(" ")
        if name == "do":
            parse_do(arg, no, props=props, actions=actions)


def clean_markdown(md: str) -> str:
    s = md.replace("\r\n", "\n")
    s = re.sub(r"^ {0,3}(```|~~~).*?^ {0,3}\1[^\n]*$", "", s, flags=re.M | re.S)  # fenced code: dropped
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"<[^>\n]+>", "", s)                                              # HTML tags
    s = re.sub(r"^ {0,3}#{1,6}([ \t].*)?$", "", s, flags=re.M)                   # headings: dropped
    s = re.sub(r"^ {0,3}([-*_])( *\1){2,} *$", "", s, flags=re.M)                # horizontal rules
    s = re.sub(r"^ {0,3}\[[^\]]+\]:.*$", "", s, flags=re.M)                      # link reference definitions
    s = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", s)                                   # images: dropped
    s = re.sub(r"\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])", r"\1", s)                  # links: keep text
    s = re.sub(r"`([^`]*)`", r"\1", s)                                           # inline code: keep text
    s = re.sub(r"^[ \t]*>+ ?", "", s, flags=re.M)                                # blockquotes
    s = re.sub(r"^[ \t]*([-*+]|\d+[.)])[ \t]+", "", s, flags=re.M)               # list markers
    s = re.sub(r"(\*\*|__|~~)(.+?)\1", r"\2", s)                                 # bold, strike
    s = re.sub(r"\*(.+?)\*", r"\1", s)                                           # italic *
    s = re.sub(r"(?<!\w)_(.+?)_(?!\w)", r"\1", s)                                # italic _ (not snake_case)
    s = s.translate(QUOTES)
    paragraphs = (" ".join(p.split()) for p in re.split(r"\n\s*\n", s))
    return "\n\n".join(p for p in paragraphs if p)


def respell(text: str, pronunciations: dict[str, str]) -> str:
    """the voice's text: each whole word in pronunciations (case-sensitive) swapped for its respelling, punctuation
    kept ("Negro." -> "Neh-groh.")"""
    for word, say in pronunciations.items():
        text = re.sub(rf"(?<![\w-]){re.escape(word)}(?![\w-])", lambda _: say, text)
    return text


def pronunciations(part_dir: Path) -> dict[str, str]:
    """the series' voice.pronunciations ({} without a series)"""
    return load_series(part_dir.parent / "series.json").voice.pronunciations if series_exists(part_dir.parent) else {}


def extra_inputs(part_dir: Path) -> dict:
    """the only series.json field prep uses (hashed instead of the whole file: approvals, new parts don't count)"""
    return {"pronunciations": pronunciations(part_dir)}


def estimate_seconds(text: str) -> float:
    return len(text.split()) / WPM * 60


def run(part_dir: Path) -> None:
    story = part_dir / "story.md"
    if not story.exists():
        raise StageError("story.md not found")
    md = canon(story.read_text(encoding="utf-8"))
    check_do(md, prop_kinds(library_of(part_dir)), custom_actions(library_of(part_dir)))
    text = clean_markdown(strip_directives(md))
    if not text:
        raise StageError("story.md has no body text (only a title?)")
    atomic_write_text(part_dir / "script-for-tts.txt", respell(text, pronunciations(part_dir)) + "\n")
    secs = estimate_seconds(text)
    print(f"words: {len(text.split())}, estimated duration: {secs:.1f} s at {WPM} wpm")
    if secs > MAX_SECONDS:
        print(f"warning: estimated {secs:.1f} s is over {MAX_SECONDS} s")
