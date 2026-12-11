"""story.json: the shot plan the engine renders."""

from typing import Literal

from pydantic import Field, model_serializer, model_validator

from .base import Slug, Strict
from .library import ItemLayer, Weather, omit_defaults
from .series import Expression, FRAME_SIZE, Headwear, Legwear, Prop, PropKind, Top


# --- story.json (shot plan) ---
# No "static" move on purpose: the camera always creeps.

Pos = tuple[float, float]  # [x, z] on the ground plane


CamAngle = Literal["wide", "medium", "close", "low", "high", "over_shoulder", "macro"]
CamMove = Literal["push_in", "pull_out", "truck_left", "truck_right", "crane_up", "crane_down", "orbit_left", "orbit_right", "ascend", "descend"]
CamEase = Literal["linear", "in-out", "back-out", "cubic-in-out", "quintic-out"]  # engine actions.js EASES
Mood = Literal["tense", "dark", "flashback", "bright", "dawn", "dusk", "night"]  # @mood: the engine shifts light, fog and colour tone (style.js mood)


class CamPoint(Strict):
    """one waypoint of a camera path: where the camera is, what it looks at, optionally its field of view"""
    pos: tuple[float, float, float]
    look: tuple[float, float, float]
    fov: float | None = Field(default=None, ge=20, le=90)
    t: float | None = Field(default=None, ge=0, le=1, description="when the camera reaches this point, 0..1 of the shot "
                                                                  "(all points or none; none: evenly spaced)")
    ease: CamEase | None = Field(default=None, description="how the camera eases from this point to the next "
                                                           "(needs t; none: the spline's own glide)")
    cut: bool = Field(default=False, description="whip-cut: the camera jumps to this point at its t, no glide from the "
                                                 "point before (needs t)")

    @model_serializer(mode="wrap")
    def _omit_defaults(self, handler):
        d = handler(self)
        for k, v in (("fov", None), ("t", None), ("ease", None), ("cut", False)):
            if d.get(k) == v:
                d.pop(k, None)
        return d


class Camera(Strict):
    angle: CamAngle
    move: CamMove | Literal["hold"] = Field(description="hold: no move (only from @cam; the planner always creeps)")
    speed: float = Field(ge=0.05, le=1.0)
    roll_deg: float = 0
    # @cam only (left out of story.json at their defaults, so plans without @cam stay as they were)
    dutch_deg: float = Field(default=0, ge=-25, le=25, description="@cam dutch: a tilted horizon (degrees, + rolls "
                                                                     "clockwise); glides in on a twist shot")
    shake: bool = Field(default=False, description="@cam shake: a camera shake at the shot's first frame")
    forced: bool = Field(default=False, description="set by @cam: the validator lets its angle repeat the previous "
                                                     "shot's and a twist keep @cam's move / dutch")
    pos: tuple[float, float, float] | None = Field(default=None, description="@cam at x y z: a free camera position "
                                                   "(replaces the angle's own; the move still applies)")
    target: tuple[float, float, float] | None = Field(default=None, description="@cam look x y z: the point a free "
                                                      "camera looks at")
    fov: float | None = Field(default=None, ge=20, le=90, description="@cam fov N: a free camera's field of view")
    amount: float = Field(default=1.0, ge=0.5, le=4, description="@cam big (2) / epic (3): how far the move goes "
                                                                 "(1 = the planner's usual creep)")
    on: str | None = Field(default=None, description="@cam on <cast | item tag | herd | crowd | world>: frame that instead of "
                                                      "the speaker (the object of attention)")
    alone: bool = Field(default=False, description="@cam on <item tag> alone: only that item is drawn (no set, cast, "
                                                   "other items or weather) on a plain background")
    mount: Literal["front", "behind"] | None = Field(default=None, description="@cam on <item> mount front | behind: the "
                                                                              "camera rides the item (front: ahead of it looking back at "
                                                                              "the driver; behind: down the road over it)")
    path: list[CamPoint] | None = Field(default=None, min_length=2, max_length=8, description="@cam path a -> b -> c: "
                                        "the camera glides through these waypoints (replaces the angle's framing and move)")
    fov_to: float | None = Field(default=None, ge=20, le=90, description="@cam zoom N: the field of view eases to N "
                                                                         "over the shot")
    vertigo: bool = Field(default=False, description="@cam vertigo: with push_in / pull_out the field of view counter-"
                                                      "moves so the subject keeps its size and the world stretches")

    @model_validator(mode="after")
    def _path_times(self):
        pts = self.path or []
        ts = [p.t for p in pts]
        if any(t is not None for t in ts):
            if any(t is None for t in ts):
                raise ValueError("path: give t to every point or to none")
            if ts[0] != 0 or ts[-1] != 1 or any(b <= a for a, b in zip(ts, ts[1:])):
                raise ValueError("path: t runs from 0 to 1, rising")
        elif any(p.ease or p.cut for p in pts):
            raise ValueError("path: ease and cut need t on every point")
        if len(pts) > 4 and not any(t is not None for t in ts):
            raise ValueError("path: more than 4 points need t on each")
        return self

    @model_serializer(mode="wrap")
    def _omit_cam_defaults(self, handler):
        d = handler(self)
        for k, v in (("dutch_deg", 0), ("shake", False), ("forced", False), ("pos", None), ("target", None), ("fov", None),
                     ("amount", 1.0), ("on", None), ("alone", False), ("mount", None), ("path", None), ("fov_to", None), ("vertigo", False)):
            if d.get(k) == v:
                d.pop(k, None)
        return d


