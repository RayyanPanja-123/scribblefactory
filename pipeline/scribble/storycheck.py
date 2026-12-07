"""check-story: story.md checked against its series before any voice or timing exists.

Reports, with story.md line numbers: unknown @ directives and bad arguments, unknown cast ids, sets, actions and
props, @item (unknown item, reserved words, a state the item lacks, a tag not on stage), @do conflicts (actor not on
stage, target with its own action, an item move for an item not on stage,
an @do with no line to apply to or replaced before it was used), cast not approved yet, and words changed against an
existing script-for-tts.txt (an existing voice.mp3 would no longer match). Plus the word count and estimated duration:
words / the words per second measured over the library's finished parts (qa.json runtime; FALLBACK_WPS without any),
plus the tail and the silent end screen, with a warning outside MIN_RUNTIME_S..MAX_RUNTIME_S. And warnings when narration opens on a
date or backstory, or ends on a spoken sign-off (the end screen says "Follow for more"; the voice never does).
Problems mean the pipeline would fail or produce a wrong video; warnings do not stop anything.
"""

import difflib
import json
import re
from pathlib import Path

from . import sfx as sfx_lib
from . import background_music, settings
from .io import (CREATURE_HINT, all_parts, library_of, part_id_of, storage_root, cast_body_problems, creature_bodies, creature_wardrobe, custom_actions, load_part, load_series,
                 part_exists, prop_kinds, set_kinds, unknown_cast_props, wardrobe_slots, world_object_kinds, load_worlds)
from .autodirect import parse_beat
from .directives import canon, plain_result
from .schemas import ACTIONS, HAND_RIGS, ITEM_ACTIONS, actions_with
from .stages.finish import MAX_RUNTIME_S, MIN_RUNTIME_S
from .stages.prep import (FX_STAGE, parse_stage_fx, parse_transition, parse_flow, voice_speed, ITEM_MOVES, item_state_ok, parse_item, FX_LIGHTNING, FX_MODES, MAX_LIGHTNING, TWIST_PREFIX, clean_markdown, parse_do, spoken,
                          parse_at, parse_cam, parse_go, parse_chase, chase, parse_herd, parse_face, parse_hold, parse_lightning, parse_look, parse_mood, parse_ride, parse_weather, ride,
                          parse_pace, parse_pause, respell, speakers, strip_directives, RIDE_ACTIONS)
from .stages.runner import StageError
from .stages.shots import (ACTION_FACE, DEFAULT_CAST_SIZE, EXPRESSIONS, MAX_CAST, MAX_DOGS, MAX_ON_STAGE,
                           MAX_RUNNERS, parse_crowd, parse_crowd_look, parse_mob, parse_crowd_weapon, plan_part, token)
from .validate import END_SCREEN_S, TAIL_S

DIRECTIVES = ("set", "cast", "dogs", "car", "fx", "do", "look", "hold", "ride", "chase", "herd", "mob", "crowd", "crowd-look", "crowd-weapon", "runners", "weather", "mood", "sfx", "face", "at", "to", "go", "cam", "transition", "flow", "background-music", "item", "pause", "pace", "voice-speed", "beat")
LINE_PREFIX = re.compile(r"^story\.md line [0-9]+: ")
FALLBACK_WPS = 2.6  # words per second before any part has been finished
# a first line that opens on a date or backstory instead of the hook
SLOW_OPEN = re.compile(r"^\W*(once upon|(in|on|by|during|back in) (the (year|summer|winter|spring|autumn|fall) (of )?)?"
                       r"(the )?(early |late )?(\d{3,4}|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|"
                       r"eighteen|nineteen|twenty|january|february|march|april|may|june|july|august|september|"
                       r"october|november|december)\b)", re.I)


def measured_wps(library: Path) -> float:
    """words per second of speech over every finished part's qa.json runtime, else FALLBACK_WPS"""
    words = seconds = 0.0
    for f in (f for _, pdir in all_parts(library) if (f := pdir / "qa.json").is_file()):
        try:
            r = json.loads(f.read_bytes()).get("runtime") or {}
            words, seconds = words + r["words"], seconds + r["speech_seconds"]
        except (ValueError, KeyError, TypeError):
            continue
    return words / seconds if words and seconds else FALLBACK_WPS


def estimate_runtime(words: int, wps: float) -> float:
    """seconds of video for this many words: the speech, the short tail, then the silent end screen"""
    return round(words / wps + TAIL_S + END_SCREEN_S, 1)


def slow_open(md: str) -> tuple[int, str] | None:
    """(line number, text) of the first narration line when it opens on a date or backstory, else None"""
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        if line.lstrip().startswith("@"):
            continue
        text = clean_markdown(spoken(line))
        if text:
            return (no, text) if SLOW_OPEN.match(text) else None
    return None


# a closing line that asks for a follow or teases the next part: the end screen does that now, silently
SIGN_OFF = re.compile(r"to be continued|on my (profile|channel|page)|\bpart (\d+|one|two|three|four|five|six|seven|"
                      r"eight|nine|ten|next)\b.*\b(up|out|coming|next)\b|follow (me )?for (more|part)", re.I)


def spoken_sign_off(md: str) -> tuple[int, str] | None:
    """(line number, text) of the last narration line when it is a sign-off ("To be continued.", "Part two is on my
    profile."), else None"""
    last = None
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        if not line.lstrip().startswith("@") and (text := clean_markdown(spoken(line))):
            last = (no, text)
    return last if last and SIGN_OFF.search(last[1]) else None


