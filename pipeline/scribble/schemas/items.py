"""World Items (library/objects.json): cards that stand on a set, with their looks, emitters, animations and sounds."""

import re
from typing import Literal
from pydantic import Field, field_validator, model_serializer, model_validator
from .base import HexColor, Slug, Strict
from .shapes import (ItemShape, Point, Point3, SetPiece, omit_defaults)


WorldObjectCategory = Literal["vehicle", "container", "furniture", "equipment", "debris", "sky", "env", "scifi", "other"]


WorldObjectCapability = Literal["move", "carry", "enter", "ride", "open", "close", "break", "steal", "remove", "sit",
                                "push"]


WorldObjectCarryMode = Literal["none", "one-hand", "two-hand", "vehicle"]


# --- World Items: a world object drawn as a 2D ink card (look "card") instead of 3D pieces ---
ItemLook = Literal["pieces", "card"]


# sky: far behind everything (no haze, barely moves in travel shots); back: distant, hazed; mid: scenery behind the
# stage; stage: beside the actors; front: in front of the whole cast (a table, a rail, a foreground plant). Keep equal to engine/page/items.js LAYERS and stages/shots.py ITEM_LAYERS.
ItemLayer = Literal["sky", "back", "mid", "stage", "front"]


ItemDrawer = Literal["planet", "saucer", "pod", "bench", "crystal", "sun", "plant"]  # built-in drawings (engine/page/items.js DRAWERS)


# card width / height per drawing (engine items.js DRAWERS aspect; own shapes: 1): the planner spaces stage items by it
ITEM_ASPECT = {"planet": 1.6, "saucer": 2.2, "pod": 1.3, "bench": 2.0, "crystal": 0.6, "sun": 1.0, "plant": 0.7}


# a drawing's options (WorldObject params): main / accent its default colours, rings (planet) 0..3, stalks (plant) 1..6
ITEM_PARAMS = {"main": "colour", "accent": "colour", "rings": (0, 3), "stalks": (1, 6)}


ItemAnchor = Literal["handle", "seat", "pickup"]


# @do <cast>: <action> <item tag>: the capability the item needs for each item action
ITEM_ACTIONS = {"pickup": "carry", "drop": "carry", "open": "open", "close": "close", "push": "push", "sit": "sit",
                "enter": "enter", "exit": "enter"}


ITEM_KEYWORDS = ("remove", "state")  # @item <tag>: remove | state <s>: never a state name


class ItemEmitter(Strict):
    """particles a card item gives off all the time (engine/page/fx3d.js): a fire, smoke, sparks, a trail behind it"""
    kind: Literal["fire", "smoke", "sparks", "trail"]
    at: Point = Field(default=(0, 0.3), description="where it comes from: world units from the card's base point, x toward its front, y up")
    when: list[Slug] | None = Field(default=None, description="only in these states; none: always")
    scale: float = Field(default=1, ge=0.2, le=5, description="size of the particles and their spread")


class ItemAnim(Strict):
    """one looping animation of a card item, a pure function of time (any frame renders alone)"""
    kind: Literal["rotate", "sway", "bob", "drift", "pulse", "blink", "flow"] = Field(
        description="rotate: spins amp degrees/s; sway: tilts +-amp degrees about its base; bob: rises and falls +-amp "
                    "units; drift: wanders +-amp units sideways; pulse: grows and shrinks by amp (share, 0..0.9); "
                    "blink: fades by amp (share, 0..1); flow: scrolls the drawing's flowing layer (planet bands) hz "
                    "times a second")
    amp: float = Field(default=1, ge=0, le=360)
    hz: float = Field(default=0.2, gt=0, le=5, description="cycles per second (not rotate)")
    when: list[Slug] | None = Field(default=None, description="only in these states; none: always")

    @model_validator(mode="after")
    def _shares(self):
        if self.kind in ("pulse", "blink") and self.amp > (0.9 if self.kind == "pulse" else 1):
            raise ValueError(f"{self.kind}: amp is a share, at most {0.9 if self.kind == 'pulse' else 1}")
        return self


class ItemSound(Strict):
    """a sound of a card item. Without `every` it is a bed: it loops quietly while the item is in one of its `when`
    states (a lit forge crackles). With `every` it is a cue every that many seconds while it is (a ticking clock, an
    anvil), counted from each shot's start, and `burst` throws that particle effect from the item on the same frame."""
    sound: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", max_length=60, description="an sfx id")
    volume: float = Field(default=0.6, ge=0, le=1)
    when: list[Slug] | None = Field(default=None, description="only in these states; none: always")
    every: float | None = Field(default=None, ge=0.3, le=30, description="seconds between cues; none: a looped bed")
    burst: Literal["sparks", "hit", "smoke", "fire", "explode"] | None = Field(default=None, description="an effect thrown from the item on each cue")

    @model_validator(mode="after")
    def _burst_needs_cues(self):
        if self.burst and not self.every:
            raise ValueError("burst: needs every (an effect goes with each cue, not with a looped bed)")
        return self