class FaceChange(Strict):
    frame: int = Field(ge=0, description="the face changes from this video frame on (the word that names the mood)")
    expression: Expression


class Actor(Strict):
    cast_id: str
    # partner roles: give <-> receive, carry (2 carriers) <-> carried, support (1-2) <-> supported
    action: Slug = Field(description="a built-in action (ACTIONS: idle, walk, run, talk, point, react, wave, ride, "
                                     "stagger, lie, collapse, eat, give, receive, carry, carried, support, supported, "
                                     "cheer, angry, gasp) or a custom one from library/actions.json")
    start_pos: Pos
    end_pos: Pos | None = None
    facing: Literal["left", "right", "camera"]
    expression: Expression = Field(description="neutral: the cast member's default_expression")
    target: str | None = Field(default=None, description="give / receive: the other actor; carry / support: the "
                                                         "actor carried / supported")
    prop: PropKind | None = Field(default=None, description="eat / give: the prop eaten / handed over")
    start_y: float = Field(default=0.0, description="height of the card above the ground at the start of the shot "
                                                    "(climbing a set's trail: @do climb; 0 on the ground)")
    end_y: float | None = Field(default=None, description="height at the end of the shot; none: the same as start_y")
    steps: int | None = Field(default=None, ge=2, description="stairs: the height rises in this many steps over the "
                                                              "move (none: a smooth slope)")
    wear: Slug | None = Field(default=None, description="don: the wardrobe item (headwear or back) put on halfway through "
                                                        "the shot; every later shot of the part has it on from the start")
    look: Slug | None = Field(default=None, description="the cast member's named look (@look), none: its own")
    props: list[Prop] | None = Field(default=None, max_length=2, description="@hold: the props held from this shot on "
                                                                            "(the look's, with held hands replaced); "
                                                                            "none: the look's own")
    faces: list[FaceChange] = Field(default=[], description="face changes inside the shot, in frame order: expression "
                                                            "until the first, then each from its frame")
    mount: str | None = Field(default=None, description="@ride: the actor (a creature in this shot) this one rides; it "
                                                        "is drawn in the saddle and goes where its mount goes")
    item: str | None = Field(default=None, description="pickup / drop / open / close / push / sit / stand / enter / "
                                                       "exit: the @item tag acted on (left out when none)")
    approach: float | None = Field(default=None, gt=0, lt=1, description="an item action after a walk to the item: "
                                                                         "the share of the shot the walk (start_pos "
                                                                         "to end_pos) takes; the action plays after")

    behind: list[float] = Field(default=[], description="an approach walk passes behind the actors standing at these x "
                                                         "(a dip in z around each; engine actions.js passBehind)")
    back: bool = Field(default=False, description="@at <cast>: <x> <z> away: seen from behind, facing into the set "
                                                  "(drawn without a face; facing stays camera)")
    scale: float = Field(default=1.0, ge=0.2, le=4, description="@at ... scale N: the card's size (1 = as drawn)")
    rot_y_deg: float = Field(default=0.0, ge=-180, le=180, description="@at ... rot N: extra yaw of the card on top of "
                                                                         "its facing, degrees")

    @model_serializer(mode="wrap")
    def _omit_item(self, handler):
        return omit_defaults(handler(self), type(self), ("item", "approach", "behind", "back", "scale", "rot_y_deg"))