def _words_by_line(md: str) -> list[int]:
    """story.md line number of each script word, or [] when a line-by-line read disagrees with the whole-file one
    (markdown spanning lines). ponytail: per-line approximation, enough to point at the edited line."""
    out = []
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        if not line.lstrip().startswith("@"):
            out += [no] * len(clean_markdown(spoken(line)).split())
    return out if len(out) == len(clean_markdown(strip_directives(md)).split()) else []


def _changed_words(old: list[str], new: list[str], lines: list[int]) -> list[tuple[int | None, str]]:
    found = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=old, b=new, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        was, now = " ".join(old[i1:i2]) or "(nothing)", " ".join(new[j1:j2]) or "(nothing)"
        at = min(j1, len(new) - 1)
        found.append((lines[at] if lines and at >= 0 else None, f"word {j1 + 1}: {was!r} -> {now!r}"))
    return found


# problems that name a library item or cast member that does not exist (yet): (kind, pattern). The dashboard groups
# them and offers to make the item. Keep in step with the messages above and in prep / shots / sfx.
MISSING = [
    ("cast", re.compile(r"unknown (?:cast id|target) '?([a-z0-9_, -]+?)'? \(")),
    ("set", re.compile(r"unknown set '([^']+)'")),
    ("prop", re.compile(r"unknown prop '([^']+)'")),
    ("prop", re.compile(r"bad directive @crowd-weapon [a-z0-9_-]+: ([a-z0-9_-]+) \(")),
    ("item", re.compile(r"unknown World Item '([^']+)'")),
    ("action", re.compile(r"unknown action '([^']+)'")),
    ("look", re.compile(r"^@look: ([a-z0-9_-]+) has no look '([^']+)'")),
    ("sound", re.compile(r"unknown sound '([^']+)'")),
    ("wardrobe", re.compile(r"unsupported wardrobe item ([a-z0-9_-]+)\)")),
    ("unapproved", re.compile(r"^cast ([a-z0-9_-]+) is not approved yet")),
]


def tag_missing(issue: dict) -> dict:
    """issue + "missing": {"kind", "ids", "owner"} when its message names something that does not exist"""
    for kind, rx in MISSING:
        if m := rx.search(issue["message"]):
            owner, ids = (m[1], [m[2]]) if kind == "look" else (None, [x.strip() for x in m[1].split(",") if x.strip()])
            return {**issue, "missing": {"kind": kind, "ids": ids, "owner": owner}}
    return issue


def check_story_plain(part_dir: Path) -> dict:
    """check_story with every message in plain words and the new directive names (what the app and the CLI show)"""
    return plain_result(check_story(part_dir, strict=True), DIRECTIVES)