class ItemView(Strict):
    """a head-on drawing of a card item, for `@cam on <item> mount front | behind`: the camera rides the item and sees
    its front or its back instead of the side drawing. Same canvas px as the item's shapes, but x runs across the view
    (screen right is +), so the seats sit side by side."""
    shapes: list["ItemShape"] = Field(min_length=1, max_length=60, description="ink shapes of this view (canvas px, base point at 0, 0)")
    seats: list[Point] = Field(default_factory=list, max_length=4, description="where riders sit in this view (hips): x across (screen "
                                                                              "right +), y up, in world units from the base point")
    clip_y: float | None = Field(default=None, description="riders are drawn only above this height; none: the item's own")


class WorldObject(Strict):
    """Reusable geometry and interaction capabilities for a large scene object (UI: World Items).

    Unlike a Prop, a WorldObject is not owned by a cast member and is not attached to a hand. Its state belongs to
    the scene and can persist across shots. look "pieces": the set-piece primitives; look "card": a 2D ink drawing
    (a built-in drawer, or shapes) on a camera-facing card that can animate, fly a path and change state.
    """
    id: Slug
    name: str = Field(min_length=1, max_length=40)
    category: WorldObjectCategory = "other"
    capabilities: list[WorldObjectCapability] = Field(default_factory=list, max_length=9)
    carry_mode: WorldObjectCarryMode = "none"
    pieces: list[SetPiece] = Field(default_factory=list, max_length=20)
    # card items (all left out of the saved row at their defaults)
    look: ItemLook = "pieces"
    draw: ItemDrawer | None = Field(default=None, description="card: a built-in drawing; none: its shapes")
    shapes: list["ItemShape"] = Field(default_factory=list, max_length=60,
                                      description="card without draw: ink shapes, canvas px around the base point "
                                                  "(x -512..512, y up is negative: -1000..24), drawn in order")
    size: float = Field(default=1.0, gt=0, le=60, description="card: world units tall")
    layer: ItemLayer = "mid"
    states: list[Slug] = Field(default_factory=list, max_length=8, description="the first is the default state")
    anims: list[ItemAnim] = Field(default_factory=list, max_length=6)
    emitters: list[ItemEmitter] = Field(default_factory=list, max_length=4, description="particles it gives off (fire, smoke, sparks, trail)")
    sounds: list[ItemSound] = Field(default_factory=list, max_length=4, description="its sounds: beds while it is in a state, or cues with an effect on each")
    # interactions (Phase B): points in world units from the card's base point, x toward its front (mirrored when
    # it faces left), y up
    anchors: dict[ItemAnchor, Point] = Field(default_factory=dict, description="WORLD UNITS from the base point (not canvas px, unlike shapes) - handle: what open / close / push "
                                                                                 "reach for; seat: where sit puts the "
                                                                                 "hips; pickup: what pickup reaches for")
    seats: list[Point] = Field(default_factory=list, max_length=4, description="WORLD UNITS (not canvas px) - enter: where riders sit (hips), "
                                                                               "front to back")
    clip_y: float | None = Field(default=None, description="enter: riders are drawn only above this height (the "
                                                           "panel line): their legs are inside")
    views: dict[Literal["front", "back"], ItemView] = Field(default_factory=dict, description="head-on drawings: front (camera ahead, "
                                                                                              "looking back) and back (camera behind)")
    prop: Slug | None = Field(default=None, description="carry: the prop (library/props.json) held after "
                                                        "pickup")
    params: dict[str, float | str] = Field(default_factory=dict, description="the drawing's options: main / accent "
                                                                             "(default colours), rings (planet 0..3), "
                                                                             "stalks (plant 1..6)")

    @model_serializer(mode="wrap")
    def _omit_item_defaults(self, handler):
        return omit_defaults(handler(self), type(self), ("look", "draw", "shapes", "size", "layer", "states", "anims",
                                                         "emitters", "sounds", "anchors", "seats", "clip_y", "views", "prop", "params"))

    @model_validator(mode="after")
    def _capabilities(self):
        caps = set(self.capabilities)
        if "carry" in caps and self.carry_mode == "none":
            raise ValueError("a carryable world object needs carry_mode")
        if self.carry_mode != "none" and "carry" not in caps:
            raise ValueError("a world object's carry_mode requires the carry capability")
        if self.carry_mode == "two-hand" and "carry" not in caps:
            raise ValueError("two-hand objects must be carryable")
        return self

    @model_validator(mode="after")
    def _card(self):
        if bad := [s for s in self.states if s in ITEM_KEYWORDS]:
            raise ValueError(f"{', '.join(bad)} is reserved (@item <tag>: remove / state <s>), not a state name")
        if len(set(self.states)) != len(self.states):
            raise ValueError("states must be unique")
        if self.look == "pieces" and (self.draw or self.shapes or self.anims or self.emitters):
            raise ValueError("draw, shapes, anims and emitters are for a card (look: card)")
        if self.look == "card" and not (self.draw or self.shapes):
            raise ValueError("a card needs a built-in drawing (draw) or shapes")
        if self.look == "card" and self.pieces:
            raise ValueError("a card has no pieces")
        for a in self.anims:
            if bad := sorted(set(a.when or []) - set(self.states)):
                raise ValueError(f"anim {a.kind}: unknown state {', '.join(bad)}")
        for e in self.emitters:
            if bad := sorted(set(e.when or []) - set(self.states)):
                raise ValueError(f"emitter {e.kind}: unknown state {', '.join(bad)}")
        for s in self.shapes:
            if bad := sorted(set(s.when or []) - set(self.states)):
                raise ValueError(f"shape: unknown state {', '.join(bad)}")
        for side, v in self.views.items():
            for s in v.shapes:
                if bad := sorted(set(s.when or []) - set(self.states)):
                    raise ValueError(f"views.{side}: shape: unknown state {', '.join(bad)}")
        for x in self.sounds:
            if bad := sorted(set(x.when or []) - set(self.states)):
                raise ValueError(f"sound {x.sound}: unknown state {', '.join(bad)}")
        if self.look == "pieces" and (self.anchors or self.seats or self.clip_y is not None or self.prop or self.views):
            raise ValueError("anchors, seats, clip_y and prop are for a card (look: card)")
        reach = max(8.0, 2 * self.size)  # anchors, seats and clip_y are world units from the base point, not canvas px
        spots = [("anchors." + k, v) for k, v in self.anchors.items()] + [("seats", v) for v in self.seats]             + [("views." + side + ".seats", v) for side, view in self.views.items() for v in view.seats]
        for name, pt in spots:
            if max(abs(pt[0]), abs(pt[1])) > reach:
                raise ValueError(f"{name} {list(pt)}: world units from the base point (this item is {self.size:g} tall), "
                                 f"not canvas px; at most {reach:g} away")
        if self.clip_y is not None and abs(self.clip_y) > reach:
            raise ValueError(f"clip_y {self.clip_y:g}: world units (this item is {self.size:g} tall), not canvas px")
        for k, v in self.params.items():
            want = ITEM_PARAMS.get(k)
            if want is None:
                raise ValueError(f"params: unknown {k!r} (known: {', '.join(ITEM_PARAMS)})")
            if want == "colour" and not (isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", v)):
                raise ValueError(f"params.{k}: a #rrggbb colour")
            if want != "colour" and not (isinstance(v, (int, float)) and want[0] <= v <= want[1]):
                raise ValueError(f"params.{k}: a number {want[0]}..{want[1]}")
        caps = set(self.capabilities)
        if self.look == "card":  # what each interaction needs to play
            need = {"carry": (self.prop, "a prop (what the hand holds)"), "enter": (self.seats, "seats"),
                    "sit": ("seat" in self.anchors, "a seat anchor"),
                    "open": ({"open", "closed"} <= set(self.states), 'the states "open" and "closed"'),
                    "close": ({"open", "closed"} <= set(self.states), 'the states "open" and "closed"')}
            for cap, (ok, what) in need.items():
                if cap in caps and not ok:
                    raise ValueError(f"{cap}: a card that can {cap} needs {what}")
        return self


class WorldObjectInstance(Strict):
    """A named placement of a WorldObject in a set; its id is the story target. A card stands on `at` (its base);
    a sky / back card's base is its middle."""
    id: Slug
    object: Slug
    at: Point3
    visible: bool = True
    state: Slug | None = Field(default=None, description="card: its state here (none: its first)")
    color: HexColor | None = Field(default=None, description="card: $main (none: the drawing's own)")
    accent: HexColor | None = Field(default=None, description="card: $accent (none: the drawing's own)")
    at_wide: Point3 | None = Field(default=None, description="where it stands in a 16:9 frame (a wider view: spread "
                                                             "it out); none: at")

    @model_serializer(mode="wrap")
    def _omit_item_defaults(self, handler):
        return omit_defaults(handler(self), type(self), ("state", "color", "accent", "at_wide"))


class WorldObjectLibrary(Strict):
    schema_version: Literal[1] = 1
    objects: list[WorldObject] = []

    @field_validator("objects")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({o.id for o in v if sum(q.id == o.id for q in v) > 1}):
            raise ValueError(f"world object ids must be unique: {', '.join(dupes)}")
        return v