class Go(Strict):
    """@go <place> [via <route>]: the map slides past the walking cast along the route to another place of the world.
    p0..p1: how much of the whole line's walk this shot shows (0..1), so every shot of the line carries on where the last stopped"""
    to: str = Field(pattern=r"^[A-Za-z0-9_-]+$", description="the place (a set id of the world) the cast walks to")
    route: str | None = Field(default=None, pattern=r"^[a-z0-9_-]+$", description="the route id; none: the route between the two places, else a straight line")
    p0: float = Field(ge=0, le=1)
    p1: float = Field(ge=0, le=1)
    army: int | None = Field(default=None, ge=1, description="@go <place> map army N: N people marching along the red line (left out when there is none)")

    @model_serializer(mode="wrap")
    def _omit_army(self, handler):
        return omit_defaults(handler(self), type(self), ("army",))


class Travel(Strict):
    speed: float = Field(gt=0, description="world scroll speed, units/s; actors run in place against it")
    go: Go | None = Field(default=None, description="@go: the world slides along a route instead of scrolling (the speed is still the walk's)")

    @model_serializer(mode="wrap")
    def _omit_go(self, handler):
        return omit_defaults(handler(self), type(self), ("go",))


class Animal(Strict):
    id: str = Field(pattern=r"^[a-z0-9_-]+$")
    kind: Literal["dog"]
    action: Literal["run", "idle", "bark"]
    start_pos: Pos
    end_pos: Pos | None = None
    facing: Literal["left", "right"]  # side-view card: no camera facing
    variant: Literal["brown", "black", "tan", "white_patches"]


class ShotItem(Strict):
    """@item: a World Item (library/objects.json card) on stage for this shot, flying a path when start and end
    differ (@do <tag>: fly left | right)"""
    id: Slug = Field(description="the @item tag")
    object: Slug = Field(description="the World Item it draws")
    layer: ItemLayer
    start_pos: Pos
    end_pos: Pos | None = None
    y: float = Field(description="height of its base (a sky / back card: its middle) in world units")
    facing: Literal["left", "right"] = "right"
    state: Slug | None = Field(default=None, description="none: the item's first state")
    switch: "ItemSwitch | None" = Field(default=None, description="open / close: the state it turns to, and when")
    fall: "ItemFall | None" = Field(default=None, description="fall: a gravity drop with bounces from y0 to y1; y is then unused")
    riders: list[str] = Field(default=[], description="cast ids seated inside it (enter) for the whole shot, its "
                                                      "seats in order")
    driving: bool = Field(default=False, description="@do <tag>: drive left | right with riders inside: a travel shot, "
                                                     "the item keeps pace with the camera (the world scrolls past it)")

    @model_serializer(mode="wrap")
    def _omit_defaults(self, handler):
        return omit_defaults(handler(self), type(self), ("switch", "fall", "riders", "driving"))


class ItemFall(Strict):
    """@do <tag>: fall [from H] [to H] [slow] [soft]: the item drops from y0 to y1 under gravity g and bounces to rest; its
    height is a pure function of the frame (engine/page/layout.js fallY), so any frame renders alone"""
    frame: int = Field(ge=0, description="the first frame of the fall (the line's first)")
    y0: float
    y1: float
    g: float = Field(gt=0, description="world units / s^2")
    e: float = Field(default=0.4, ge=0, le=0.9, description="bounce: the share of its speed kept at each landing (0: lands and stays)")


class ItemSwitch(Strict):
    frame: int = Field(ge=0, description="the state flips here (a short tween either side)")
    to: Slug


ItemFall.model_rebuild()
ShotItem.model_rebuild()


class Extra(Strict):
    """non-cast figure: a seeded runner or a crowd member with optional team costume/prop, or a herd member (@herd:
    a creature of a library body, drawn as that creature)."""
    id: str = Field(pattern=r"^[a-z0-9_-]+$")
    kind: Literal["crowd", "runner", "herd"]
    action: Literal["cheer", "angry", "gasp", "salute", "neutral", "fight", "run", "idle", "walk", "eat"]  # crowd: a mood; runner: run; herd: idle, walk, run or eat
    group: str | None = Field(default=None, pattern=r"^[a-z0-9_-]+$")
    target_group: str | None = Field(default=None, pattern=r"^[a-z0-9_-]+$")
    start_pos: Pos
    end_pos: Pos | None = None
    facing: Literal["left", "right", "camera"]
    variant: int = Field(ge=0, description="seeds the extra's look (top, hat, colours, runner number)")
    top: Top | None = None
    headwear: Headwear | None = None
    legwear: Legwear | None = None
    props: list[Prop] = Field(default_factory=list, max_length=2)
    body: str | None = Field(default=None, description="herd: the creature body id it is drawn as (top.color paints it)")

    @model_serializer(mode="wrap")
    def _omit_body(self, handler):  # plans saved before herds keep their bytes
        return omit_defaults(handler(self), type(self), ("body",))