def check_story(part_dir: Path, strict: bool = False) -> dict:
    """{"ok", "problems": [{"line", "message"}], "warnings": [...], "words", "seconds"}. strict is kept for the callers
    (the Check button, the CLI) and changes nothing: thin staging is only ever a "staging:" warning, and a plain or
    @beat story gets none (the planner stages it, autodirect.py)"""
    problems, warnings = [], []
    bad = lambda line, msg: problems.append({"line": line, "message": msg})
    story = part_dir / "story.md"
    if not story.is_file():
        bad(None, "story.md not found")
        return {"ok": False, "problems": problems, "warnings": warnings, "words": 0, "seconds": 0.0, "wps": FALLBACK_WPS}
    md = canon(story.read_text(encoding="utf-8"))
    series = load_series(part_dir.parent / "series.json")
    library = library_of(part_dir)
    props, sets, actions = prop_kinds(library), list(set_kinds(library)), custom_actions(library)
    ids = [c.id for c in series.cast]
    if not ids:
        bad(None, f"series {series.slug} has no cast: add some with cast-add")
    for u in unknown_cast_props(series.cast, library):
        bad(None, f"cast holds a prop that is not in library/props.json: {u}")
    for u in cast_body_problems(series.cast, library):
        bad(None, f"cast body: {u}")
    bodies = creature_bodies(library)
    creatures = creature_wardrobe(series.cast, bodies)
    handless = {c.id: f"a {bodies[c.body][0]}" for c in series.cast
                if c.body in bodies and bodies[c.body][0] not in HAND_RIGS}
    for c in series.cast:  # flame is drawn on creatures only: on a humanoid (own look or a named one) it is left out
        if bodies.get(c.body, ("humanoid",))[0] == "humanoid":
            for look, m in [(None, c), *c.looks.items()]:
                if (m.flame not in (None, "off")) or m.flame_color:
                    warnings.append({"line": None, "message": f"{c.id} is a humanoid: "
                                     f"{'look ' + repr(look) if look else 'its own look'} sets a flame, which is only "
                                     "drawn on creatures (horse, cat...)"})
    for cid, (rig, worn) in creatures.items():
        for look, items in worn.items():
            if items:
                warnings.append({"line": None, "message": f"{cid} is a {rig}, not a humanoid: "
                                 f"{'look ' + repr(look) if look else 'its own look'} puts on {', '.join(items)}, which "
                                 f"is not drawn ({CREATURE_HINT})"})

    said = speakers(md)  # "kai: line": spoken by a cast member, not the narrator
    for no, sid in sorted(said.items()):
        if sid not in ids:
            bad(no, f"unknown cast id {sid} (a line starting \"{sid}: \" is spoken by cast member {sid}; "
                    f"series cast: {', '.join(ids) or '-'})")
    tts_part = part_exists(part_dir) and load_part(part_dir / "part.json").voice_source == "tts"
    if tts_part:
        s = settings.load(library)
        narrator = series.voice.tts.id if series.voice.tts else s["tts_voice"]
        if narrator not in s["tts_voices"]:
            bad(None, f"narrator TTS voice {narrator!r} is not one of the server's voices (scribble tts-voices)")
        for c in series.cast:
            if c.id not in said.values():
                continue
            if c.voice is None:
                warnings.append({"line": min(n for n, x in said.items() if x == c.id), "message":
                                 f"{c.id} speaks but has no TTS voice: the narrator's voice reads their lines "
                                 f"(cast-voice {series.slug} {c.id} <voice id>)"})
            elif c.voice.id not in s["tts_voices"]:
                bad(None, f"{c.id}'s TTS voice {c.voice.id!r} is not one of the server's voices (scribble tts-voices)")

    sounds = sfx_lib.by_id(library)
    cast, pending_do, pending_strike, strikes = tuple(ids[:DEFAULT_CAST_SIZE]), None, None, 0
    pending_sfx, n_sfx, pending_face, pending_cam, pending_at = [], 0, None, None, None
    pending_go, after_go, worlds = None, None, load_worlds(library).worlds  # @go: (line, place, route) not yet on a text line; where the last @go led (line, place)
    cur_set, fresh_set = None, True  # a set's first narration line opens on the establishing wide
    objects, items = world_object_kinds(library), {}  # @item: tag -> World Item id, reset by a set change
    held, inside = {}, {}  # pickup: tag -> who holds it; enter: cast id -> the tag it sits in (both reset with items)
    items_used, prop_ids = False, set(props)
    cam_lines = []  # every @cam line, in order (each forces one shot: _cam_repeats pairs them up)
    rides, ride_warned = {}, set()  # @ride: rider -> mount (kept across @set); warnings already given (no repeats)
    after_ascend = None  # (line, amount) of a big / epic ascend whose next line has not been seen yet
    chases, chase_warned = {}, set()  # @chase: creature -> its targets (kept across @set); (creature, kind) warned once
    first_seen: dict[str, int] = {}  # cast id -> first line it is on stage
    idle, used = {}, set()  # this scene (until a @set or @cast change): cast id -> first line on stage unused / those used

    def flush():  # a scene ends: whoever stood there without speaking, acting or being named should not be on stage
        for c, n in idle.items():
            warnings.append({"line": n, "message": f"{c} is on stage but never speaks, acts or is named before the scene "
                                                   "changes: @cast only who is in the place, add the rest on their entrance line"})
        idle.clear(); used.clear()
    for no, line in enumerate(md.replace("\r\n", "\n").split("\n"), 1):
        s = line.strip()
        if s.startswith("@"):
            name, _, arg = s[1:].partition(" ")
            arg = arg.strip()
            try:
                if name not in DIRECTIVES:
                    bad(no, f"unknown directive @{name} (use {', '.join('@' + d for d in DIRECTIVES)})")
                elif name == "set":
                    if arg not in sets:
                        bad(no, f"unknown set {arg!r} (sets: {', '.join(sets)})")
                    elif arg != cur_set:
                        flush()
                        cur_set, fresh_set, items, held, inside = arg, True, {}, {}, {}
                elif name == "cast":
                    new = tuple(x.strip() for x in arg.split(",") if x.strip())
                    unknown = [x for x in new if x not in ids]
                    if not new:
                        bad(no, "@cast needs at least one cast id")
                    elif unknown:
                        bad(no, f"unknown cast id {', '.join(unknown)} (series cast: {', '.join(ids) or '-'})")
                    elif len(new) > MAX_CAST:
                        bad(no, f"@cast: {len(new)} on stage, at most {MAX_CAST} fit ({MAX_ON_STAGE} in front, "
                                f"{MAX_ON_STAGE} behind; split the scene, or use @crowd for a group in the background)")
                    else:
                        if new != cast:
                            flush()
                        cast = new
                elif name == "dogs" and not (arg.isdigit() and int(arg) <= MAX_DOGS):
                    bad(no, f"@dogs takes 0-{MAX_DOGS}, got {arg!r}")
                elif name == "runners" and not (arg.isdigit() and int(arg) <= MAX_RUNNERS):
                    bad(no, f"@runners takes 0-{MAX_RUNNERS}, got {arg!r}")
                elif name == "fx" and arg.split()[:1] == [FX_LIGHTNING]:
                    target = parse_lightning(arg, no, ids, props)
                    strikes += 1
                    if strikes == MAX_LIGHTNING + 1:
                        bad(no, f"@fx lightning: at most {MAX_LIGHTNING} per part (keep it for the big beats)")
                    if pending_strike:
                        bad(pending_strike[0], f"@fx lightning is replaced by the one on line {no} before any text "
                                               "line uses it")
                    pending_strike = (no, target)
                elif name == "fx" and arg.split()[:1] and arg.split()[0] in FX_STAGE:
                    parse_stage_fx(arg, no, ids)
                elif name == "fx" and arg not in FX_MODES:
                    bad(no, f"@fx takes {' | '.join(FX_MODES)} | lightning [target] | {' | '.join(FX_STAGE)}, got {arg!r}")
                elif name == "transition":
                    parse_transition(arg, no)
                elif name == "flow":
                    parse_flow(arg, no)
                elif name == "weather":
                    parse_weather(arg, no)
                elif name == "mood":
                    parse_mood(arg, no)
                elif name == "face":
                    parse_face(arg, no, ids)
                    pending_face = no
                elif name == "at":
                    parse_at(arg, no, ids)
                    pending_at = no
                elif name == "to":
                    parse_at(arg, no, ids, "to")
                    pending_at = no
                elif name == "go":
                    place, route, _map, _army = parse_go(arg, no)
                    if pending_go:
                        bad(pending_go[0], f"@go is replaced by the @go on line {no} before any text line uses it")
                    pending_go = (no, place, route)
                    world = next((w for w in worlds if any(p.set == cur_set for p in w.places)), None)
                    if world is None:
                        bad(no, f"@go: {cur_set or 'the set'} is no place of any world (make one on the Worlds page)")
                    elif place not in [p.set for p in world.places]:
                        bad(no, f"@go: {place!r} is no place of world {world.id} (places: {', '.join(p.set for p in world.places)})")
                    elif place == cur_set:
                        bad(no, f"@go: the cast is at {place} already")
                    elif route and not any(r.id == route and {r.start, r.end} == {cur_set, place} for r in world.routes):
                        bad(no, f"@go: no route {route!r} between {cur_set} and {place} (routes: {', '.join(r.id for r in world.routes) or 'none'})")
                elif name == "cam":
                    spec = parse_cam(arg, no)
                    if pending_cam:
                        bad(pending_cam[0], f"@cam is replaced by the @cam on line {no} before any text line uses it")
                    pending_cam = (no, spec)
                    cam_lines.append(no)
                elif name == "sfx":
                    sid, _vol = sfx_lib.parse_sfx(arg, no, list(sounds))
                    n_sfx += 1
                    if n_sfx == sfx_lib.MAX_WRITTEN + 1:
                        bad(no, f"@sfx: at most {sfx_lib.MAX_WRITTEN} per part (only where the moment needs one)")
                    if not (sfx_lib.sfx_dir(library) / sounds[sid].file).is_file():
                        warnings.append({"line": no, "message": f"@sfx {sid}: {sounds[sid].file} is missing from "
                                                                 "library/sfx/ (left out of the mix)"})
                    pending_sfx.append(no)
                elif name == "beat":
                    _, junk = parse_beat(arg, {token(c.name): c.id for c in series.cast} | {token(i): i for i in ids},
                                         {*ACTIONS, *(k for k, v in actions.items() if not v.requires_prop)})
                    if junk:
                        warnings.append({"line": no, "message": f"@beat: {', '.join(junk)} mean nothing here (use a "
                                                                 "weather, a mood, an action id or a cast id)"})
                elif name == "voice-speed":
                    voice_speed(md)
                elif name in ("pause", "pace"):
                    (parse_pause if name == "pause" else parse_pace)(arg, no)
                    if not tts_part:
                        warnings.append({"line": no, "message": f"@{name} only shapes a TTS voice: this part's voice "
                                                                 "is recorded (set-voice-source ... tts)"})
                elif name == "background-music":
                    track, _volume = background_music.parse(arg, no)
                    if track and not background_music.path(track).is_file():
                        bad(no, f"@background-music {track}: file is missing from assets/music/stickman-history-shorts/")
                elif name == "car":
                    bad(no, "@car is gone: a car is a World Item now (@item ride: car stage, then @do <cast>: enter ride, "
                            "and @do ride: drive left to drive them away; @do <cast>: exit ride gets out)")
                elif name == "crowd":
                    parse_crowd(arg, no)
                elif name == "crowd-look":
                    parse_crowd_look(arg, no, wardrobe_slots(library))
                elif name == "crowd-weapon":
                    parse_crowd_weapon(arg, no, props)
                elif name == "look":
                    parse_look(arg, no, {c.id: list(c.looks) for c in series.cast}, creatures)
                elif name == "hold":
                    parse_hold(arg, no, ids, props, handless)
                elif name == "ride":
                    rides = ride(rides, *parse_ride(arg, no, ids, creatures), no)
                elif name == "chase":
                    chases = chase(chases, *parse_chase(arg, no, ids, creatures))
                elif name == "herd":
                    parse_herd(arg, no, bodies)
                elif name == "mob":
                    parse_mob(arg, no)
                elif name == "item":
                    op = parse_item(arg, no, objects, ids)
                    if op.op == "remove" and items.pop(op.tag, None) is None:
                        bad(no, f"@item: {op.tag} is not on stage")
                    elif op.op == "state":
                        item_state_ok(op, no, objects, items)
                    elif op.op == "place":
                        items[op.tag], items_used = op.object, True
                        if (o := objects.get(op.object)) and o.prop and o.prop not in prop_ids:
                            bad(no, f"@item: {op.object} is held as prop {o.prop!r}, which is not a prop "
                                    "on the Props page")
                    if op.op in ("remove", "place"):  # gone (or replaced): nobody holds it or sits in it
                        held.pop(op.tag, None)
                        inside = {c: g for c, g in inside.items() if g != op.tag}
                elif name == "do":
                    clauses = parse_do(arg, no, ids, props, actions)
                    for c in clauses:
                        if c.action == "don" and wardrobe_slots(library).get(c.prop) not in ("headwear", "back"):
                            bad(no, f"@do: don {c.prop!r} is not a headwear or back wardrobe item (add it on the Wardrobe page)")
                        elif c.action in ITEM_MOVES and c.who[0] not in items:
                            bad(no, f"@do: {c.who[0]} is not an item on stage (place it first: @item {c.who[0]}: <item>)")
                        elif c.action in ITEM_ACTIONS:
                            _check_item_do(no, c, items, objects, held, inside, handless, bad)
                        elif any(w in inside for w in c.who):
                            w = next(w for w in c.who if w in inside)
                            bad(no, f"@do: {w} is inside {inside[w]} (exit first: @do {w}: exit {inside[w]})")
                    if pending_do:  # several @do before one narration line all apply, each to its own target
                        seen = {w for c in pending_do[1] for w in c.who}
                        if dup := next((w for c in clauses for w in c.who if w in seen), None):
                            bad(no, f"@do: two @do for {dup} on one line (put both in one @do, or move one to its own line)")
                        pending_do = (pending_do[0], [*pending_do[1], *clauses])
                    else:
                        pending_do = (no, clauses)
            except StageError as e:
                bad(no, LINE_PREFIX.sub("", str(e)))
            continue
        if not clean_markdown(spoken(line)):
            continue  # blank, heading or other markup without spoken words
        if (sid := said.get(no)) in ids and sid not in cast:
            warnings.append({"line": no, "message": f"{sid} says this line but is not on stage (@cast {', '.join(cast)}):"
                                                     " the voice plays, nobody's mouth moves"})
        for cid in cast:  # riders too: they are on screen
            first_seen.setdefault(cid, no)
            if cid not in used:
                idle.setdefault(cid, no)
        named = set(re.findall(r"[a-z0-9_]+", line.lower())) | {said.get(no)}
        for cid in named & set(cast):
            used.add(cid); idle.pop(cid, None)
        for r, m in rides.items():  # each warning once per rider
            if r in cast and m not in cast and (r, "off") not in ride_warned:
                ride_warned.add((r, "off"))
                warnings.append({"line": no, "message": f"{r} rides {m}, which is not on stage here (@cast "
                                                        f"{', '.join(cast)}): {r} stands on foot"})
        for c, targets in chases.items():  # a chase that has nobody to run after (or nobody running) is no chase here
            if c in cast and not any(t in cast for t in targets) and (c, "targets") not in chase_warned:
                chase_warned.add((c, "targets"))
                warnings.append({"line": no, "message": f"{c} chases {', '.join(targets)}, but none of them is on stage "
                                                        f"here (@cast {', '.join(cast)}): {c} just stands there"})
        if pending_do:
            for c in pending_do[1]:
                for w in c.who:
                    if rides.get(w) in cast and w in cast and c.action not in RIDE_ACTIONS:
                        warnings.append({"line": pending_do[0], "message": f"@do {w}: {c.action}, but {w} rides "
                                         f"{rides[w]}: in the saddle only {', '.join(RIDE_ACTIONS)} (it stays idle; "
                                         f"move the mount instead, or \"@ride {w}: none\" first)"})
            for c in pending_do[1]:
                for w in (*c.who, c.target):
                    if w in cast:
                        used.add(w); idle.pop(w, None)
            _check_do(*pending_do, cast, bad)
            pending_do = None
        if pending_cam:
            cno, spec = pending_cam
            if spec.get("angle") == "over_shoulder" and len(cast) < 2:
                warnings.append({"line": cno, "message": f"@cam over_shoulder needs two on stage (@cast {', '.join(cast)}): "
                                                         "the planner picks the angle instead"})
            if spec.get("fast") and (spec.get("move") == "hold" or ("move" not in spec and not TWIST_PREFIX.match(line))):
                warnings.append({"line": cno, "message": "@cam fast has no move (give one, e.g. push_in): fast is ignored"})
            if fresh_set and spec.get("angle", "wide") != "wide":
                warnings.append({"line": cno, "message": f"@cam {spec['angle']} replaces the establishing wide of this "
                                                         "set's first line"})
        if after_go and not (cur_set == after_go[1] and fresh_set):  # the walk ends at a place: the next line is a @set there
            warnings.append({"line": after_go[0], "message": f"@go {after_go[1]}: the next line is not at {after_go[1]} (follow with @set {after_go[1]}, or the "
                                                              "view snaps back to the old place)"})
        after_go = (pending_go[0], pending_go[1]) if pending_go else None
        pending_go = None
        if after_ascend and not fresh_set:  # a big / epic climb: the next line comes back down (same amount) or cuts to another shot
            a_no, amt, world = after_ascend
            cam = pending_cam[1] if pending_cam else None
            if cam is None:
                warnings.append({"line": a_no, "message": "@cam ascend big / epic / on world: no @cam on the next line, so the view "
                                                          "snaps back to the ground (follow with @cam wide descend, same amount)"})
            elif cam.get("move") == "descend" and world != (cam.get("on") == "world"):
                warnings.append({"line": pending_cam[0], "message": f"@cam descend: the ascend on line {a_no} is "
                                                                    f"{'on world' if world else 'not on world'}, so give descend "
                                                                    f"{'on world too' if world else 'no on world'} or the cut jumps"})
            elif cam.get("move") == "descend" and not world and cam.get("amount", 1.0) != amt:
                warnings.append({"line": pending_cam[0], "message": f"@cam descend: the ascend on line {a_no} climbed "
                                                                    f"{amt:g}x, so give descend the same big / epic or the cut jumps"})
        after_ascend = (pending_cam[0], pending_cam[1].get("amount", 1.0), pending_cam[1].get("on") == "world")             if pending_cam and pending_cam[1].get("move") == "ascend"             and (pending_cam[1].get("amount", 1.0) >= 2.0 or pending_cam[1].get("on") == "world") else None
        pending_sfx, pending_face, pending_cam, pending_at, fresh_set = [], None, None, None, False
        if pending_strike:
            if pending_strike[1] in ids and pending_strike[1] not in cast:
                bad(pending_strike[0], f"@fx lightning: {pending_strike[1]} is not on stage on the next line "
                                       f"(@cast {', '.join(cast)})")
            pending_strike = None
    if pending_do:
        bad(pending_do[0], "@do has no text line after it to apply to")
    if pending_strike:
        bad(pending_strike[0], "@fx lightning has no text line after it to strike on")
    if pending_face:
        bad(pending_face, "@face has no narration line after it")
    if pending_at:
        bad(pending_at, "@at / @to has no narration line after it")
    if pending_cam:
        bad(pending_cam[0], "@cam has no narration line after it")
    if pending_go:
        bad(pending_go[0], "@go has no narration line after it")
    if cam_lines and not problems:
        warnings += _cam_repeats(part_dir, cam_lines)
    if not problems:
        warnings += _plan_notes(part_dir)
    for no in pending_sfx:
        bad(no, "@sfx has no narration line after it to play on")

    flush()
    approved = {c.id for c in series.cast if c.approved_at}
    for cid, no in first_seen.items():
        if cid in ids and cid not in approved:
            bad(no, f"cast {cid} is not approved yet (cast-sheet {series.slug}, then approve-cast {series.slug} {cid})")

    script = clean_markdown(strip_directives(md))
    words = script.split()
    if not words:
        bad(None, "story.md has no body text (only a title?)")
    old_script = part_dir / "script-for-tts.txt"
    said = respell(script, series.voice.pronunciations).split()  # what prep writes for the voice
    if old_script.is_file() and (old := old_script.read_text(encoding="utf-8").split()) != said:
        voice = (part_dir / "voice.mp3").is_file()
        for line, msg in _changed_words(old, said, _words_by_line(md)):
            if voice:
                bad(line, f"changed since voice.mp3 was recorded: {msg} (re-record the voice, or undo the edit)")
            else:
                warnings.append({"line": line, "message": f"changed since script-for-tts.txt: {msg} (prep rewrites it)"})
    if hook := slow_open(md):
        warnings.append({"line": hook[0], "message": "the first line opens on a date or backstory: lead with the twist "
                                                     "or the most surprising claim, and move the date to line two"})
    if end := spoken_sign_off(md):
        warnings.append({"line": end[0], "message": "the last line is a sign-off: drop it. Every part ends on a silent "
                                                    "\"Follow for more\" screen; the voice never asks for a follow"})
    lines = [ln.strip() for ln in md.splitlines()]
    if not problems and any(ln.startswith("@") for ln in lines) and "@beat" not in {ln.split(" ")[0] for ln in lines}:
        warnings += staging(md, series, library, part_id_of(part_dir))  # a plain or @beat story is staged by the planner
    wps = measured_wps(library)
    seconds = estimate_runtime(len(words), wps * voice_speed(md))  # @voice-speed slows the speech
    if seconds > MAX_RUNTIME_S:
        cut = round((seconds - MAX_RUNTIME_S) * wps)
        warnings.append({"line": None, "message": f"estimated {seconds} s is {seconds - MAX_RUNTIME_S:.1f} s over "
                                                  f"{MAX_RUNTIME_S} s ({len(words)} words at {wps:.2f} words/s): "
                                                  f"cut about {cut} words"})
    elif seconds < MIN_RUNTIME_S:
        add = round((MIN_RUNTIME_S - seconds) * wps)
        warnings.append({"line": None, "message": f"estimated {seconds} s is {MIN_RUNTIME_S - seconds:.1f} s under "
                                                  f"{MIN_RUNTIME_S} s ({len(words)} words at {wps:.2f} words/s): "
                                                  f"add about {add} words"})
    return {"ok": not problems, "problems": [tag_missing(p) for p in problems], "warnings": warnings,
            "words": len(words), "seconds": seconds, "wps": round(wps, 2)}


