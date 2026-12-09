"""Add the POV book World Item: an open book held up in front of the camera by two black hands, one state per page text
(a picture drawn here with a handwriting font, stored like an uploaded picture). Put it on the front layer:
`@item book: open-book front center my-son-timmy`, then `@item book: state <other>` / `@item book: remove`.
Re-running rewrites it. Usage: python scripts/seed_pov_book.py <library dir>"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.scribble import io  # noqa: E402
from pipeline.scribble.schemas import WorldObject  # noqa: E402

FONT = "C:/Windows/Fonts/comic.ttf"
PAGES = {"my-son-timmy": "My son\nTimmy"}  # state -> page text; add states here


def page_png(text: str, path: Path) -> None:
    img = Image.new("RGBA", (560, 380), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, 118 if "\n" in text else 96)
    d.multiline_text((280, 190), text, font=f, fill="#1c1a1a", anchor="mm", align="center", spacing=6)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def sh(shape, pts, fill=None, width=8, when=None, **kw):
    return {"shape": shape, "pts": pts, "fill": fill, "width": width, "when": when} | kw


def item() -> dict:
    states = list(PAGES)
    shapes = [
        sh("rect", [[-460, -520], [-6, -80]], "#fbfaf4", 9), sh("rect", [[6, -520], [460, -80]], "#f1efe6", 9),
        sh("rect", [[-480, -80], [480, -56]], "#d9d4c4", 7),  # the page edges below
        sh("line", [[0, -525], [0, -75]], "#1c1a1a", 12),
        sh("poly", [[-460, -520], [-6, -520], [-6, -480], [-460, -420]], "#ffffff", 0),  # a soft light across the left page
        sh("line", [[-420, -480], [-60, -480]], "#cfcab9", 3), sh("line", [[60, -480], [420, -480]], "#cfcab9", 3),
        # the two black hands holding the bottom corners, arms running off the frame
        sh("line", [[-470, -70], [-560, 24]], "#1c1a1a", 22), sh("line", [[470, -70], [560, 24]], "#1c1a1a", 22),
        sh("circle", [[-470, -70]], "#1c1a1a", 6, r=34), sh("circle", [[470, -70]], "#1c1a1a", 6, r=34)]
    shapes += [sh("image", [[6, -500], [454, -100]], None, 0, [s], src=f"{s}.png") for s in states]
    return dict(id="open-book", name="Open book (POV)", category="other", capabilities=[], carry_mode="none", look="card",
                size=2.2, layer="front", states=states, shapes=shapes)


def seed(library) -> list[str]:
    for s, text in PAGES.items():
        page_png(text, Path(library) / "images" / "objects" / "open-book" / f"{s}.png")
    io.save_object(library, WorldObject.model_validate(item()))
    return ["object open-book"]


if __name__ == "__main__":
    print("\n".join(seed(Path(sys.argv[1]))))
