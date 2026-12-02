"""autodirect: a plain story gets the directives its words (and its @beat tags) imply. Rule-based, no AI.

Per kind of directive the story has none of (no @weather / @mood / @do anywhere), the matching lines are inserted before
the narration line that earns them: @weather, @mood (it lasts two lines, then off) and a reaction @do for a cast member
on the line. Words earn them by keyword (WEATHER, MOOD, REACT, at most one reaction every REACT_GAP lines); a
`@beat <tags>` line before a narration line says them outright (a weather kind, a mood, an action id, a cast id as the
subject) and is removed here: the AI that writes the story adds beats, the rest of the pipeline never sees them.
A story that uses a kind itself is left alone for that kind. Inserted lines shift later story.md line numbers.
"""

import re

from .stages.prep import _is_directive, spoken

WEATHER = {"rain": "rain", "raining": "rain", "rained": "rain", "snow": "snow", "snowing": "snow", "snowed": "snow",
           "fog": "fog", "foggy": "fog", "mist": "fog", "wind": "wind", "windy": "wind", "storm": "storm",
           "thunder": "storm", "thunderstorm": "storm"}
MOOD = {**dict.fromkeys("suddenly afraid fear danger dangerous trapped panic silence silent attack ambush gunfire".split(), "tense"),
        **dict.fromkeys("death dead died killed blood grave funeral murder darkness".split(), "dark"),
        **dict.fromkeys("remembered remember flashback childhood".split(), "flashback"),
        **dict.fromkeys("cheered celebrated victory triumph joy party won".split(), "bright")}
REACT = {**dict.fromkeys("gasped shocked stunned startled".split(), "shock-jump"), "sighed": "sigh-slump",
         **dict.fromkeys("smirked smugly".split(), "smug-nod"), **dict.fromkeys("nervous nervously".split(), "nervous-fidget"),
         **dict.fromkeys("pointed pointing".split(), "point-quick"), **dict.fromkeys("realized realised".split(), "double-take"),
         "facepalmed": "facepalm", "leaned": "lean-in"}
MOOD_LINES = 2   # a mood lasts this many narration lines
REACT_GAP = 3    # a keyword reaction at most every this many narration lines (a @beat one always counts)


def parse_beat(arg: str, cast_names: dict[str, str], actions) -> tuple[dict, list[str]]:
    """@beat tags -> ({"weather", "mood", "do", "who"}: what they say, [tags that mean nothing])"""
    got, bad = {}, []
    for t in arg.lower().split():
        if t in WEATHER.values():
            got["weather"] = t
        elif t in MOOD.values():
            got["mood"] = t
        elif t in actions:
            got["do"] = t
        elif t in cast_names:
            got["who"] = cast_names[t]
        else:
            bad.append(t)
    return got, bad


def autodirect(md: str, cast_names: dict[str, str], actions) -> str:
    """cast_names: name / id token -> cast id; actions: the action ids @do may use (built-in and the library's)"""
    lines = md.replace("\r\n", "\n").split("\n")
    used = {n for ln in lines if _is_directive(ln) and (n := ln.strip()[1:].partition(" ")[0]) != "beat"}
    cast: tuple | None = None  # the current @cast, when the story sets one
    out, weather, mood, left, since, beat = [], None, None, 0, REACT_GAP, {}
    for ln in lines:
        if _is_directive(ln):
            name, _, arg = ln.strip()[1:].partition(" ")
            if name == "beat":
                beat = {**beat, **parse_beat(arg, cast_names, actions)[0]}
                continue
            if name == "cast":
                cast = tuple(x.strip() for x in arg.split(","))
            out.append(ln)
            continue
        text = spoken(ln).strip()
        if not text or text.startswith("#"):
            out.append(ln)
            continue
        words = re.findall(r"[a-z0-9]+", text.lower())
        w = beat.get("weather") or next((WEATHER[x] for x in words if x in WEATHER), None)
        if "weather" not in used and w and w != weather:
            weather = w
            out.append(f"@weather {w}")
        if "mood" not in used:
            if m := beat.get("mood") or next((MOOD[x] for x in words if x in MOOD), None):
                left = MOOD_LINES
                if m != mood:
                    mood = m
                    out.append(f"@mood {m}")
            elif mood and (left := left - 1) <= 0:
                mood = None
                out.append("@mood off")
        since += 1
        if "do" not in used and (beat.get("do") or since >= REACT_GAP):
            who = beat.get("who") or next((cast_names[x] for x in words if x in cast_names), None)
            act = beat.get("do") or next((REACT[x] for x in words if x in REACT and REACT[x] in actions), None)
            if who and act and (cast is None or who in cast):
                out.append(f"@do {who}: {act}")
                since = 0
        beat = {}
        out.append(ln)
    return "\n".join(out)