def _plan_notes(part_dir: Path) -> list[dict]:
    """warnings the planner leaves: an item too far to walk to in its line, a walk word that starts a walk or a travel
    shot. Needs the shot plan, so only once the part is timed; else none."""
    notes: list = []
    try:
        plan_part(part_dir, notes)
    except (StageError, OSError, ValueError):
        return []
    return [{"line": no, "message": msg} for no, msg in notes]


def _cam_repeats(part_dir: Path, cam_lines: list[int]) -> list[dict]:
    """warnings for @cam shots whose angle repeats the shot before (the planner allows it for @cam). Needs the shot
    plan, so only once the part is timed (phrases.json matches story.md); else none. Each @cam forces exactly one
    shot, so the forced shots pair with the @cam lines in order."""
    try:
        story = plan_part(part_dir)[0]
    except (StageError, OSError, ValueError):
        return []  # not timed yet, or stale timing: the shots stage will say so
    forced = [(i, s) for i, s in enumerate(story.shots) if s.camera.forced]
    if len(forced) != len(cam_lines):
        return []
    return [{"line": no, "message": f"@cam: same angle as previous shot ({s.camera.angle}), may look like a missed cut"}
            for no, (i, s) in zip(cam_lines, forced) if i and story.shots[i - 1].camera.angle == s.camera.angle]


