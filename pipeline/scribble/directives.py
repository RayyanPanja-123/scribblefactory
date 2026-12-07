"""Readable directive names. Stories may use the new names; `canon()` rewrites them to the internal ones
(the old names) at the points where story.md is read, so every parser keeps working untouched.
Old names stay valid for now (aliases) and will be removed later."""
import re

NEW_TO_OLD = {
    "expression": "face", "action": "do", "place": "set", "camera": "cam", "sound": "sfx", "filter": "mood",
    "outfit": "look", "spawn": "item", "travel": "go", "walk-to": "to", "position": "at", "music": "background-music",
    "caption-effect": "fx",
}
_LINE = re.compile(r"^(\s*)@([a-z][a-z-]*)(?=\s|$)(.*)$")


def canon(md: str) -> str:
    """story.md text with new directive names rewritten to the internal ones; `@despawn tag` -> `@item tag: remove`"""
    out = []
    for line in md.split("\n"):
        m = _LINE.match(line.rstrip("\r"))
        if m:
            ind, name, rest = m.groups()
            if name == "despawn":
                line = f"{ind}@item {rest.strip().rstrip(':')}: remove"
            elif name in NEW_TO_OLD:
                line = f"{ind}@{NEW_TO_OLD[name]}{rest}"
        out.append(line)
    return "\n".join(out)


if __name__ == "__main__":
    src = "@place room\n@expression a: sad\n@action a: wave\n@spawn ship: saucer sky\n@despawn ship\n@do a: idle\nHello @action.\n@caption-effect shake"
    assert canon(src).split("\n") == ["@set room", "@face a: sad", "@do a: wave", "@item ship: saucer sky",
                                      "@item ship: remove", "@do a: idle", "Hello @action.", "@fx shake"]
    assert canon("@set room\r\n@cast a") == "@set room\r\n@cast a"
    print("ok")


# ---- plain-language Story Validator messages (shown to the user; check_story itself keeps its terse wording) ----
import difflib

OLD_TO_NEW = {o: n for n, o in NEW_TO_OLD.items() if n != "caption-effect"}
_TOKEN = re.compile(r"@([a-z][a-z-]*)(?![\w-])")
_RULES = [  # (regex on the terse message, plain template); first match wins
    (r"unknown set '?([^'(]+?)'? \(sets: (.*)\)$",
     "I don't know a place called '{0}'. Places you can use: {1}. You can build your own on the Sets page."),
    (r"unknown World Item '?([^'(]+?)'? \(items: (.*)\)$",
     "There is no World Item called '{0}' in your library. Items you have: {1}. Make it on the World Items page."),
    (r"unknown cast id '?([^'(]+?)'? \(series cast: (.*)\)$",
     "There is no character called '{0}' in this series. Your characters: {1}."),
    (r"unknown cast id '?([^'(]+?)'? \(a line starting.*$",
     "There is no character called '{0}' in this series. A line that starts with \"{0}: \" is spoken by that character, "
     "so '{0}' must be one of your series characters (add them on the series page)."),
    (r"(.+?) has no (?:narration|text) line after it.*$",
     "{0} is the last thing in the story, so it has nothing to apply to. Move it directly above the sentence it should affect."),
    (r"(@[\w-]+) is replaced by the (@[\w-]+) on line (\d+) before any text line uses it",
     "This {0} is never used: another {1} on line {2} comes before any sentence. Use only one per sentence: "
     "delete one of them, or put a sentence between them."),
    (r"@do: (\w+) is not on stage on this line \((@cast .*)\)$",
     "{0} is not on stage in this line, so {0} can't do anything. Add them first, for example: {1}"),
    (r"@do: (\w+) doesn't hold ([\w-]+) \(pick it up first\)",
     "{0} is told to use {1} but isn't holding it. Make {0} pick it up first: @hold {0}: {1}"),
    (r"@do: (\w+) already holds ([\w-]+) \(drop it first: (.*)\)",
     "{0} is already holding {1} and can't take anything else. Drop it first: {2}"),
    (r"@do: two @do for (\w+) on one line.*",
     "{0} has two @do lines for the same sentence. Put both in one line (separated by commas) or move one to the next sentence."),
    (r"changed since voice\.mp3 was recorded: (.*) \(re-record the voice, or undo the edit\)",
     "You edited the story after the voice was recorded ({0}). Either record the voice again, or undo the edit."),
    (r"cast (\w+) is not approved yet.*",
     "The character '{0}' is not approved yet. Open the series page, render their sheet and press Approve."),
    (r"story\.md has no body text.*", "The story is empty: it only has a title. Write the narration under it."),
    (r"series .+ has no cast: .*", "This series has no characters yet. Add some on the series page."),
    (r"@cast needs at least one cast id", "@cast is empty. Say who is on stage, for example: @cast bob, amy"),
]


def plain(msg: str, names=()) -> str:
    """one terse Story Validator message -> a plain sentence with the new directive names"""
    if u := re.match(r"unknown directive @([\w-]+) \(use ", msg):
        shown = [OLD_TO_NEW.get(d, d) for d in names]
        close = difflib.get_close_matches(u[1], list(names) + shown, n=1)  # old spellings count too ("sett" ~ "set")
        hint = f" Did you mean @{OLD_TO_NEW.get(close[0], close[0])}?" if close else ""
        return f"@{u[1]} is not a directive I know.{hint} Directives you can use: {', '.join('@' + d for d in shown)}."
    for pat, tpl in _RULES:
        if m := re.match(pat, msg, re.S):
            msg = tpl.format(*m.groups())
            break
    return _TOKEN.sub(lambda t: "@" + OLD_TO_NEW.get(t[1], t[1]), msg)


def plain_result(res: dict, names=()) -> dict:
    """a check_story result with every problem and warning message made plain"""
    fix = lambda items: [{**i, "message": plain(i["message"], names)} for i in items]
    return {**res, "problems": fix(res["problems"]), "warnings": fix(res["warnings"])}