Transition = Literal["dissolve", "glitch", "flash", "redflash", "smear", "whip", "zoom", "fade"]
StageFx = Literal["hit", "fire", "smoke", "sparks", "explode", "debris", "dust"]


class Mob(Strict):
    """@mob: a massed crowd behind the stage, drawn instanced by the engine (positions are seeded from the story seed)"""
    action: Literal["cheer", "angry", "gasp", "salute", "neutral"]
    count: int = Field(ge=1, le=400)
    width: float = Field(default=9, ge=3, le=24, description="world units across; the rows run back from z -2.2")


class ShotTransition(Strict):
    """@transition: how the cut INTO this shot looks, centred on its first frame (frames/2 either side)"""
    kind: Transition
    frames: int = Field(ge=4, le=24)


class StageEffect(Strict):
    """@fx hit | fire | smoke | sparks | explode [on <cast | item tag>] [at x z] [for s]: a particle effect or an impact
    from the first word of the line after the directive, lasting `frames`"""
    kind: StageFx
    frame: int = Field(ge=0)
    frames: int = Field(ge=1, le=300)
    on: str | None = Field(default=None, description="a cast id or @item tag it sits on (follows it); none: `at`, or "
                                                      "for a hit the shot's subject")
    at: Pos | None = Field(default=None, description="[x, z] on the ground when it has no `on`")
    y: float = Field(default=0.0, ge=0, le=40, description="debris: height the burst starts at (with at / on)")
    count: int | None = Field(default=None, ge=1, le=200, description="debris: how many pieces (none: the engine's own)")

    @model_serializer(mode="wrap")
    def _omit(self, handler):
        d = handler(self)
        for k, v in (("on", None), ("at", None), ("y", 0.0), ("count", None)):
            if d.get(k) == v:
                d.pop(k, None)
        return d


class CamShake(Strict):
    """@fx camshake <intensity> [for s]: the camera shakes from `frame`, `intensity` 0..1 (trauma), over `frames`"""
    frame: int = Field(ge=0)
    frames: int = Field(ge=1, le=300)
    intensity: float = Field(gt=0, le=1)


PopupColor = Literal["red", "green", "yellow", "blue", "white"]


class Popup(Strict):
    """@fx popup [color] [top|middle|bottom] <text> [for s]: an on-screen UI window with `text` from `frame`, over `frames`"""
    frame: int = Field(ge=0)
    frames: int = Field(ge=1, le=300)
    text: str = Field(min_length=1, max_length=60)
    color: PopupColor = "red"
    pos: Literal["top", "middle", "bottom"] = "middle"


class Build(Strict):
    """@fx build <road | tree | lamppost | building | barrier> [for s]: while `set` is on screen, that kind of the set's roads /
    scenery is hidden until `frame`, then builds up one by one (a road draws itself along its length) over `frames`"""
    set: str
    kind: Literal["road", "tree", "lamppost", "building", "barrier"]
    frame: int = Field(ge=0)
    frames: int = Field(ge=1, le=300)


class PopIn(Strict):
    """@fx popin <cast> [for s]: the cast member's card bounces in (scale pop) from `frame`, over `frames`"""
    frame: int = Field(ge=0)
    frames: int = Field(ge=1, le=90)
    on: str


