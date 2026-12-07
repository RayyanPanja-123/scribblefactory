"""library/creatures.json: custom creatures, their rigs, faces and shapes."""

from typing import Literal
from pydantic import Field, field_validator, model_validator
from .base import HexColor, Slug, Strict
from .items import (WorldObject)
from .shapes import (CreatureShape, Point)


# --- library/creatures.json (non-human cast bodies, shared by every series) ---

CreatureRig = Literal["humanoid", "bird", "quadruped", "biped", "crawler"]


# part -> required, per rig (keep equal to engine/page/creatures.js RIGS). A humanoid is a stickman: no shape parts,
# only its build (proportions + head colour)
RIG_PARTS: dict[str, dict[str, bool]] = {
    "humanoid": {},
    "bird": {"body": True, "head": True, "wing": True, "leg": True, "tail": False, "stump": False},
    "quadruped": {"body": True, "head": True, "leg_front": True, "leg_back": True, "tail": False, "stump": False},
    "biped": {"body": True, "head": True, "arm": True, "leg": True, "tail": False, "stump": False},
    "crawler": {"body": True, "head": False, "tail": False, "stump": False},
}


JOINT_OF = {"head": "neck", "stump": "neck", "wing": "wing", "tail": "tail", "leg": "hip", "leg_front": "shoulder",
            "leg_back": "hip", "arm": "shoulder"}


HAND_RIGS = {"humanoid", "biped"}  # the rigs that hold props, give, carry and support
BEAK_RIGS = {"bird"}  # no hands, but a beak: can still be handed a prop and hand it on (give / receive), nothing else


# engine/page/creatures.js BUILTIN: id -> (rig, has a stump)
BUILTIN_CREATURES = {"human": ("humanoid", False), "chicken": ("bird", True), "cat": ("quadruped", True),
                     "horse": ("quadruped", True), "monkey": ("biped", True), "snake": ("crawler", True)}


class HumanoidBuild(Strict):
    """a humanoid's proportions as factors of the stickman's (1 = the default human), and its head colour"""
    head: float = Field(default=1, ge=0.7, le=1.3, description="head size")
    body_w: float = Field(default=1, ge=0.7, le=1.3, description="body width")
    body_h: float = Field(default=1, ge=0.7, le=1.3, description="body height")
    leg: float = Field(default=1, ge=0.7, le=1.3, description="leg length")
    arm: float = Field(default=1, ge=0.7, le=1.3, description="arm length")
    head_color: HexColor = Field(default="#ffffff", description="head fill (skin)")


# --- actions: built-in ones are code in the engine; custom ones (library/actions.json) are keyframes it plays ---

# every built-in actor action and what it is (keep the names equal to engine/page/actions.js BUILTIN_ACTIONS):
# do: @do can ask for it; hands: needs a body with hands; moving: walks across the stage; partner: has a target
# actor; prop: names a prop; mood: a crowd mood too
ACTIONS: dict[str, frozenset[str]] = {k: frozenset(v) for k, v in {
    "idle": {"do"}, "walk": {"do", "moving"}, "run": {"do", "moving"}, "talk": {"do"}, "point": {"do"},
    "react": {"do"}, "wave": {"do"}, "ride": set(), "stagger": {"do", "moving"}, "lie": {"do"}, "collapse": {"do"},
    "eat": {"do", "prop"}, "give": {"do", "hands", "partner", "prop"}, "receive": {"partner"},
    "carry": {"do", "hands", "partner", "moving"}, "carried": {"partner"},
    "support": {"do", "hands", "partner", "moving"}, "supported": {"partner"},
    "cheer": {"do", "mood"}, "angry": {"do", "mood"}, "gasp": {"do", "mood"}, "salute": {"do", "mood"},
    # World Item interactions: @do <cast>: <action> <item tag> (ITEM_ACTIONS: the capability each needs)
    "pickup": {"do", "hands", "item"}, "drop": {"do", "hands", "item"}, "open": {"do", "hands", "item"},
    "close": {"do", "hands", "item"}, "push": {"do", "hands", "item"}, "sit": {"do", "item"},
    "enter": {"do", "item"}, "exit": {"do", "item"},
    "climb": {"do"},  # the planner turns it into a walk along the set's trail (the engine never sees it)
    "don": {"do", "hands", "wear"},  # puts on a wardrobe item (headwear, back) halfway through the shot and keeps it on
    "stand": {"do"},  # gets up off what it sits on (sit lasts until the sitter's next @do); else stands as it is
}.items()}