STAGING = ("do", "look", "hold", "ride", "chase", "herd", "mob", "face", "fx", "crowd", "dogs", "runners", "weather", "mood", "sfx", "cam", "item")
REACTIONS = {"shock-jump", "double-take", "facepalm", "sigh-slump", "smug-nod", "nervous-fidget", "lean-in", "point-quick"}  # the planner snaps the camera in on a reaction
MIN_CAM, MIN_MOOD, MIN_SFX = 3, 2, 2  # per part (camera and mood: a part of 8+ narration lines)
MIN_REACTIONS = 2  # per part of 8+ narration lines
# directives that change what is on screen: a text line after one starts a new visual beat (the pacing check)
BEATS = ("do", "face", "cam", "fx", "item", "set", "cast", "look", "hold", "ride", "chase", "herd", "mob", "crowd", "at", "to", "go",
         "weather", "mood", "transition", "flow")
MAX_STATIC_S = 6  # seconds of narration with no authored visual change before the pacing note (a cut or move every 1-2 s is the look)
MIN_STAGING = 10  # directives besides @set and @cast (docs/story-writter/script.md, Directives)


def staging(md: str, series, library: Path, part: str) -> list[dict]:
    """How fully the script uses the library and the directives: warnings starting "staging: ", for the writer (and
    the story AI the warnings are pasted back to). Never problems: a sparse script still renders."""
    out = []
    note = lambda line, msg: out.append({"line": line, "message": f"staging: {msg}"})  # noqa: E731
    lines = md.replace("\r\n", "\n").split("\n")
    names = {token(c.name): c for c in series.cast}
    used = {d: 0 for d in STAGING}
    reactions = 0
    wps, run, runs, changed = measured_wps(library), None, [], True  # pacing: run = [first line no, last line no, seconds]
    narration, pending, flat = 0, {}, []  # pending: cast id -> face set by @do / @face for the next line
    for no, line in enumerate(lines, 1):
        s = line.strip()
        if s.startswith("@"):
            name, _, arg = s[1:].partition(" ")
            if name in used:
                used[name] += 1
            changed = changed or name in BEATS
            who, _, what = arg.partition(":")
            if name == "do":
                reactions += sum(c.split()[:1] == [r] for c in what.split(",") for r in REACTIONS)
            for w in (x.strip() for x in who.split(",")):
                if name == "face" or (name == "do" and what.split()[:1] and what.split()[0] in ACTION_FACE):
                    pending[w] = True
            continue
        text = clean_markdown(spoken(line))
        if not text:
            continue
        narration += 1
        if changed or run is None:
            run = [no, no, 0.0]
            runs.append(run)
        run[1], run[2], changed = no, run[2] + len(text.split()) / wps, False
        toks = [token(w) for w in text.split()]
        subject = next((names[t] for t in toks if t in names), None)
        if subject and subject.default_expression != "neutral" and subject.id not in pending \
                and not any(t in EXPRESSIONS for t in toks):
            flat.append((no, subject))
        pending = {}
    long = [r for r in runs if r[2] > MAX_STATIC_S]
    if long:
        note(long[0][0], "pacing: " + "; ".join(f"lines {a}-{b} (about {s:.0f} s)" if a != b else f"line {a} (about {s:.0f} s)" for a, b, s in long[:4])
             + f"{' ...' if len(long) > 4 else ''} run with no @do, @face, @cam, @item or scene change: the picture sits still "
             f"for over {MAX_STATIC_S} s. Add a beat, or split the line")
    rich = sum(used.values())
    if rich < MIN_STAGING:
        note(None, f"{rich} directives besides @set and @cast; aim for {MIN_STAGING} or more (@do, @look, @face, "
                   "@crowd, @weather, @fx, @sfx): without them every shot is people standing and talking")
    if narration and used["do"] * 3 < narration:
        note(None, f"{used['do']} @do in {narration} narration lines: give a physical beat every second or third line")
    if flat:
        who = sorted({f"{c.id} ({c.default_expression})" for _, c in flat})
        note(flat[0][0], f"line{'s' * (len(flat) > 1)} {', '.join(str(n) for n, _ in flat[:6])}"
                         f"{' ...' if len(flat) > 6 else ''}: no mood word, emotional @do or @face, so the face is the "
                         f"default one: {', '.join(who)}. Add a mood word (angry, laughed, sobbed...) or @face where "
                         "the moment has a feeling")
    if used["sfx"] < MIN_SFX:
        note(None, f"{'no' if not used['sfx'] else used['sfx']} @sfx: 2 to 4 sound effects where the moment needs one (the Review tab suggests some)")
    if narration >= 8 and used["cam"] < MIN_CAM:
        note(None, f"{used['cam']} @cam: put {MIN_CAM} or 4 camera beats on the key lines (orbit_left, push_in, crane_up, pull_out...), never two in a row")
    if narration >= 8 and used["mood"] < MIN_MOOD:
        note(None, f"{used['mood']} @mood: change the scene tone {MIN_MOOD} or 3 times on the turns (flashback, tense, dark, bright)")
    if narration >= 8 and reactions < MIN_REACTIONS:
        note(None, f"{reactions} reaction actions: add {MIN_REACTIONS} or more (shock-jump, double-take, facepalm, sigh-slump...) with a matching @face; "
                   "each one cuts the camera in close on the beat")
    if narration >= 8 and not used["hold"] and not used["item"]:
        note(None, "no @hold or @item: show a prop or an object the story is about (a shovel, a bag, a sign, a vault door) so the places and acts read as real")
    # the series' unused looks, over every part's story.md
    series_md = "\n".join(f.read_text(encoding="utf-8") for f in sorted((storage_root(library) / series.slug).glob("*/story.md")))
    looked = {(w.strip(), look.strip()) for ln in series_md.split("\n") if ln.strip().startswith("@look ")
              for who, _, look in [ln.strip()[6:].partition(":")] for w in who.split(",")}
    on_stage = {c.id for t in map(token, clean_markdown(strip_directives(md)).split()) if (c := names.get(t))}
    idle_looks = [f"{c.id}: {k}" for c in series.cast if c.id in on_stage for k in c.looks if (c.id, k) not in looked]
    if idle_looks:
        note(None, f"looks never switched on in this series: {', '.join(idle_looks)} (@look <cast>: <look>)")
    return out


