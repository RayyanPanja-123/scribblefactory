"""library/worlds.json: places on a map joined by routes, with landmarks."""

import math
from typing import Literal
from pydantic import Field, field_validator, model_serializer, model_validator
from .base import HexColor, Slug, Strict
from .sets import (Ambience)
from .shapes import (Point3, omit_defaults)


# --- worlds: places (sets) laid out on one map, so a camera that rises sees the land between them ---
WORLD_MAX_PLACES, WORLD_MAX_LANDMARKS, WORLD_RANGE, LANDMARK_CLEAR, PLACE_APART = 12, 40, 400, 9.0, 20.0


WORLD_MAX_ROUTES, ROUTE_MAX_VIA = 24, 6


class WorldPlace(Strict):
    """one place of a world: an existing set (built in or custom) standing at a spot of the map"""
    set: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", description="the set this place is (a built-in such as "
                                                                        "dirt_road, or a custom one): its stage is the set's stage")
    at: tuple[float, float] = Field(description="x, z of the set's stage centre on the map (the map's own axes: the "
                                                "same ones a set uses, +z toward the camera)")
    heading: float = Field(default=0, ge=-180, le=180, description="degrees the place is turned about its centre; the "
                                                                   "stage of the place being filmed always faces the camera")

    @field_validator("at")
    @classmethod
    def _range(cls, v):
        if any(abs(x) > WORLD_RANGE for x in v):
            raise ValueError(f"places stay within {WORLD_RANGE} units of the map's centre")
        return v


class Landmark(Strict):
    """a piece that belongs to the map, not to any place (a mountain, a wall, a lighthouse), in map coordinates"""
    shape: Literal["box", "cyl", "ball", "mound", "mountain"]
    at: Point3 = Field(description="the centre, map coordinates (a mountain: the centre of its base)")
    size: list[float] = Field(min_length=1, max_length=3, description="as a set piece: box w, h, d; cyl top radius, "
                                                                      "bottom radius, height; ball radius; mound radius, "
                                                                      "height factor; mountain base radius, height (three "
                                                                      "peaks: grass skirt, moss slopes, rock cap; color is "
                                                                      "the grass)")
    color: HexColor
    outline: bool = True

    @model_validator(mode="after")
    def _fits(self):
        need = {"box": 3, "cyl": 3, "ball": 1, "mound": 2, "mountain": 2}[self.shape]
        if len(self.size) != need:
            raise ValueError(f"{self.shape} takes {need} size value{'s' if need > 1 else ''}")
        if any(not 0 <= v <= 300 for v in self.size) or not any(self.size):
            raise ValueError("sizes must be 0..300 and not all 0")
        if any(abs(v) > WORLD_RANGE for v in self.at):
            raise ValueError(f"landmarks stay within {WORLD_RANGE} units of the map's centre")
        return self


class Route(Strict):
    """a way between two places of a world (a road, a river, a sea lane): a line from the start place's centre through the
    `via` points to the end place's centre, drawn on the ground (the part next to each stage is left off so the cast stand on
    their own floor), and the path a `@go` travel will follow"""
    id: Slug = Field(description="the name `@go ... via <route>` uses")
    start: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", description="the set (a place of this world) it leaves")
    end: str = Field(pattern=r"^[a-z0-9]+([_-][a-z0-9]+)*$", description="the set (a place of this world) it reaches")
    via: list[tuple[float, float]] = Field(default=[], max_length=ROUTE_MAX_VIA, description="map x, z of the bends in between")
    surface: Literal["road", "river", "sea"] = "road"
    width: float = Field(default=3.0, ge=1, le=30, description="world units across")

    @model_validator(mode="after")
    def _fits(self):
        if self.start == self.end:
            raise ValueError("a route joins two different places")
        if any(abs(v) > WORLD_RANGE for p in self.via for v in p):
            raise ValueError(f"route points stay within {WORLD_RANGE} units of the map's centre")
        return self


class World(Strict):
    id: Slug = Field(description="the world's name")
    name: str = Field(min_length=1, max_length=40)
    use_for: str | None = Field(default=None, max_length=200, description="when a story should use it (shown to the "
                                                                       "story AI; never changes the drawing)")
    places: list[WorldPlace] = Field(min_length=1, max_length=WORLD_MAX_PLACES,
                                     description="each set once; filming a place draws the others around it")
    landmarks: list[Landmark] = Field(default=[], max_length=WORLD_MAX_LANDMARKS)
    routes: list[Route] = Field(default=[], max_length=WORLD_MAX_ROUTES)
    high_ambience: list[Ambience] = Field(default=[], max_length=3, description="sounds that grow with the camera's height "
                                          "(wind): silent on the ground, full at the top of a bird's-eye climb")

    @model_serializer(mode="wrap")
    def _omit_empty(self, handler):
        return omit_defaults(handler(self), type(self), ("use_for", "landmarks", "routes", "high_ambience"))

    @model_validator(mode="after")
    def _consistent(self):
        sets = [p.set for p in self.places]
        if dupes := sorted({s for s in sets if sets.count(s) > 1}):
            raise ValueError(f"a set is one place only: {', '.join(dupes)} appears twice")
        for i, p in enumerate(self.places):  # a place's stage, props and hills fill about this much: closer ones would overlap
            if q := next((q for q in self.places[:i] if math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]) < PLACE_APART), None):
                raise ValueError(f"{p.set} and {q.set} are less than {PLACE_APART:g} units apart")
        ids = [r.id for r in self.routes]
        if dupes := sorted({i for i in ids if ids.count(i) > 1}):
            raise ValueError(f"route ids must be unique: {', '.join(dupes)}")
        for r in self.routes:
            if bad := [s for s in (r.start, r.end) if s not in sets]:
                raise ValueError(f"route {r.id}: {bad[0]} is not a place of this world (places: {', '.join(sets)})")
        for lm in self.landmarks:  # a landmark on a stage would block it (the stage clearance rules cannot see it)
            for p in self.places:
                if math.hypot(lm.at[0] - p.at[0], lm.at[2] - p.at[1]) < LANDMARK_CLEAR:
                    raise ValueError(f"a landmark at {tuple(lm.at)} stands on the stage of {p.set} (keep landmarks "
                                     f"{LANDMARK_CLEAR:g}+ units from every place's centre)")
        return self


class WorldLibrary(Strict):
    schema_version: Literal[1] = 1
    worlds: list[World] = []

    @field_validator("worlds")
    @classmethod
    def _unique(cls, v):
        if dupes := sorted({p.id for p in v if sum(q.id == p.id for q in v) > 1}):
            raise ValueError(f"world ids must be unique: {', '.join(dupes)}")
        return v
