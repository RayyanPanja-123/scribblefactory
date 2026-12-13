"""What-if part 3, "What if You Woke up as Lord Freeza": an anime space tyrant in anime costume and props.
Adds the tyrant wardrobe (horned dome, armour, suit legs, boots, tail), the soldier's armour and scouter, two props
(energy orb, goblet), the cast members freeza and soldier, and the part (story.md, script-for-tts.txt, upload.md).
The existing cast (you, friend) is not touched, so parts 1 and 2 keep their approved art. New ids only; re-running
rewrites these ids and the part's story. Engine stays stick until you switch the part to film in the app.
Usage: python scripts/seed_freeza.py <library dir>   (try it on a copy of the library first)"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomProp, WardrobeItem  # noqa: E402

SLUG = "what-if"
TITLE = "What if You Woke up as Lord Freeza"
WHITE, PURPLE, LILAC, GEM = "#f0eaf6", "#7b3fa0", "#f4a6d8", "#e0483c"
DARK = "#241c1a"


def L(shape, anchor, pts, fill="$color", width=8, behind=False, **kw):
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "behind": behind} | kw


# head 150 px radius; the dome is a purple cap over the top of the skull, two white horns, three pink gems
TYRANT_DOME = dict(
    id="tyrant-dome", name="Tyrant dome and horns", slot="headwear", colorable=True, default_color=PURPLE,
    default_accent=LILAC, layers=[
        L("poly", "head", [[-110, -120], [-176, -250], [-60, -170]], "#f7f2fa", 9),
        L("poly", "head", [[110, -120], [176, -250], [60, -170]], "#f7f2fa", 9),
        L("ellipse", "head", [[0, -120]], "$color", 9, r=150, ry=96),
        L("circle", "head", [[0, -172]], "$accent", 6, r=17), L("circle", "head", [[-62, -150]], "$accent", 6, r=12),
        L("circle", "head", [[62, -150]], "$accent", 6, r=12)])

# white body, purple chest plate, big round shoulder pads, a red gem
TYRANT_ARMOR = dict(
    id="tyrant-armor", name="Tyrant battle armour", slot="top", colorable=True, default_color=WHITE,
    default_accent=PURPLE, layers=[
        L("poly", "neck", [[-100, 8], [100, 8], [108, 266], [-108, 266]], "$color", 9),
        L("poly", "neck", [[-96, 8], [96, 8], [84, 140], [0, 188], [-84, 140]], "$accent", 9),
        L("circle", "neck", [[0, 92]], GEM, 6, r=17),
        L("line", "neck", [[-108, 238], [108, 238]], "$accent", 10),
        L("poly", "arms", [[-24, -8], [-15, -22], [0, -26], [15, -22], [24, -8], [24, 152], [-24, 152]], "$color", 9),
        L("rect", "arms", [[-27, 124], [27, 152]], "$accent", 8),
        L("circle", "shoulders", [[26, 8]], "$accent", 9, r=64),
        L("circle", "hands", [[0, 4]], "$color", 8, r=30)])

TYRANT_LEGS = dict(
    id="tyrant-legs", name="Tyrant suit legs", slot="legwear", colorable=True, default_color=WHITE,
    default_accent=PURPLE, layers=[
        L("poly", "legs", [[-30, -6], [30, -6], [32, 176], [-32, 176]], "$color", 9),
        L("rect", "legs", [[-33, 96], [33, 176]], "$accent", 8)])

TYRANT_BOOTS = dict(
    id="tyrant-boots", name="Tyrant boots", slot="footwear", colorable=True, default_color=PURPLE,
    default_accent=WHITE, layers=[
        L("poly", "feet", [[-26, -64], [26, -64], [28, -8], [74, 4], [64, 24], [-30, 24]], "$color", 9),
        L("line", "feet", [[-26, -44], [26, -44]], "$accent", 6)])

# a long white tail with a purple tip, curling out behind the hips
TYRANT_TAIL = dict(
    id="tyrant-tail", name="Tyrant tail", slot="back", colorable=True, default_color="#d9c8ec",
    default_accent=PURPLE, layers=[
        L("line", "hips", [[-20, 10], [-80, 50], [-150, 40], [-190, -20]], "$color", 30, behind=True),
        L("line", "hips", [[-150, 40], [-190, -20]], "$accent", 30, behind=True)])

# a soldier's armour: orange chest, cream shoulder pads, dark belt
SOLDIER_ARMOR = dict(
    id="soldier-armor", name="Soldier battle armour", slot="top", colorable=True, default_color="#c9602a",
    default_accent="#f4e3b0", layers=[
        L("poly", "neck", [[-100, 8], [100, 8], [108, 266], [-108, 266]], "$color", 9),
        L("poly", "neck", [[-96, 8], [96, 8], [84, 150], [-84, 150]], "$accent", 9),
        L("line", "neck", [[-108, 238], [108, 238]], DARK, 12),
        L("poly", "arms", [[-24, -8], [-15, -22], [0, -26], [15, -22], [24, -8], [24, 152], [-24, 152]], DARK, 9),
        L("circle", "shoulders", [[26, 8]], "$accent", 9, r=58),
        L("circle", "hands", [[0, 4]], "#e8d0b0", 8, r=30)])

# a green lens over one eye, an ear piece and a short antenna
SCOUTER = dict(
    id="scouter", name="Scouter", slot="face", colorable=True, default_color="#2ee6a6",
    default_accent="#e0483c", layers=[
        L("line", "head", [[44, -10], [140, -22]], DARK, 7),
        L("circle", "head", [[148, -6]], "$accent", 7, r=26),
        L("ellipse", "head", [[44, -4]], "$color", 8, r=36, ry=26),
        L("line", "head", [[150, -30], [170, -90]], DARK, 5)])

ITEMS = [TYRANT_DOME, TYRANT_ARMOR, TYRANT_LEGS, TYRANT_BOOTS, TYRANT_TAIL, SOLDIER_ARMOR, SCOUTER]


def P(shape, pts, fill=None, width=8, **kw):
    return {"shape": shape, "pts": pts, "fill": fill, "width": width} | kw


PROPS = [  # hand space: the hand at (0, 0), y down, x away from the body
    dict(id="energy-orb", name="Energy orb", use_for="a glowing purple-pink energy ball on a fingertip",
         shapes=[P("circle", [[70, -30]], "#e8a6f4", 8, r=46), P("circle", [[70, -30]], "#ffffff", 0, r=22),
                 P("line", [[0, 0], [30, -14]], "#241c1a", 6)]),
    dict(id="goblet", name="Goblet", use_for="a wine goblet a tyrant sips from",
         shapes=[P("poly", [[-26, -70], [26, -70], [18, -28], [-18, -28]], "#e0483c", 7),
                 P("line", [[0, -28], [0, 8]], "#c8a24a", 7), P("line", [[-22, 8], [22, 8]], "#c8a24a", 8)]),
]

CAST = [
    {"id": "freeza", "name": "Lord Freeza", "color": WHITE,
     "top": {"style": "tyrant-armor", "color": WHITE, "accent_color": PURPLE},
     "headwear": {"kind": "tyrant-dome", "color": PURPLE, "accent": LILAC},
     "legwear": {"kind": "tyrant-legs", "color": WHITE, "accent": PURPLE},
     "footwear": {"id": "tyrant-boots", "color": PURPLE}, "back": {"id": "tyrant-tail", "color": "#d9c8ec"},
     "default_expression": "deadpan"},
    {"id": "soldier", "name": "Soldier", "color": "#c9602a", "top": {"style": "soldier-armor", "color": "#c9602a",
                                                                    "accent_color": "#f4e3b0"},
     "hair": {"id": "short_hair", "color": "#2a1f18"}, "face": [{"id": "scouter", "color": "#2ee6a6"}],
     "legwear": "trousers", "default_expression": "worried"},
]

STORY = """# What if You Woke up as Lord Freeza