def unused_custom_actions(library: Path) -> list[str]:
    """Custom action ids no story uses: the actions are shared, so every series and gallery story counts."""
    actions = custom_actions(library)
    if not actions:
        return []
    props, used = prop_kinds(library), set()
    for story in [*(f for _, pdir in all_parts(library) if (f := pdir / "story.md").is_file()), *library.glob("_gallery/*/part-*/story.md")]:
        for number, line in enumerate(story.read_text(encoding="utf-8").splitlines(), 1):
            directive = line.strip()
            if not directive.startswith("@do "):
                continue
            try:
                clauses = parse_do(directive[4:], number, props=props, actions=actions)
            except StageError:  # check-story reports malformed directives separately
                continue
            used.update(clause.action for clause in clauses if clause.action in actions)
    return [action for action in actions if action not in used]


def _check_do(line: int, clauses, cast: tuple, bad) -> None:
    """the @do checks that need the stage: who is on it"""
    named = {w for c in clauses for w in c.who}
    for c in clauses:
        if c.action in ITEM_MOVES:  # checked where the @do line is read (the items on stage then)
            continue
        for w in c.who + ((c.target,) if c.target and c.action not in ITEM_ACTIONS else ()):  # an item tag: checked at its @do
            if w not in cast:
                bad(line, f"@do: {w} is not on stage on this line (@cast {', '.join(cast)})")
        if c.target in named:
            bad(line, f"@do: {c.target} is the target of {c.action} and has its own action too")


