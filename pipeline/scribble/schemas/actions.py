"""library/actions.json: custom @do actions (keys, sounds, prop requirements)."""

from typing import Literal
from pydantic import Field, field_validator, model_serializer, model_validator
from .base import Slug, Strict
from .creatures import (ACTIONS)
from .shapes import (omit_defaults)


actions_with = lambda trait: {a for a, t in ACTIONS.items() if trait in t}  # noqa: E731


class ActionKey(Strict):
    """one pose of a custom action. Angles in degrees from straight down, + toward +x: on the front view screen right
    (the left arm hangs out at about -16, the right at +16); on a side action FORWARD, the way the figure faces
    (arms[0] is then the back arm, arms[1] the front arm, and + lean bends forward)"""
    t: float = Field(ge=0, le=1, description="when, as a share of the action's duration")
    arms: tuple[tuple[float, float], tuple[float, float]] | None = Field(
        default=None, description="[[upper arm, forearm bend] left, [upper arm, forearm bend] right]; none: at rest")
    legs: tuple[float, float] | None = Field(default=None, description="[left, right] thigh angles, -90..90 (rest -6, 6); the "
                                                                       "feet stay on the ground; none: at rest")
    knees: tuple[float, float] | None = Field(default=None, description="[left, right] knee bends, 0 (straight) to 170: "
                                                                          "on a side action the shin folds back, behind "
                                                                          "the figure; facing the camera the knees bend "
                                                                          "outward (a front squat); none: straight")
    lean: float = Field(default=0, ge=-60, le=60, description="whole figure, about the feet; + leans toward +x. With "
                                                             "bent knees it bends at the hips instead (legs stay put)")
    ease: Literal["linear", "in-out", "back-out"] = Field(
        default="in-out", description="how the pose moves into this key from the one before: in-out (eases both ends), "
                                      "linear (steady), back-out (overshoots a little, then settles)")
    snap: bool = Field(default=False, description="arrive on this key exactly: no anticipation dip before it and no "
                                                  "spring past it (the engine adds both to big pose changes)")
    prop_turn: float = Field(default=0, ge=-720, le=720, description="degrees added to the angle of the prop(s) held "
                             "in the hand(s), eased between keys: 0 then 360 turns it once (a spun lightsaber)")

    prop_move: tuple[float, float] | None = Field(default=None, description="a prop held in BOTH hands: shifts where "
                             "both hands hold it, [x, y] px (x to the figure's right, y down), eased between keys: a "
                             "thrust, a raised blade, a lunge. none: where the prop's own hold puts it")

    @model_serializer(mode="wrap")
    def _omit_snap(self, handler):  # keys saved before snap / prop_turn / prop_move existed keep their bytes on a re-save
        return omit_defaults(handler(self), type(self), ("snap", "prop_turn", "prop_move"))

    @model_validator(mode="after")
    def _ranges(self):
        if self.arms and any(not -180 <= v <= 180 for arm in self.arms for v in arm):
            raise ValueError("arms: angles -180..180")
        if self.legs and any(not -90 <= v <= 90 for v in self.legs):
            raise ValueError("legs: angles -90..90")
        if self.knees and any(not 0 <= v <= 170 for v in self.knees):
            raise ValueError("knees: bends 0..170")
        if self.prop_move and any(abs(v) > 300 for v in self.prop_move):
            raise ValueError("prop_move: within 300 px")
        return self


class ActionSound(Strict):
    """a sound that lands at one moment of every pass through an action (the hammer's downstroke)"""
    at: float = Field(ge=0, lt=1, description="share of one pass (0 = its first key, 0.5 = halfway)")
    sound: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", max_length=60, description="an sfx id")
    volume: float = Field(default=1.0, ge=0, le=1)


class CustomAction(Strict):
    """an in-place move for humanoids (salute, bow, dance...): keyframes the engine blends between. @do <cast>:
    <id> plays it; other creatures stand idle through it."""
    id: Slug
    name: str = Field(min_length=1, max_length=40)
    use_for: str | None = Field(default=None, max_length=200, description="when a story should use it (shown to the "
                                                                       "story AI; never changes the drawing)")
    duration: float = Field(ge=0.2, le=10, description="seconds for one pass through the keys")
    loop: bool = Field(default=True, description="repeat for the whole shot; false: play once and hold the last key")
    facing: Literal["camera", "side"] = Field(default="camera", description="camera: front view; side: the figure "
                                                                            "turns to face left or right")
    move: float = Field(default=0, ge=-2.5, le=2.5, description="side only: units/s across the stage while it plays; "
                                                                "+ forward, - backward (a moonwalk), 0 in place")
    keys: list[ActionKey] = Field(min_length=1, max_length=40, description="in time order")
    requires_prop: list[Slug] = Field(default=[], max_length=12, description="prop-exclusive: the cast member must hold "
                                      "one of these props (any hand) for @do to play it; empty: global, anyone can")
    sounds: list[ActionSound] = Field(default=[], max_length=6, description="sounds placed on the action's pass: the "
                                      "planner cues one per pass of every shot that plays it, so they land on the beat")

    @model_serializer(mode="wrap")
    def _omit_requires(self, handler):  # actions saved before requires_prop / sounds existed keep their bytes on a re-save
        return omit_defaults(handler(self), type(self), ("requires_prop", "sounds"))

    @field_validator("requires_prop")
    @classmethod
    def _distinct(cls, v):
        if len(set(v)) != len(v):
            raise ValueError("requires_prop: each prop once")
        return v

    @field_validator("id")
    @classmethod
    def _not_builtin(cls, v):
        if v in ACTIONS:
            raise ValueError(f"{v} is a built-in action")
        return v

    @model_validator(mode="after")
    def _moves_sideways(self):
        if self.move and self.facing != "side":
            raise ValueError("move: only a side action crosses the stage (set facing to side)")
        if self.move and abs(self.move) < 0.3:
            raise ValueError("move: at least 0.3 units/s, or 0 to stay in place")
        if self.facing == "side" and any(k.arms and min(k.arms[0][1], k.arms[1][1]) < 0 for k in self.keys):
            raise ValueError("arms: on a side action both arms are in profile and an elbow only bends forward: "
                             "bends 0..180 (the - mirror bend is for the left arm of a camera action)")
        return self

    @field_validator("keys")
    @classmethod
    def _in_order(cls, v):
        if any(b.t < a.t for a, b in zip(v, v[1:])):
            raise ValueError("keys must be in time order (t ascending)")
        return v


class ActionLibrary(Strict):
    schema_version: Literal[1] = 1
    actions: list[CustomAction] = []

    @field_validator("actions")
    @classmethod
    def _unique(cls, v):
        ids = [a.id for a in v]
        if dupes := sorted({i for i in ids if ids.count(i) > 1}):
            raise ValueError(f"duplicate action id: {', '.join(dupes)}")
        return v
