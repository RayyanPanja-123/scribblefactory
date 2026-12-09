"""Small models shared by the library catalogs: points, set pieces (with their textures and labels), item and creature shapes."""

from typing import Literal
from pydantic import Field, model_serializer, model_validator
from .base import HexColor, Slug, Strict


# --- library/props.json (custom props, shared by every series) ---

Point = tuple[float, float]


Point3 = tuple[float, float, float]


# surface patterns a piece can carry (engine/page/world.js TEXTURES); each is drawn in the piece's colour
PieceTexture = Literal["bricks", "planks", "tiles", "marble", "stone", "strata", "wood", "straw"]


class PieceLabel(Strict):
    """text drawn on a box piece: on its front face (a sign, a screen, a door plate), or across its top when the box is
    a flat decal (a floor marking). The text is scaled down to fit the face; a plate is a filled, inked backing."""
    text: str = Field(min_length=1, max_length=40)
    color: HexColor = "#1c1a1a"
    size: float = Field(default=0.3, gt=0, le=3, description="text height, world units")
    plate: HexColor | None = Field(default=None, description="a backing colour behind the text; none: bare lettering")


class SetPiece(Strict):
    """one primitive of a custom set, in world units: actors stand on y = 0, z = 0, x in -2..2; the back wall of an
    indoor set is at z -2.6. Anything across the stage (|x| < 2.2) must sit behind z -1, nothing forward of z 0.6
    (the engine checks this stage clearance when it builds the set)."""
    shape: Literal["box", "cyl", "ball", "mound"]
    at: Point3 = Field(description="the centre")
    size: list[float] = Field(min_length=1, max_length=3, description="box: width, height, depth; cyl: top radius, "
                                                                      "bottom radius, height; ball: radius; "
                                                                      "mound: radius, height factor")
    color: HexColor
    backdrop: bool = Field(default=False, description="scenery that is never hidden behind an actor (walls, far hills)")
    outline: bool = True
    texture: PieceTexture | None = Field(default=None, description="a surface pattern in the piece's colour (bricks, "
                                                                   "planks, tiles, marble, stone, strata: soil layers "
                                                                   "in fixed earth colours); none: a flat marker fill")
    label: PieceLabel | None = Field(default=None, description="text on a box: a sign, a screen readout, a floor marking")

    @model_serializer(mode="wrap")
    def _omit_texture(self, handler):
        return omit_defaults(handler(self), type(self), ("texture", "label"))

    @model_validator(mode="after")
    def _fits(self):
        if self.label and self.shape != "box":
            raise ValueError("label: only a box can carry text")
        need = {"box": 3, "cyl": 3, "ball": 1, "mound": 2}[self.shape]
        if len(self.size) != need:
            raise ValueError(f"{self.shape} takes {need} size value{'s' if need > 1 else ''}")
        if any(not 0 <= v <= 80 for v in self.size) or not any(self.size):
            raise ValueError("sizes must be 0..80 and not all 0")
        if any(abs(v) > 80 for v in self.at):
            raise ValueError("pieces must stay within 80 units of the stage")
        return self


def omit_defaults(d: dict, model, names) -> dict:
    """drop the given fields from a dump while they hold their defaults: rows saved before they existed keep their
    exact bytes (stage hashes run over the catalogs)"""
    for k in names:
        f = model.model_fields[k]
        if k in d and d[k] == (f.default_factory() if f.default_factory else f.default):
            d.pop(k)
    return d


class CreatureShape(Strict):
    """one piece of a creature part, in canvas px, facing right, y down: the body around the ground point under the
    creature, every other part around its joint, at rest (legs and arms hang down from it). A stickman stands about
    950 px tall; the card is 1024 px wide (x -512..512) and tall (y -1000..24 for the body)."""
    shape: Literal["rect", "circle", "ellipse", "line", "poly"]
    pts: list[Point] = Field(min_length=1, max_length=40, description="rect: 2 corners; circle / ellipse: the centre; "
                                                                      "line: 2+ points; poly: 3+ points (closed)")
    r: float | None = Field(default=None, gt=0, le=600, description="circle: radius; ellipse: x radius")
    ry: float | None = Field(default=None, gt=0, le=600, description="ellipse: y radius")
    rot: float = Field(default=0, ge=-180, le=180, description="ellipse: turn in degrees, clockwise")
    fill: HexColor | Literal["$main", "$accent"] | None = Field(
        default=None, description="$main: the cast member's top colour; $accent: its accent colour (else the "
                                  "creature's); none: outline only. For a line: its colour (default ink)")
    width: float = Field(default=8, ge=0, le=40, description="outline / line width; 0: no outline")

    @model_validator(mode="after")
    def _fits(self):
        need = {"rect": (2, 2), "circle": (1, 1), "ellipse": (1, 1), "line": (2, 40), "poly": (3, 40), "image": (2, 2)}[self.shape]
        if not need[0] <= len(self.pts) <= need[1]:
            raise ValueError(f"{self.shape} takes {need[0] if need[0] == need[1] else f'{need[0]}+'} points")
        if (self.shape in ("circle", "ellipse")) != (self.r is not None):
            raise ValueError("r is for circles and ellipses, and each needs one")
        if (self.shape == "ellipse") != (self.ry is not None):
            raise ValueError("ry is for ellipses, and every ellipse needs one")
        if any(abs(v) > 1024 for p in self.pts for v in p):
            raise ValueError("points must stay within 1024 px")
        return self


class ItemShape(CreatureShape):
    """one ink shape of a card World Item (canvas px, y down, the base point at 0, 0). An image is a picture of the
    item's library/images/objects/<id>/ folder, stretched between its 2 corners like a rect (width: its ink frame)"""
    shape: Literal["rect", "circle", "ellipse", "line", "poly", "image"]
    src: str | None = Field(default=None, pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*\.(png|jpg|webp)$", max_length=60,
                            description="image: the file name of the picture (uploaded on the item); other shapes: none")
    when: list[Slug] | None = Field(default=None, description="only in these states; none: always")
    layer: Literal["back", "front"] = Field(default="front", description="back: behind the riders seated in the item "
                                                                         "(seat backs); front: over them (the body)")

    @model_validator(mode="after")
    def _image(self):
        if (self.shape == "image") != (self.src is not None):
            raise ValueError("src is for images, and every image needs one")
        return self

    @model_serializer(mode="wrap")
    def _omit_layer(self, handler):
        return omit_defaults(handler(self), type(self), ("layer", "src"))