def _check_item_do(no: int, c, items: dict, objects: dict, held: dict, inside: dict, handless: dict, bad) -> None:
    """an item action (@do <cast>: <action> <tag>): the tag is on stage, its item can do it, the cast member has hands
    and a free one, holds what it drops, is inside what it exits; then the effect (held / inside) for later lines"""
    who, g = c.who[0], c.target
    if g not in items:
        bad(no, f"@do: {g} is not an item on stage (place it first: @item {g}: <item>)")
        return
    o, cap = objects.get(items[g]), ITEM_ACTIONS[c.action]
    if o is not None and cap not in o.capabilities:
        bad(no, f"@do: {items[g]} can't be used to {c.action} (give it the {cap} capability on the World Items page)")
    if c.action in actions_with("hands") and who in handless:
        bad(no, f"@do: {who} is {handless[who]} (no hands) and cannot {c.action}")
    if who in inside and c.action != "exit":
        bad(no, f"@do: {who} is inside {inside[who]} (exit first: @do {who}: exit {inside[who]})")
    if c.action == "pickup":
        if (mine := next((h for h, w in held.items() if w == who), None)) is not None:
            bad(no, f"@do: {who} already holds {mine} (drop it first: @do {who}: drop {mine})")
        elif g in held:
            bad(no, f"@do: {g} is already held by {held[g]}")
        else:
            held[g] = who
    elif c.action == "drop":
        if held.get(g) != who:
            bad(no, f"@do: {who} doesn't hold {g} (pick it up first)")
        held.pop(g, None)
    elif c.action == "enter":
        seats = len(o.seats) if o is not None else 1
        if who in inside:
            pass  # reported above
        elif sum(v == g for v in inside.values()) >= seats:
            bad(no, f"@do: {g} is full ({seats} seat{'s' * (seats != 1)})")
        else:
            inside[who] = g
    elif c.action == "exit":
        if inside.get(who) != g:
            bad(no, f"@do: {who} is not inside {g}")
        inside.pop(who, None)


def report(result: dict) -> str:
    """plain text for the CLI"""
    at = lambda x: f"line {x['line']}: " if x["line"] else ""
    out = [f"problem: {at(p)}{p['message']}" for p in result["problems"]]
    out += [f"warning: {at(w)}{w['message']}" for w in result["warnings"]]
    out.append(f"words: {result['words']}, estimated duration: {result['seconds']} s at {result['wps']} words/s")
    n = len(result["problems"])
    out.append("ready" if result["ok"] else f"{n} problem{'s' * (n != 1)}")
    return "\n".join(out)