What if you woke up as Lord Freeza.
A hundred soldiers bow, and one brings your breakfast on a floating chair.
You toast your bread with a tiny finger beam. Then you charge your phone with it.
You are barely scratching the potential of your power.
You see, Freeza is an emperor of space. He sells whole planets to the highest bidder.
Space has no air, and it is two hundred and seventy degrees below zero. A human passes out in fifteen seconds. You nap there.
Your soldier's scouter reads your power. The number is so big, the scouter bursts.
Now you want a planet.
A planet is held together by its own gravity.
To pull the Earth apart, you need all the energy the Sun makes in one week.
So you point one finger at the Earth.
You squeeze a week of sunlight into a purple ball the size of a coin.
You let it go.
The ground glows. The oceans lift. The sky turns white.
The Earth breaks into a million pieces. In space, nobody hears it.
!! The planet is gone. But your breakfast is still warm.
"""

UPLOAD = f"""# What if - Part 3

## YouTube

### Title

{TITLE}

### Description

Space emperors do not need a reason to delete a planet. Just a week of sunlight and one finger. #whatif #anime #science #space #shorts

### Pinned comment

The math is real: pulling the Earth apart takes about 2.2 x 10^32 joules, the Sun's output for a week. The finger is anime. 🟣
"""


def narration(story: str) -> str:
    """the spoken text on one line: every line that is not the title, with the !! marker dropped"""
    return " ".join(ln.removeprefix("!! ") for ln in story.splitlines() if ln.strip() and not ln.startswith("#")) + "\n"


def seed(library) -> list[str]:
    for item in ITEMS:
        io.save_wardrobe_item(library, WardrobeItem.model_validate(item))
    for prop in PROPS:
        io.save_prop(library, CustomProp.model_validate(prop))
    return [f"wardrobe {d['id']}" for d in ITEMS] + [f"prop {d['id']}" for d in PROPS]


if __name__ == "__main__":
    library = Path(sys.argv[1]).resolve()
    os.environ["SCRIBBLE_LIBRARY"] = str(library)
    print("\n".join(seed(library)))
    from api.cast_routes import merge_cast
    from api.part_routes import put_story_md, put_upload_md, UploadText
    from pipeline.scribble import cli
    from pipeline.scribble.io import load_series, part_dir_of

    series_dir = cli.series_dir(argparse.Namespace(library=str(library), slug=SLUG))
    merge_cast(SLUG, CAST)
    parts = load_series(series_dir / "series.json").parts
    if "part-03" not in parts:
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=SLUG, title=TITLE))
    put_story_md(SLUG, "part-03", UploadText(text=STORY))
    put_upload_md(SLUG, "part-03", UploadText(text=UPLOAD))
    (part_dir_of(series_dir, "part-03") / "script-for-tts.txt").write_text(narration(STORY), encoding="utf-8", newline="\n")
    print("part-03 ready: record the voice in the app")
