"""Add "The Man Who Discovered America Was Lost" as the next part of the One Part Shorts series: the cast (columbus, ayana,
kiko), the part folder, story.md, script-for-tts.txt (the narration word for word) and upload.md. Run
scripts/seed_columbus.py on the same library first. Re-running rewrites story.md and upload.md.
Usage: python scripts/add_columbus_part.py <library dir>   (try it on a copy of the library first)"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SLUG = "one-part-shorts"
TITLE = "The Man Who Discovered America Was Lost"
CAST = [
    {"id": "columbus", "name": "Columbus", "color": "#b98a5e", "top": "merchant_doublet", "legwear": "merchant_breeches",
     "footwear": "merchant_shoes", "headwear": "slouch_hat", "hair": "short_hair", "facial_hair": "short_beard",
     "default_expression": "confused",
     "looks": {"y2026": {"top": "tank", "legwear": "trousers", "headwear": "none", "footwear": "none", "face": ["round-glasses"]}}},
    {"id": "ayana", "name": "Ayana", "color": "#c9a36a", "top": "tank", "legwear": "shorts", "hair": "long_hair",
     "default_expression": "confused"},
    {"id": "kiko", "name": "Kiko", "color": "#a67c52", "top": "plain", "legwear": "shorts", "hair": "short_hair",
     "default_expression": "suspicious"},
]

STORY = """# The Man Who Discovered America Was Lost

@set sandy-beach
@weather clear
@cast columbus
@item ship: caravel mid far-right wrecked
@at columbus: -0.3 0 right
@background-music funny 0.35
@hold columbus: bottle
@face columbus: drunk
@do columbus: stagger
@fx shake
@sfx fahhh
@cam medium push_in
America was discovered by a drunk man.
@hold columbus: rolled-maps
@face columbus: confused
@do columbus: shrug
He was also completely lost.
@set room
@weather clear
@mood flashback
@cast columbus
@look columbus: y2026
@hold columbus: none
@item machine: time-machine stage right ready
@at columbus: -0.8 0 right
@face columbus: smug
@do columbus: smug-nod
You see, he was an Indian time traveler from twenty twenty-six.
@background-music scheming-weasel-faster 0.3
@hold columbus: cash-stack
@face columbus: excited
@do columbus: point
Columbus wanted to visit fourteen ninety-two India and buy cheap land before prices blew up.
@hold columbus: bottle
@face columbus: drunk
@do columbus: enter machine
He packed a bottle for the trip, then drank the whole thing.
@background-music mysterious 0.4
@set black-void
@cast columbus
@hold columbus: none
@item machine: time-machine stage right glitch
@at columbus: -0.6 0 right
@face columbus: shocked
@do columbus: enter machine
@sfx glitch
@cam close push_in fast
Halfway through the jump, he bumped the map, and the time machine flew off course.
@background-music sneaky-snitch 0.3
@set spanish-dock
@weather clear
@cast columbus
@look columbus: default
@item ship: caravel stage at 1.3 sailing
@at columbus: -1.0 0 right
@face columbus: sly
@do columbus: point-quick
@cam wide hold
He woke up in Spain and stole a ship to blend in.
@set sandy-beach
@weather clear
@cast columbus
@item ship: caravel mid far-right wrecked
@at columbus: -0.3 0 right
@fx dust at 0.5 0.2
@face columbus: dizzy
@do columbus: stagger
Weeks later, he crashed onto a beach full of strangers.
@background-music funny 0.35
@cast columbus, ayana, kiko
@hold columbus: rolled-maps
@at columbus: -1.0 0 right
@at ayana: 0.5 0.3 left
@at kiko: 1.3 -0.7 left
@face columbus: smug
@face ayana: surprised
@do columbus: smug-nod, ayana: double-take, kiko: shrug
@sfx comedic_silence
Columbus had no idea where he was, but he still refused to ask for directions.
@face columbus: smug
@face ayana: confused
@face kiko: facepalm_ready
@do columbus: point, ayana: react, kiko: facepalm
@cam medium orbit_right
So he told the locals they were in India, and he called them Indians.
@background-music off
@hold columbus: none
@item machine: time-machine stage right dead
@face columbus: defeated
@do columbus: sigh-slump
Then his time machine died, and he was stuck there forever.
@mood bright
@fx popup green top GREAT DISCOVERY for 3
@face columbus: smug
@do columbus: smug-nod, ayana: facepalm
@sfx bass_impact
!! History books still call his drunk mistake a great discovery.
"""

UPLOAD = f"""# One Part Shorts — Part 6

## YouTube

### Title

{TITLE}

### Description

The real story of the greatest wrong turn in history. Probably.

### Pinned comment

Would you ask for directions, or call it India? 🧭

## Instagram

Never ask for directions. 🧭🍾

#stickmananimation #history #columbus #comedy #shortstory
"""


def narration(story: str) -> str:
    lines = (ln.removeprefix("!! ") for ln in story.splitlines() if ln.strip() and not ln.startswith(("@", "#")))
    return " ".join(lines) + "\n"


if __name__ == "__main__":
    library = Path(sys.argv[1]).resolve()
    os.environ["SCRIBBLE_LIBRARY"] = str(library)
    from api.cast_routes import merge_cast
    from api.part_routes import UploadText, put_story_md, put_upload_md
    from pipeline.scribble import cli
    from pipeline.scribble.io import load_part, load_series, part_dir_of, series_exists

    series_dir = cli.series_dir(argparse.Namespace(library=str(library), slug=SLUG))
    assert series_exists(series_dir), f"{SLUG} not in {library}"
    series = load_series(series_dir / "series.json")
    merge_cast(SLUG, CAST)  # replaces members by id (an unchanged look keeps its approval)
    part = next((p for p in series.parts if load_part(part_dir_of(series_dir, p) / "part.json").title == TITLE), None)
    again = part is not None
    if not again:
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=SLUG, title=TITLE))
        part = load_series(series_dir / "series.json").parts[-1]
    put_story_md(SLUG, part, UploadText(text=STORY))
    put_upload_md(SLUG, part, UploadText(text=UPLOAD))
    (part_dir_of(series_dir, part) / "script-for-tts.txt").write_text(narration(STORY), encoding="utf-8", newline="\n")
    print(f"{'updated' if again else 'added'} {SLUG} {part}")
