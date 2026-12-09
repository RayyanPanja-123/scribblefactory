"""Add "The First Guy to Eat an Egg" as the next part of the One Part Shorts series: the cast (grog, brug, chicken, cow), the
part folder, story.md, script-for-tts.txt (the narration word for word) and upload.md. Run scripts/seed_egg.py on the same
library first (and scripts/seed_wardrobe_inked.py: Grog's spiky-hair). Re-running rewrites story.md and upload.md.
Usage: python scripts/add_egg_part.py <library dir>   (try it on a copy of the library first)"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SLUG = "one-part-shorts"
TITLE = "The First Guy to Eat an Egg"
CAST = [
    {"id": "grog", "name": "Grog", "color": "#c9a36a", "top": "caveman-tunic", "hair": "spiky-hair", "default_expression": "happy"},
    {"id": "brug", "name": "Brug", "color": "#a98763", "top": "caveman-tunic", "hair": "bald", "face": ["heavy-unibrow"],
     "props": [{"kind": "wooden-club", "hand": "left"}], "default_expression": "suspicious"},
    {"id": "chicken", "name": "Chicken", "color": "#f4efe0", "body": "chicken", "default_expression": "neutral"},
    {"id": "cow", "name": "Cow", "color": "#f7f4ec", "body": "cow", "default_expression": "nervous"},
]

STORY = """# The First Guy to Eat an Egg

@set beige-paper
@weather clear
@mood bright
@cast grog, brug, chicken
@at grog: -1.25 0 right
@at brug: -0.55 0 right
@at chicken: 1.1 0 left
@background-music funny 0.35
@cam wide hold
@face grog: happy
@face brug: suspicious
@do grog: idle, brug: idle, chicken: idle
Someone in history had to watch a chicken
@item egg: egg stage at 1.45 whole
@do egg: fall from 0.6 to 0
@do chicken: react
@fx popup white middle plop for 0.9
@sfx plop
@cam macro push_in fast on egg
drop a weird white rock
@item egg: remove
@do grog: point
@face grog: excited
@do brug: double-take
@cam medium hold
and think, Yeah, I'm gonna crack that open and fry it.
@cast grog, brug
@at grog: -0.8 0 right
@at brug: 0.3 0 left
@face grog: happy
@face brug: deadpan
@do grog: idle, brug: idle
@cam medium hold
Imagine being his friend.
@do grog: point-quick
@face grog: excited
@do brug: nervous-fidget
@mood tense
You're both starving, berries are out of season,
@item bubble: egg-bubble front at -0.5
@do grog: point
@cam medium push_in on brug
@face brug: unimpressed
@do brug: double-take
and your buddy points at bird trash and says, Hear me out, breakfast.
@item bubble: remove
@mood bright
@cast grog, brug
@item fire: campfire-rock stage at 0 lit
@item egg: egg stage at 0 whole-on-rock
@at grog: -0.95 0 right
@at brug: 0.4 0 left
@background-music funny 0.35
@face grog: proud
@do grog: idle, brug: idle
@item egg: state fried-on-rock
@sfx egg_crack
@cam macro push_in on egg
He smashes it open, liquid yellow goo spills onto a hot rock,
@hold grog: tiny-spatula right
@sfx sizzle_loop
@cam medium hold
@do grog: idle, brug: idle
and he just stands there with a tiny wooden stick,
@face brug: worried
@do grog: spatula-flip
@at brug: 0.25 0 left
@to brug: 1.85 0
@cam low orbit_right
flipping it like a five star chef
@at brug: 1.85 0 left
@face brug: scared
@do brug: hands-up
@cam medium push_in on brug
while you question your entire friendship.
@cast grog, brug
@item fire: campfire-rock stage at 0 lit
@hold grog: none
@hold grog: fried-egg left
@at grog: -0.5 0 right
@at brug: 1.2 0 left
@face grog: smug
@do grog: eat fried-egg
@cam close hold on grog
He takes one bite.
@item egg: remove
@background-music off
@pause 1.0
@face grog: deadpan
@do grog: idle
Dead silence.
@item sparkle: sparkle-lines front at -0.5
@background-music funny 0.3
@face grog: starstruck
@do grog: shock-jump
@cam close push_in fast on grog
Then it starts smelling weirdly amazing,
@item sparkle: remove
@item aroma: aroma-lines stage at 0.5
@face brug: smitten
@do brug: lean-in
@cam medium truck_right on brug
and suddenly your survival instincts start losing the argument.
@item aroma: remove
@cast grog, brug, chicken
@item fire: remove
@hold brug: fried-egg right
@at grog: -1.2 0 right
@at brug: -0.2 0 right
@at chicken: 1.25 0 left
@face brug: happy
@do brug: eat fried-egg, grog: smug-nod, chicken: idle
@cam wide hold
One bite later, you're hooked,
@cast grog, brug, chicken, cow
@at cow: 2.0 -0.5 left
@to cow: 0.6 -0.5
@face brug: shocked
@do brug: point, grog: gasp, chicken: react
@cam wide hold
and immediately start staring at a cow
@mood tense
@face cow: nervous
@pause 0.5
@sfx record_scratch
@cam at 1.75 0.95 1.4 look 1.75 0.92 -0.5 fov 20
wondering what happens if you pull on those weird levers underneath.
"""

UPLOAD = f"""# One Part Shorts — Part 5

## YouTube

### Title

{TITLE}

### Description

Somebody had to be first. Grog was first.

### Pinned comment

Who is braver: the guy who ate the egg, or the guy who watched? 🥚

## Instagram

Somebody had to be first to eat an egg. 🥚🔥

#stickmananimation #history #caveman #comedy #shortstory
"""


def narration(story: str) -> str:
    return "\n".join(ln for ln in story.splitlines() if ln.strip() and not ln.startswith(("@", "#"))) + "\n"


if __name__ == "__main__":
    library = Path(sys.argv[1]).resolve()
    os.environ["SCRIBBLE_LIBRARY"] = str(library)
    from api.cast_routes import merge_cast
    from api.part_routes import UploadText, put_story_md, put_upload_md
    from pipeline.scribble import cli
    from pipeline.scribble.io import load_series, part_dir_of, series_exists

    series_dir = cli.series_dir(argparse.Namespace(library=str(library), slug=SLUG))
    assert series_exists(series_dir), f"{SLUG} not in {library}"
    series = load_series(series_dir / "series.json")
    if new := [c for c in CAST if c["id"] not in {m.id for m in series.cast}]:
        merge_cast(SLUG, new)
    from pipeline.scribble.io import load_part
    part = next((p for p in series.parts if load_part(part_dir_of(series_dir, p) / "part.json").title == TITLE), None)
    again = part is not None
    if not again:
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=SLUG, title=TITLE))
        part = load_series(series_dir / "series.json").parts[-1]
    put_story_md(SLUG, part, UploadText(text=STORY))
    put_upload_md(SLUG, part, UploadText(text=UPLOAD))
    (part_dir_of(series_dir, part) / "script-for-tts.txt").write_text(narration(STORY), encoding="utf-8", newline="\n")
    print(f"{'updated' if again else 'added'} {SLUG} {part}")
