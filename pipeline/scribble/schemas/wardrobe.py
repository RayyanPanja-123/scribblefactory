"""library/wardrobe.json: wearable items and their layers."""

from typing import Literal
from pydantic import Field, field_validator, model_validator
from .base import HexColor, Strict, WardrobeId
from .series import BUILTIN_WARDROBE, Expression, WardrobeAnchor, WardrobeSlotName
from .shapes import (Point)


# --- library/wardrobe.json (custom clothing, hair and cosmetics, shared by every series) ---

class WardrobeLayer(Strict):
    """one ink shape of a wardrobe item, in canvas px around its anchor (the default human: head radius 150, body 184
    wide and 300 tall, legs 220, arms 175). x: across (+ outward on the paired anchors shoulders / arms / hands / legs /
    feet, drawn on both sides, mirrored on the left); y: down (arms and legs: along the limb from the shoulder / hip).
    Torso anchors scale with body_w x body_h, arms and hands with arm, legs and feet with leg; head anchors (head,
    head_top, face, eyes, mouth) are in head space: they scale with the head and turn with the face."""
    shape: Literal["rect", "circle", "ellipse", "line", "poly"]
    anchor: WardrobeAnchor
    pts: list[Point] = Field(min_length=1, max_length=40, description="rect: 2 corners; circle / ellipse: the centre; "
                                                                      "line: 2+ points; poly: 3+ points (closed)")
    r: float | None = Field(default=None, gt=0, le=400, description="circle: radius; ellipse: x radius")
    ry: float | None = Field(default=None, gt=0, le=400, description="ellipse: y radius")
    rot: float = Field(default=0, ge=-180, le=180, description="ellipse: turn in degrees, clockwise")
    fill: HexColor | Literal["$color", "$accent"] | None = Field(
        default=None, description="$color: the worn colour (the cast member's for a colorable item, else the item's "
                                  "default_color); $accent: the worn accent (else default_accent); none: outline "
                                  "only. For a line: its colour (default ink)")
    width: float = Field(default=8, ge=0, le=40, description="outline / line width; 0: no outline")
    behind: bool = Field(default=False, description="drawn behind the head and body (long hair, a cape)")
    when: list[Expression] | None = Field(default=None, description="only with these expressions (blush: happy)")

    @model_validator(mode="after")
    def _fits(self):
        need = {"rect": (2, 2), "circle": (1, 1), "ellipse": (1, 1), "line": (2, 40), "poly": (3, 40)}[self.shape]
        if not need[0] <= len(self.pts) <= need[1]:
            raise ValueError(f"{self.shape} takes {need[0] if need[0] == need[1] else f'{need[0]}+'} points")
        if (self.shape in ("circle", "ellipse")) != (self.r is not None):
            raise ValueError("r is for circles and ellipses, and each needs one")
        if (self.shape == "ellipse") != (self.ry is not None):
            raise ValueError("ry is for ellipses, and every ellipse needs one")
        if any(abs(v) > 600 for p in self.pts for v in p):
            raise ValueError("points must stay within 600 px of the anchor")
        return self


class WardrobeItem(Strict):
    id: WardrobeId = Field(description="the id a cast slot uses")  # checked: _not_builtin
    name: str = Field(min_length=1, max_length=40)
    slot: WardrobeSlotName
    layers: list[WardrobeLayer] = Field(default=[], max_length=60, description="drawn in order: later ones on top")
    colorable: bool = Field(default=True, description="the cast member's colour replaces default_color in $color")
    default_color: HexColor = "#6b4f3a"
    default_accent: HexColor = Field(default="#3a2a1e", description="$accent when the cast member sets no accent")

    @field_validator("id")
    @classmethod
    def _not_builtin(cls, v):
        if v in BUILTIN_WARDROBE or v == "none":
            raise ValueError(f"{v} is a built-in wardrobe item" if v != "none" else "none is reserved")
        return v


class WardrobeLibrary(Strict):
    schema_version: Literal[1] = 1
    wardrobe: list[WardrobeItem] = []

    @field_validator("wardrobe")
    @classmethod
    def _unique(cls, v):
        ids = [x.id for x in v]
        if dupes := sorted({i for i in ids if ids.count(i) > 1}):
            raise ValueError(f"wardrobe ids must be unique: {', '.join(dupes)}")
        return v
