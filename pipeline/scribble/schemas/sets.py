"""library/sets.json: custom sets (floor, back wall or sky, lights, roads, scenery) and weather."""

from typing import Literal
from pydantic import Field, field_validator, model_serializer, model_validator
from .base import HexColor, Slug, Strict
from .items import (WorldObjectInstance)
from .shapes import (Point3, SetPiece, omit_defaults)


# --- library/sets.json (custom sets, shared by every series) ---

# the engine's hand-built sets (engine/page/world.js SETS) and whether they are indoor (back wall) or outdoor (can
# scroll: travel shots). The one Python list of them; a test keeps it in step with world.js.
BUILTIN_SETS = {"room": "indoor", "office": "indoor", "street": "outdoor", "dirt_road": "outdoor",
                "countryside": "outdoor", "orchard": "outdoor", "stadium": "outdoor"}


SetKind = Literal["indoor", "outdoor"]


WeatherKind = Literal["rain", "snow", "fog", "wind", "storm"]  # @weather; "clear" is no weather (None)


Intensity = Literal["light", "medium", "heavy"]


class Weather(Strict):
    """scene weather, drawn in ink by the engine (weather.js): fog behind the cast, the rest in front"""
    kind: WeatherKind
    intensity: Intensity = "medium"


class Trail(Strict):
    """the path a `@do <cast>: climb` follows on a set: stairs or a slope, from its foot to its top"""
    start: Point3 = Field(description="[x, y, z] of the foot: where a climb up starts (a climb down ends here)")
    end: Point3 = Field(description="[x, y, z] of the top; its y is higher than the foot's, x differs from the foot's")
    steps: int | None = Field(default=None, ge=2, le=60, description="stairs: the height rises in this many steps; "
                                                                     "none: a smooth slope")

    @model_validator(mode="after")
    def _rises(self):
        if self.end[1] <= self.start[1]:
            raise ValueError("trail: end must be higher than start (y)")
        if self.end[0] == self.start[0] and self.end[2] == self.start[2]:
            raise ValueError("trail: end must differ from start in x or z")
        return self


class SetLight(Strict):
    """a pool of light on the floor (a torch, a window, an oven glow): a soft additive disc, no light objects"""
    at: Point3 = Field(description="the centre; y is ignored (the pool lies on the floor)")
    color: HexColor = "#ffcf7a"
    radius: float = Field(default=1.5, gt=0, le=20, description="world units")
    strength: float = Field(default=0.5, gt=0, le=1, description="peak opacity of the glow")


class SetShaft(Strict):
    """a slanted beam of light from a window or lamp down to the floor: a soft additive strip with a pool where it
    lands (no light objects). at is where it starts (y = the window's height); it reaches the floor."""
    at: Point3 = Field(description="where the beam starts [x, y, z]; y is above the floor")
    color: HexColor = "#fff0c2"
    width: float = Field(default=0.8, gt=0, le=10, description="world units at the top; it widens toward the floor")
    angle: float = Field(default=25, ge=-60, le=60, description="degrees the beam leans toward +x on its way down")
    strength: float = Field(default=0.3, gt=0, le=1, description="peak opacity")

    @model_validator(mode="after")
    def _above_floor(self):
        if self.at[1] <= 0:
            raise ValueError("shaft: at[1] must be above the floor")
        return self


class Ambience(Strict):
    """a sound bed of a set: a library sound (library/sfx) looped quietly under the voice while the set is on screen"""
    sound: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", max_length=60, description="an sfx id")
    volume: float = Field(default=0.5, ge=0, le=1)


class SetRoad(Strict):
    """a road ribbon laid on the floor: a Catmull-Rom curve through `points` ([x, z]), `width` wide"""
    points: list[tuple[float, float]] = Field(min_length=2, max_length=16)
    width: float = Field(default=3.0, gt=0, le=30)
    color: HexColor = "#727684"
    closed: bool = False


class SetScenery(Strict):
    """a low-poly prop from a fixed kit (built from set pieces by the engine); `seed` varies trees and buildings"""
    kind: Literal["tree", "lamppost", "building", "barrier"]
    at: tuple[float, float] = Field(description="[x, z]; the same stage clearance as pieces")
    scale: float = Field(default=1.0, gt=0.1, le=10)
    rot_y_deg: float = Field(default=0.0, ge=-180, le=180)
    seed: int = 0


# Stage clearance, mirrored from engine/page/materials.js STAGE and builder.js place(): a prop piece may not stand in the
# cast's way. Checked when a set is SAVED (stage_clearance_problems, io_world.save_set) so a bad set is refused with a
# message instead of failing the renderer later. test_set_dressing keeps the numbers equal to the engine's.
STAGE_X, STAGE_BEHIND, STAGE_FRONT = 2.2, -1.0, 0.6
DECAL_H = 0.05  # a box this flat is a floor decal (a rug): exempt, as in engine/page/custom.js


def piece_extent(p: SetPiece) -> tuple[float, float, float]:
    """half the piece's bounding box along x, y and z (what the renderer's Box3 measures)"""
    if p.shape == "box":
        return p.size[0] / 2, p.size[1] / 2, p.size[2] / 2
    if p.shape == "cyl":
        r = max(p.size[0], p.size[1])
        return r, p.size[2] / 2, r
    if p.shape == "ball":
        return p.size[0], p.size[0], p.size[0]
    return p.size[0], p.size[0] * p.size[1], p.size[0]  # mound: radius, height factor