WorldObject.model_rebuild()


class CreatureFace(Strict):
    eye: Point | None = Field(default=None, description="eye centre (head space; body space without a head): a dot "
                                                        "that blinks")
    mouth: Point | None = Field(default=None, description="mouth centre: opens while talking, hidden when shut")
    eye2: Point | None = Field(default=None, description="a second eye centre, same look as the first")
    eye_size: Point | None = Field(default=None, description="eye x / y radius in px (default a 10 px dot): a tall "
                                                             "eye is [14, 50]; a blink squashes it flat")
    eye_fill: HexColor | None = Field(default=None, description="eye colour (default ink)")
    mouth_size: Point | None = Field(default=None, description="mouth width, and height when fully open, in px")
    space: Literal["head", "body"] = Field(default="head", description="where the face is drawn: with the head (it "
                                                                       "nods) or on the body")


class CustomCreature(Strict):
    id: Slug = Field(description="the body name used in series.json cast")  # checked: _not_builtin
    name: str = Field(min_length=1, max_length=40)
    use_for: str | None = Field(default=None, max_length=200, description="when a story should use it (shown to the "
                                                                       "story AI; never changes the drawing)")
    rig: CreatureRig = Field(description="how it moves: humanoid (a stickman: face, costume, hands), bird, quadruped, "
                                         "biped (has hands), crawler")
    accent: HexColor = Field(default="#3a2a1e", description="$accent when the cast member has no accent colour")
    joints: dict[str, Point] = Field(default={}, description="where each part attaches, ground space: hip, shoulder, "
                                                             "neck, wing, tail (not for a humanoid)")
    face: CreatureFace = CreatureFace()
    wobble: float = Field(default=0, ge=0, le=3, description="hand-drawn warp of every line as it moves (0 = the "
                                                              "renderer's plain marker jitter)")
    jelly: float = Field(default=0, ge=0, le=1, description="jelly: the upper body and face sway and lag, more while "
                                                             "it moves")
    parts: dict[str, list[CreatureShape]] = Field(default={}, description="part -> shapes, drawn in order (later on "
                                                                          "top; not for a humanoid)")
    build: HumanoidBuild | None = Field(default=None, description="humanoid only: proportions and head colour")

    @field_validator("id")
    @classmethod
    def _not_builtin(cls, v):
        if v in BUILTIN_CREATURES or v == "stickman":
            raise ValueError(f"{v} is a built-in body")
        return v

    @model_validator(mode="after")
    def _fits_rig(self):
        if self.rig == "humanoid":
            if self.parts or self.joints or self.face != CreatureFace():
                raise ValueError("a humanoid is a stickman: no parts, joints or face, only a build")
            if self.build is None:
                self.build = HumanoidBuild()
            return self
        if self.build is not None:
            raise ValueError("build is for a humanoid only")
        spec = RIG_PARTS[self.rig]
        if bad := sorted(set(self.parts) - set(spec)):
            raise ValueError(f"{', '.join(bad)}: not a {self.rig} part (parts: {', '.join(spec)})")
        if missing := [p for p, need in spec.items() if need and not self.parts.get(p)]:
            raise ValueError(f"a {self.rig} needs {', '.join(missing)}")
        if too_big := [p for p, shapes in self.parts.items() if not 1 <= len(shapes) <= 60]:
            raise ValueError(f"{', '.join(too_big)}: 1 to 60 shapes per part")
        need = {JOINT_OF[p] for p in self.parts if p != "body"} | ({"hip"} if self.rig != "crawler" else set())
        if missing := sorted(need - set(self.joints)):
            raise ValueError(f"joints: {', '.join(missing)} missing")
        if extra := sorted(set(self.joints) - need):
            raise ValueError(f"joints: {', '.join(extra)} not used by any part")
        return self


class CreatureLibrary(Strict):
    schema_version: Literal[1] = 1
    creatures: list[CustomCreature] = []

    @field_validator("creatures")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({p.id for p in v if sum(q.id == p.id for q in v) > 1}):
            raise ValueError(f"creature ids must be unique: {', '.join(dupes)}")
        return v
