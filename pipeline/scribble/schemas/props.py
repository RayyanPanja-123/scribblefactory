"""library/props.json: custom props shared by every series."""

from typing import Literal
from pydantic import Field, field_validator, model_serializer, model_validator
from .base import HexColor, Slug, Strict
from .series import PropAngle
from .shapes import (Point, omit_defaults)


class PropShape(Strict):
    """one piece of a custom prop, in hand space: the hand at (0, 0), y down, x away from the body (canvas px; the
    card is 1024 x 1024 with the figure in the middle 512, the starter props span about -40..110). Drawn with the same wobbly ink as the figure."""
    shape: Literal["rect", "circle", "line", "poly"]
    pts: list[Point] = Field(min_length=1, max_length=24, description="rect: 2 corners; circle: the centre; "
                                                                      "line: 2+ points; poly: 3+ points (closed)")
    r: float | None = Field(default=None, gt=0, le=200, description="circle: the radius")
    fill: HexColor | None = Field(default=None, description="no fill: outline only (ignored for line)")
    width: float = Field(default=8, ge=0, le=24, description="outline / line width; 0: no outline")
    name: str | None = Field(default=None, max_length=30, description="what the editor calls this part (Blade, Handle); never changes the drawing")

    @model_serializer(mode="wrap")
    def _omit_name(self, handler):
        return omit_defaults(handler(self), type(self), ("name",))

    @model_validator(mode="after")
    def _fits(self):
        need = {"rect": (2, 2), "circle": (1, 1), "line": (2, 24), "poly": (3, 24)}[self.shape]
        if not need[0] <= len(self.pts) <= need[1]:
            raise ValueError(f"{self.shape} takes {need[0] if need[0] == need[1] else f'{need[0]}+'} points")
        if (self.shape == "circle") != (self.r is not None):
            raise ValueError("r is for circles, and every circle needs one")
        if any(abs(v) > 300 for p in self.pts for v in p):
            raise ValueError("points must stay within 300 px of the hand")
        return self


class CustomProp(Strict):
    id: Slug = Field(description="the prop kind used in cast props and @do eat / give")  # checked: _not_builtin
    name: str = Field(min_length=1, max_length=40)
    use_for: str | None = Field(default=None, max_length=200, description="when a story should use it (shown to the "
                                                                       "story AI; never changes the drawing)")
    shapes: list[PropShape] = Field(min_length=1, max_length=40, description="drawn in order: later ones on top")
    angle: PropAngle = 0
    grip: tuple[float, float] | None = Field(default=None, description="the point of the shapes the hand holds "
                                             "(default 0,0), e.g. the middle of a staff's shaft")
    hand_under: bool = Field(default=False, description="draw the prop over the hand dot (the hand grips it from "
                                                        "behind): a paper, a notice, a flat sign; default: the hand over the prop")

    @model_serializer(mode="wrap")
    def _omit_hand_under(self, handler):  # props saved before it existed keep their exact bytes (stage hashes)
        return omit_defaults(handler(self), type(self), ("hand_under",))

    @model_validator(mode="before")
    @classmethod
    def _drop_two_hands(cls, v):  # the old hand-tuned two-hand hold: props saved with it still load, the engine poses both hands itself
        return {k: x for k, x in v.items() if k != "two_hands"} if isinstance(v, dict) else v

    @field_validator("grip")
    @classmethod
    def _grip_near(cls, v):
        if v is not None and any(abs(x) > 300 for x in v):
            raise ValueError("grip must stay within 300 px of the hand")
        return v

    @field_validator("id")
    @classmethod
    def _not_builtin(cls, v):
        if v == "none":
            raise ValueError("none is reserved")
        return v


class PropLibrary(Strict):
    schema_version: Literal[1] = 1
    props: list[CustomProp] = []

    @field_validator("props")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({p.id for p in v if sum(q.id == p.id for q in v) > 1}):
            raise ValueError(f"prop ids must be unique: {', '.join(dupes)}")
        return v