class Shot(Strict):
    id: str = Field(pattern=r"^s[0-9]{2,}$")
    start_frame: int = Field(ge=0)
    end_frame: int = Field(ge=0, description="exclusive")
    set: str = Field(description="set preset name, e.g. office, street, room")
    phrase_range: tuple[int, int] = Field(description="[first, last] phrase indices into phrases.json, inclusive")
    camera: Camera
    actors: list[Actor] = []
    animals: list[Animal] = []
    vehicles: list = Field(default=[], max_length=0, description="removed: a car is a World Item (items); always empty, kept so plans saved before keep their bytes")
    extras: list[Extra] = []
    twist: bool = False
    travel: Travel | None = Field(default=None, description="travel shot: the world scrolls past the actors")
    weather: Weather | None = Field(default=None, description="@weather (or the set's default_weather); none: clear")
    items: list[ShotItem] = Field(default=[], description="@item World Items on stage (left out of story.json when "
                                                          "there are none, so older plans keep their bytes)")
    mood: Mood | None = Field(default=None, description="@mood: scene lighting, fog and colour tone (left out of "
                                                        "story.json when there is none); none: neutral")
    mob: Mob | None = Field(default=None, description="@mob: a massed crowd behind the stage")
    transition: ShotTransition | None = Field(default=None, description="@transition: the look of the cut into this "
                                               "shot (left out when there is none: the set-change wipe, else a hard cut)")

    hero: str | None = Field(default=None, description="@hero <module>: drawn by the custom renderer module hero/<module>.js "
                                                       "of the part or series (engine/page/hero; left out when there is none)")
    flow: bool = Field(default=False, description="@flow on: the camera glides in from the previous shot's last pose "
                                                  "instead of cutting (engine; left out when off)")
    hop: Go | None = Field(default=None, description="@go <place> map: seen from the sky, a red line between the banners of this "
                                                     "place and that one (left out when there is none)")

    @model_serializer(mode="wrap")
    def _omit_items(self, handler):
        return omit_defaults(handler(self), type(self), ("items", "mood", "transition", "mob", "hop", "flow", "hero"))


class Cue(Strict):
    frame: int
    kind: Literal["music_stop", "music_start", "background_music", "low_hit", "whoosh", "pop", "bark"]
    track: str | None = None
    volume: float | None = Field(default=None, ge=0, le=1)


class Strike(Strict):
    """@fx lightning: one bolt + a brief flash, at the first word of the line after the directive"""
    frame: int = Field(ge=0)
    target: str | None = Field(default=None, description="cast id the bolt lands near; none: behind the stage")


class EndCard(Strict):
    start_frame: int = Field(ge=0, description="where the story ends (duration_frames): finish appends the silent end "
                                                "screen there for validate.END_SCREEN_S")
    text: str = Field(description='its headline, "Follow for more" (finish adds the handles from library/settings.json)')


class Speech(Strict):
    """one story.md cast line ("kai: line"): its words (phrases.json indices, inclusive) and who says them"""
    word_start: int = Field(ge=0)
    word_end: int = Field(ge=0)
    cast_id: Slug


class StoryModel(Strict):
    schema_version: Literal[1] = 1
    fps: Literal[30] = 30
    width: Literal[1080, 1920] = 1080
    height: Literal[1920, 1080] = 1920
    duration_frames: int = Field(ge=1)
    seed: int
    shots: list[Shot]
    cues: list[Cue] = []
    lightning: list[Strike] = Field(default=[], max_length=3, description="@fx lightning strikes, by frame")
    effects: list[StageEffect] = Field(default=[], description="@fx hit / fire / smoke / sparks / explode, by frame "
                                                               "(left out of story.json when there are none)")
    shakes: list[int] = Field(default=[], description="@fx shake: frames the camera (engine) and the captions (finish) "
                                                      "shake on; older story.json files have none")
    camshakes: list[CamShake] = Field(default=[], description="@fx camshake: camera shakes with their own intensity and "
                                                              "length (left out of story.json when there are none)")
    popins: list[PopIn] = Field(default=[], description="@fx popin: pop-in bounces of a cast member's card (left out "
                                                        "of story.json when there are none)")
    builds: list[Build] = Field(default=[], description="@fx build: a set's roads / scenery building up (left out of "
                                                        "story.json when there are none)")
    popups: list[Popup] = Field(default=[], description="@fx popup: on-screen UI windows with text (left out of "
                                                        "story.json when there are none)")
    end_card: EndCard | None = Field(default=None, description="every part's closing screen (older story.json files "
                                                               "may have none)")
    speech: list[Speech] | None = Field(default=None, description="the cast's spoken lines, in order (every other word "
                                        "is the narrator's), for speaker name tags; left out of a story without cast "
                                        "lines")

    @model_serializer(mode="wrap")
    def _no_null_speech(self, handler):
        d = handler(self)
        for k in ("effects", "camshakes", "popins", "popups", "builds"):
            if not d.get(k):
                d.pop(k, None)  # story.json as before
        if d.get("speech") is None:
            d.pop("speech", None)  # story.json as before
        return d

    @model_validator(mode="after")
    def _known_size(self):
        if (self.width, self.height) not in FRAME_SIZE.values():
            raise ValueError(f"{self.width}x{self.height} is not a known frame size ({FRAME_SIZE})")
        return self