def stage_clearance_problems(pieces) -> list[str]:
    """one sentence per piece that breaks the engine's stage clearance (|x| < 2.2 needs z < -1, nothing in front of
    z 0.6; floor decals and pieces wholly below the floor are exempt)"""
    out = []
    for i, p in enumerate(pieces):
        hx, hy, hz = piece_extent(p)
        x, y, z = p.at
        if p.shape == "box" and p.size[1] <= DECAL_H:
            continue
        if y + hy <= 0.01:
            continue
        on_stage_x = x + hx > -STAGE_X and x - hx < STAGE_X
        if (on_stage_x and z + hz > STAGE_BEHIND) or z + hz > STAGE_FRONT:
            need = (STAGE_BEHIND if on_stage_x else STAGE_FRONT) - hz
            out.append(f"pieces[{i}] ({p.shape} at {list(p.at)}) breaks stage clearance: its back-to-front reach ends at "
                       f"z {z + hz:.2f}; |x| < {STAGE_X} needs z < {STAGE_BEHIND}, nothing in front of z {STAGE_FRONT} "
                       f"(move its centre to z {need - 0.01:.2f} or further back, or shrink it)")
    return out


class CustomSet(Strict):
    id: Slug = Field(description="the name used in @set")  # checked: _not_builtin
    name: str = Field(min_length=1, max_length=40)
    use_for: str | None = Field(default=None, max_length=200, description="when a story should use it (shown to the "
                                                                       "story AI; never changes the drawing)")
    kind: SetKind = Field(description="indoor: floor and back wall; outdoor: wide floor and sky, allows travel shots")
    floor: HexColor
    back: HexColor = Field(description="indoor: the back wall; outdoor: the sky")
    pieces: list[SetPiece] = Field(default=[], max_length=60, description="drawn in order")
    top_view: list[SetPiece] = Field(default=[], max_length=60, description="the set seen from above: drawn only while the "
                                     "camera is up high (@cam ascend), so a bird's-eye shot shows stands all round, a track, "
                                     "markings; exempt from the stage clearance (it may reach in front of the stage)")
    objects: list[WorldObjectInstance] = Field(default=[], max_length=60,
                                                description="placed World Objects, targetable by staged interactions")
    default_weather: Weather | None = Field(default=None, description="weather each @set of this set starts with "
                                                                      "(until an @weather); none: clear")
    water: bool | None = Field(default=None, description="outdoor: the floor is a sea or lake (waves, foam, "
                                                         "ripples, reflections); none: when the floor colour reads blue")
    tufts: bool | None = Field(default=None, description="outdoor: draw grass tufts over the floor; none: automatic (on "
                                                         "when the floor colour reads green, yellow or dry scrub). false "
                                                         "for a sandy beach or a dirt yard that should stay bare")
    lights: list[SetLight] = Field(default=[], max_length=12, description="floor light pools: where the set's torches, "
                                                                          "windows and fires throw light")
    shafts: list[SetShaft] = Field(default=[], max_length=8, description="slanted light beams from windows and lamps")
    cutaway: float | None = Field(default=None, gt=0, le=30, description="a cross-section set: the ground ends at the "
                                                                         "stage's front edge and shows its soil layers this "
                                                                         "many units deep (pieces wholly below y 0 may sit "
                                                                         "anywhere: tunnels, pipes, a room under the street)")
    trail: Trail | None = Field(default=None, description="stairs or a slope a character can `@do climb` (draw the "
                                                         "steps as pieces; walk in front of them, z in front of the "
                                                         "steps' face); none: nothing to climb here")
    ambience: list[Ambience] = Field(default=[], max_length=4, description="sound beds looped under the voice while "
                                                                          "this set is on screen (a forge: fire crackle "
                                                                          "+ distant clanging); crossfaded at a set change")
    roads: list[SetRoad] = Field(default=[], max_length=8, description="outdoor: road ribbons on the floor (curved)")
    scenery: list[SetScenery] = Field(default=[], max_length=60, description="outdoor: trees, lampposts, buildings and "
                                                                             "barriers from the engine's low-poly kit")

    @model_serializer(mode="wrap")
    def _omit_water(self, handler):
        return omit_defaults(handler(self), type(self), ("water", "tufts", "trail", "lights", "shafts", "cutaway", "ambience", "roads", "scenery", "top_view"))

    @model_validator(mode="after")
    def _water_outdoor(self):
        if self.water and self.kind != "outdoor":
            raise ValueError("water: only an outdoor set has a sea or lake floor")
        if (self.roads or self.scenery) and self.kind != "outdoor":
            raise ValueError("roads / scenery: only an outdoor set has them")
        return self

    @field_validator("id")
    @classmethod
    def _not_builtin(cls, v):
        if v in BUILTIN_SETS:
            raise ValueError(f"{v} is a built-in set")
        return v


class SetLibrary(Strict):
    schema_version: Literal[1] = 1
    sets: list[CustomSet] = []

    @field_validator("sets")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({p.id for p in v if sum(q.id == p.id for q in v) > 1}):
            raise ValueError(f"set ids must be unique: {', '.join(dupes)}")
        return v
