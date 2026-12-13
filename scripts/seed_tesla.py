"""One Part Shorts part 7, "Nikola Tesla Fights the Power Company Over Free Wi-Fi", as a film-engine short.
Adds a wardrobe coat (Tesla's frock coat, white shirt front, red bow tie) and a call-centre headset, one prop (a retro phone handset),
the cast members tesla and rep, and the part (story.md, upload.md, script-for-tts.txt, engine = film). Existing cast and parts are not
touched; re-running rewrites only these ids and this part's story. The voice is yours to record in the app; the film is built by
scripts/gen_tesla_film.py once the voice (and so the word timing) exists.
Usage: python scripts/seed_tesla.py <library dir>   (try it on a copy of the library's database first)"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import CustomProp, WardrobeItem  # noqa: E402

SLUG = "one-part-shorts"
TITLE = "Nikola Tesla Fights the Power Company Over Free Wi-Fi"
INK, RED, SKIN = "#1c1b2b", "#e8333a", "#fbf9f2"


def L(shape, anchor, pts, fill="$color", width=8, behind=False, **kw):
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "behind": behind} | kw


# a dark frock coat over a white shirt front with a red bow tie, little white cuffs
TESLA_COAT = dict(
    id="tesla-coat", name="Tesla frock coat and bow tie", slot="top", colorable=True, default_color="#1c2a5a",
    default_accent=RED, layers=[
        L("poly", "neck", [[-100, 8], [100, 8], [108, 266], [-108, 266]], "$color", 9),
        L("poly", "neck", [[-36, 8], [36, 8], [24, 214], [-24, 214]], "#ffffff", 7),
        L("poly", "neck", [[-40, 14], [0, 28], [-40, 44]], "$accent", 6), L("poly", "neck", [[40, 14], [0, 28], [40, 44]], "$accent", 6),
        L("circle", "neck", [[0, 28]], "$accent", 6, r=10),
        L("circle", "neck", [[0, 110]], "#ffffff", 5, r=7), L("circle", "neck", [[0, 160]], "#ffffff", 5, r=7),
        L("poly", "arms", [[-24, -8], [-15, -22], [0, -26], [15, -22], [24, -8], [24, 152], [-24, 152]], "$color", 9),
        L("rect", "arms", [[-27, 126], [27, 152]], "#ffffff", 7),
        L("circle", "hands", [[0, 4]], SKIN, 8, r=28)])

# a call-centre headset: a band over the head, an ear cup each side, a mic on a boom
HEADSET = dict(
    id="call-headset", name="Call-centre headset", slot="headwear", colorable=True, default_color="#2f55c4",
    default_accent="#ff6a13", layers=[
        L("line", "head", [[-146, -20], [-140, -100], [-80, -160], [0, -176], [80, -160], [140, -100], [146, -20]], INK, 12),
        L("circle", "head", [[-150, 0]], "$color", 8, r=38), L("circle", "head", [[150, 0]], "$color", 8, r=38),
        L("line", "head", [[150, 30], [128, 112], [70, 150]], INK, 7), L("circle", "head", [[66, 152]], "$accent", 7, r=16)])

PROPS = [  # hand space: the hand at (0, 0), y down, x away from the body
    dict(id="phone-handset", name="Retro phone handset", use_for="an old black telephone handset held to the ear",
         shapes=[{"shape": "rect", "pts": [[-16, -78], [16, 34]], "fill": INK, "width": 8},
                 {"shape": "circle", "pts": [[0, -78]], "r": 26, "fill": INK, "width": 8},
                 {"shape": "circle", "pts": [[0, 34]], "r": 24, "fill": INK, "width": 8},
                 {"shape": "line", "pts": [[0, -78], [0, -96]], "fill": "#6a6a7a", "width": 6}]),
]

CAST = [
    {"id": "tesla", "name": "Nikola Tesla", "color": "#1c2a5a",
     "top": {"style": "tesla-coat", "color": "#1c2a5a", "accent_color": RED},
     "hair": {"id": "short_hair", "color": INK}, "facial_hair": {"id": "moustache", "color": INK},
     "legwear": "trousers", "props": [{"kind": "phone-handset", "hand": "right"}], "default_expression": "determined"},
    {"id": "rep", "name": "Call-Centre Rep", "color": "#ff8a1f",
     "top": {"style": "button-shirt", "color": "#ff8a1f", "accent_color": "#ffffff"},
     "headwear": {"kind": "call-headset", "color": "#2f55c4", "accent": "#ff6a13"},
     "hair": {"id": "short_hair", "color": "#6a3b1f"}, "legwear": "trousers", "default_expression": "bored"},
]

STORY = """# Nikola Tesla Fights the Power Company Over Free Wi-Fi

@voice-speed 1.2

The man who invented wireless power pays for Wi-Fi.
You see, Nikola Tesla called his internet company. He waited forty minutes on hold.
Then he told the rep he invented wireless power.
The rep did not care. He read the bill.
A router rental fee. A data cap fee. And a convenience fee.
Convenient for who? For the company.
Tesla snapped. Energy should be free for everyone.
So he built a giant tower in his backyard.
Lightning shot out of the coil. Every phone in town got five bars.
Then the phone rang. His free trial had expired.
The tower went dark. Tesla paid the bill.
!! The man who invented wireless power is still on hold.
"""

UPLOAD = f"""# One Part Shorts - Part 7

## YouTube

### Title

{TITLE}

### Description

Nikola Tesla dreamed of free wireless power for everyone. Then he called customer service. #tesla #funny #history #shorts

### Pinned comment

Tesla really did build the Wardenclyffe Tower to send power and messages through the air with no wires. The convenience fee is fiction. ⚡
"""


def narration(story: str) -> str:
    """the spoken text on one line: every line that is not the title or a directive, with the !! marker dropped"""
    return " ".join(ln.removeprefix("!! ") for ln in story.splitlines() if ln.strip() and not ln.startswith(("#", "@"))) + "\n"


def seed(library) -> list[str]:
    for item in (TESLA_COAT, HEADSET):
        io.save_wardrobe_item(library, WardrobeItem.model_validate(item))
    for prop in PROPS:
        io.save_prop(library, CustomProp.model_validate(prop))
    return [f"wardrobe {d['id']}" for d in (TESLA_COAT, HEADSET)] + [f"prop {d['id']}" for d in PROPS]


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
    if "part-07" not in parts:
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=SLUG, title=TITLE))
    put_story_md(SLUG, "part-07", UploadText(text=STORY))
    put_upload_md(SLUG, "part-07", UploadText(text=UPLOAD))
    (part_dir_of(series_dir, "part-07") / "script-for-tts.txt").write_text(narration(STORY), encoding="utf-8", newline="\n")
    cli.cmd_set_engine(argparse.Namespace(library=str(library), slug=SLUG, part="part-07", engine="film"))
    print("part-07 ready: record the voice in the app")
