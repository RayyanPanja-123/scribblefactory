"""Add "How to Make Toast (Step 1: Summon the Void)" as the next part of the One Part Shorts series: the cast member
chef, the part folder, story.md, script-for-tts.txt (the narration word for word) and upload.md (the caption).
Run scripts/seed_toast.py on the same library first.
Usage: python scripts/add_toast_part.py <library dir>   (try it on a copy of the library first)"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SLUG = "one-part-shorts"
TITLE = "How to Make Toast (Step 1: Summon the Void)"
CAPTION = "Gordon Ramsay has been real quiet since this recipe dropped 🍞🕳️ #stickman #animation #parody #cooking #wtf"
CHEF = {"id": "chef", "name": "Chef Stickman", "color": "#4a6fa5", "top": {"style": "shirt", "color": "#f5f5f5"}, "headwear": "chef-hat",
        "legwear": "trousers", "default_expression": "happy"}
PIGEON = {"id": "pigeon", "name": "The Pigeon", "color": "#8a90a0", "body": "pigeon", "default_expression": "deadpan"}

STORY = """# How to Make Toast (Step 1: Summon the Void)

@set kitchen
@weather clear
@mood bright
@cast chef
@item table: dining-table stage at 0.35
@item toaster: toaster stage at 0.35 idle
@hold chef: bread-slice right
@at chef: -0.95 0 right
@background-music funny 0.45
@face chef: happy
@fx pop
@sfx pop
@cam medium hold
@do chef: idle
Making the perfect morning toast is easy!
@cam medium orbit_right
@do chef: point
Step one: place one slice of bread into your toaster.
@face chef: shocked
@do chef: drop-item
@cam medium push_in on toaster
@hold chef: none
@item bread: bread-slice stage at 0.35 raw
@background-music off
Step two: set the dial to infinity
@mood dark
@item toaster: state glowing-red
@background-music scary 0.5
@face chef: deadpan
@do chef: stare-blankly
and banish your kitchen to the shadow realm.
@set black-void
@weather clear
@cast chef, pigeon
@item toaster: toaster stage at 0.6 exploded
@item bread: bread-slice stage at 0.6 burnt-black
@at chef: -0.4 0 camera
@at pigeon: 1.5 -0.9 left y 1.5
@to pigeon: -1.5 -0.9
@background-music off
@fx shake
@sfx bass_impact
@cam medium hold
@face chef: deadpan
@do chef: stare-blankly
If your walls disappear and a pigeon begins orbiting your toaster,
@cam close push_in fast on chef
@at pigeon: -1.5 -0.9 right y 1.5
@do pigeon: double-take
congratulations.
@sfx pigeon_coo
@at pigeon: -1.5 -0.4 right y 1.5
@to pigeon: 1.5 -0.4
@do chef: stare-blankly
Your toast is now legally sentient.
@mood bright
@cast chef
@item toaster: remove
@item bread: remove
@item sun: floating-sun back at 0 screaming-face
@hold chef: burnt-toast right
@at chef: 0 0 camera
@background-music funny 0.9
@face chef: blank
@cam wide hold
@sfx crunch_bite
@do chef: eat burnt-toast
Step three: consume the dark matter,
@at chef: 0 0 camera y 2.6
@sfx slide_whistle
@cam wide crane_up
@do chef: t-pose-float
ascend past the sun, and enjoy!
@at chef: 0 0 camera y 8
@do chef: t-pose-float
Follow for more breakfast tips.
"""

UPLOAD = f"""# One Part Shorts — Part 4

## YouTube

### Title

{TITLE}

### Description

{CAPTION}

### Pinned comment

Step four is "wait for the toast to pop." Nobody has survived to see it. 🍞

## Instagram

{CAPTION}
"""


def narration(story: str) -> str:
    """the spoken lines: every line that is not a directive or the title"""
    return "\n".join(ln for ln in story.splitlines() if ln.strip() and not ln.startswith(("@", "#"))) + "\n"


if __name__ == "__main__":
    library = Path(sys.argv[1]).resolve()
    os.environ["SCRIBBLE_LIBRARY"] = str(library)
    from api.cast_routes import merge_cast
    from api.part_routes import put_story_md, put_upload_md, UploadText
    from pipeline.scribble import cli
    from pipeline.scribble.io import load_series, part_dir_of, series_exists

    series_dir = cli.series_dir(argparse.Namespace(library=str(library), slug=SLUG))
    assert series_exists(series_dir), f"{SLUG} not in {library}"
    again = "part-04" in load_series(series_dir / "series.json").parts  # re-run: only the story and caption are rewritten
    if not again:
        ids = {c.id for c in load_series(series_dir / "series.json").cast}
        if new := [c for c in (CHEF, PIGEON) if c["id"] not in ids]:
            merge_cast(SLUG, new)
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=SLUG, title=TITLE))
    part = "part-04" if again else load_series(series_dir / "series.json").parts[-1]
    put_story_md(SLUG, part, UploadText(text=STORY))
    put_upload_md(SLUG, part, UploadText(text=UPLOAD))
    (part_dir_of(series_dir, part) / "script-for-tts.txt").write_text(narration(STORY), encoding="utf-8", newline="\n")
    print(f"{'updated' if again else 'added'} {SLUG} {part}")
