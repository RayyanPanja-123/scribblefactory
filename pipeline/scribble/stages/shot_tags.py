"""story.md -> per-word directive tags: the Tag record, tag_words and the mood / punctuation faces."""

import re
from typing import NamedTuple
from ..schemas import (ITEM_ACTIONS, Prop)
from .prep import (FX_STAGE, parse_stage_fx, parse_transition, parse_flow, parse_hero, ITEM_MOVES, item_state_ok, parse_item, parse_cam, parse_at, parse_go, FX_LIGHTNING, FX_MODES, MARKER_RE, clean_markdown, mark_directives, parse_do, parse_chase, chase, parse_herd, parse_mob, herd, parse_face, parse_hold, parse_lightning, parse_look, parse_mood, parse_ride, parse_weather, ride)
from .. import background_music
from .runner import StageError
from .shot_parts import (FAST_SPEED, FPS, MIN_GAP, apply_cam, apply_looks, cam_focus, check_prop_needs,  # noqa: F401
                         line_spans, music_cues, settle_elevation, stage_effects)  # FAST_SPEED: tests read shots.FAST_SPEED
from .shot_base import (DEFAULT_SET, EXPRESSIONS, MAX_CAST, MAX_DOGS, MAX_ON_STAGE, MAX_RUNNERS, PUNCT_FACES, token)
from .shot_extras import parse_crowd, parse_crowd_look, parse_crowd_weapon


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
    hero: "tuple | None" = None  # @hero: (story.md line, module name) for the words of the line after it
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
    transition, fx_now, mob, go, hero = None, (), None, None, None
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
                            herds={k: dict(v) for k, v in herds.items()}, transition=transition, fxs=fx_now, mob=mob, go=go, flow=flow, hero=hero))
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
            do = face = cam = at = to = transition = go = hero = None  # the @do / @face / @cam / @at / @to / @transition / @go / @hero line is over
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
            elif name == "hero":
                hero = (line, parse_hero(arg, line))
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
                                 f"@dogs 0-{MAX_DOGS}, @fx {' | '.join(FX_MODES)} | lightning [target] | {' | '.join(FX_STAGE)} [on <id>] [at x z] [for s], @transition <kind> [frames], @hero <module>, @flow <on|off>, "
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
