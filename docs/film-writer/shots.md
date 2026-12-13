# Film shots: the shots.json format

<!-- rules -->
A film is ONE JSON object: { "format": 1, "cast": [...ids used...], "shots": [...] }. It is drawn in 3D (vertical 9:16, Three.js) from KITS, never from code.

SHOT: { "id": "s01", "from": <time>, "stage": { "use": "<stage kit>", ...stage options, "drive": {...} }, "props": [...], "cast": [...], "camera": {...}, "post": {...}, "sfx": [...] }
- Shots are in time order, the first has "from": 0, and a shot lasts until the next one starts (do not write "until"). Cover the whole script.
- TIME: a number of seconds, or an anchor: "s3" = the cut before sentence 3, "s3+0.8" = 0.8 s after it, "s3.end" = after sentence 3. Start shots on sentence anchors; split a long sentence into several shots ("s9", "s9+0.65", "s9+1.2"). Aim for shots of 1.5-4 seconds, never under 0.5.
- Inside a shot every time is SECONDS SINCE THE SHOT STARTED.

VALUES (anything animated; a constant is a plain number, list or text):
  { "keys": [[0, 0], [0.5, 1]], "ease": "lin|io|out|in|smooth|step" }   (holds the first/last value outside the keys; "step" for text, booleans, words)
  { "osc": { "base": 0, "amp": 1, "hz": 0.5, "phase": 0 } }   { "lin": { "base": 0, "rate": 1 } }
  text only: { "steps": [[0, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] }  { "count": { "a": 0.4, "b": 1.9, "from": 0, "to": 1000, "ease": "out", "fmt": "int|group|mss|hms|ss", "suffix": " W" } }  or { "count": { "from": 300, "rate": -90, "fmt": "mss" } }

PROP: { "id": "ring", "kit": "<prop kit>", "args": { ...only that kit's args }, "at": [x, y, z], "rot": [x, y, z], "scale": 1, "visible": <value>, "parent": "otherPropId" or "otherPropId.attachPoint", "drive": { "<animate name>": <value> } }
- Use only kits, args and animate names listed in the catalog. Positions: x right, y up, z towards the camera; the ground is y = 0; a person is 1.8 tall.
- "ref": "planet" (instead of "kit") drives the planet a stage like "space" made.
- "tag" is a text label that always faces the camera: args { "w", "h", "size", "fill" }, drive { "text": <text value>, "color": "#fff" }.
- { "repeat": 9, "seed": 14, "each": [ ...props... ] } makes 9 copies; inside, { "rand": [lo, hi], "as": "x" }, { "pick": [a, b] } and { "var": "x" } vary them; "$i" in an id is the index.
CAST: { "id": "you", "who": "<cast id>", "at": [x, 0, z], "h": 1.8, "breathe": true, "pose": { "mouth": "smile|grin|open|o|sad|scream", "eyes": "dot|wide|half", "brow": -1..1, "armR": 0..2.7, "armL": -.3..2.7, "lean": 0..1, "sweat": true } } (pose values may be animated values; word values need "ease": "step").
  Art limits: one raised arm needs armR between 0.9 and 1.8; above 1.8 on either arm shows both arms up; keep a person's x within about 2.5 of the camera axis.
CAMERA: { "pos": [[x,y,z], [x,y,z]], "look": [[x,y,z], [x,y,z]], "fov": [50, 44], "ease": "io|out|in|lin", "drift": 0.02 }: it glides through the points over the shot. Never leave it still: push in, crane, orbit or track.
POST: { "bloom": 0.45, "sat": 1.05, "vig": 0.5 } (also tint [r,g,b], flash, fade, ca, blur; each may be animated; blur = motion blur, 0 off, 1 = real camera movement, 5-10 = whip-pan streak).
CUT (optional, on a shot = the way INTO it, never the first shot): { "type": "whip", "dir": "left|right|up|down", "dur": 0.3, "power": 1 } = a motion-blur streak out of the old shot and into the new one; { "type": "ghost", "dur": 0.5, "face": "<cast id>" } = the old shot's last frame, with a giant face of that cast member, fades out over the new shot. Use whip for fast energy, ghost for a thought or a time jump; no cut = a plain hard cut.
LOOK (optional, top level of the film): "look": "toy" = the vibrant toy-world grade (saturated, no vignette or grain, motion blur 1) for every shot; a shot's own post still wins. Pair with the toyMeadow stage.
MOVING ALONG A ROAD: a prop's "at" can be { "along": "<id of a ribbonRoad prop in the same shot>", "k": <Value 0..1>, "face": "+z|+x|none", "y": 0, "off": [dx, dz] }: it rides the road and turns to face along it (+z for roadRoller, +x for cars and trucks). Do not combine with rot.
SFX: [{ "id": "<sound id>", "at": "+0.5", "gain": 0.5 }]  ("+0.5" = 0.5 s after the shot starts). Pick sounds that match what happens on screen.

PLAN LIKE A DIRECTOR: a new stage or camera move for most shots, close-ups on the key prop, one idea per shot, a counter or label when a number matters, and the biggest visual on the last beat. Vary stages and framing; do not repeat one set-up.
<!-- /rules -->

## Camera
Positions and look-at points are lists; the camera glides through them (smoothly, through the points) over the whole shot. Recipes (distances for a person 1.8 tall at the origin):
- **Push in** on a face or prop: pos `[[0,1.8,9],[0,1.7,6.5]]`, look `[[0,1.6,0],[0,1.6,0]]`, fov `[46,42]`.
- **Crane up** to reveal a landscape: pos `[[.2,1.2,3.2],[.4,4,9],[.6,14,22]]`, look `[[0,1.3,0],[0,6,-10],[0,12,-30]]`.
- **Low hero shot**: pos y about 1.0-1.4, look high (y 4-8): the prop looms.
- **Wide establishing** (a planet, a city): z 30-46, fov 42-50, a little drift.
- **Orbit**: three or four points on a circle of radius r: `[r,2,0] -> [0,2,r] -> [-r,2,0]`, look at the middle.
A longer shot moves the camera more slowly; a 1 s shot with a big move is a whip.

## 9:16 composition
- The frame is narrow: half the visible width at distance d is `d * tan(fov/2) * 0.5625`. With fov 46 at d = 9 that is only about 2.2 units. A person and a prop spread over 5 units fall out of the frame: put them close or step back.
- The **captions** are burned in over the lower middle of the frame (roughly 42%-60% of the height). Keep labels, counters and faces out of that band, or accept that the words cover them.
- Faces and the hero prop belong in the upper-middle. Counters and tags above the subject (y 3-5 for a person on the ground).
- Backgrounds must not be empty: a stage already has sky and ground, but add one or two props or distant masts, houses, a planet so the depth reads.

## Cast and poses
A cast member is the series' approved 2D art placed in the 3D scene, always facing the camera. `pose` mouth values: smile, grin, open, o (surprised), sad, scream. eyes: dot (default), wide, half. brow: -1 determined/angry ... +1 worried/sad. armR 1.3 is "hand raised, giving"; armR/armL above 1.8 means both arms up (cheering); arms hang at 0. Do not pose one arm high (there is no such art): raise one arm to 0.9-1.8 or both.
Motion keys (cast art is a bank of still frames, so life comes from moving the frame): `hop` (0.3 = jumps a third of its height; clamp at 0), `tilt` (degrees, lean left/right), `squash` (1 = normal; 1.1 stretches tall, 0.9 squashes), `flip` (mirror the figure), `talk` (a value, 1 while the character speaks: flaps the mouth open and closed and adds a nodding bounce; key it on and off with `step`, for example `"talk": {"keys": [[0,0],[.3,1],[2.1,0]], "ease": "step"}`). Use `osc` for continuous life (`"tilt": {"osc": {"base":0,"amp":4,"hz":2}}`). A cast member whose `at` is animated (a Value on any axis, for example `[{"keys": [[0,-2],[1.5,0.5]], "ease": "io"}, 0, 0]`) walks by itself while it moves (feet follow the distance covered) and stands when it stops. Static people look like a slideshow: give every cast member a `tilt` or `hop` osc, a `talk` window on its lines, and change the face every 0.5-1 s.
LIVE RIG: when the part's cast is in the library (a data film on a real part), keycast also writes `rig.json` and every humanoid cast member is drawn per frame by the story engine's stickman (real arms, legs, knees, head tilt, about 60 expressions picked from `mouth` / `eyes` / `brow`, blinks, the cast's wardrobe and held props) instead of swapping approved still frames. `armR` / `armL` are arm angles (radians, 0 hangs, 1.3 about 75 degrees), `talk` flaps the mouth and gesticulates, `facing` ("left" / "right" / "camera") turns the figure, and a cast member whose `at` moves walks in profile. Films without `rig.json` keep the still frames.
Animated poses: `"mouth": { "keys": [[0, "smile"], [0.9, "scream"]], "ease": "step" }`. Use `breathe: true` for a live idle.

## Recipes
**A counter that climbs:** a `tag` with `"text": { "count": { "a": 0.4, "b": 1.9, "from": 0, "to": 1000, "fmt": "group", "suffix": " W" } }`.
**A label that changes word and colour:** `"text": { "steps": [[0, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] }`, `"visible": { "keys": [[0, 0], [0.5, 1]], "ease": "step" }` to make it appear at 0.5 s.
**Something switches on at a moment:** `"on": { "keys": [[0, 0], [0.9, 1]], "ease": "step" }` (rings, beams, notes), or ease it with `"smooth"` over a second.
**A timer:** `"text": { "count": { "from": 300, "rate": -90, "fmt": "mss" } }` counts 5:00 down at 90 per second.
**A moving prop on a path:** `"at": [{ "osc": {...} }, ...]` per axis; rotate it with `"rot": [0, { "lin": { "base": 0, "rate": 0.9 } }, 0]`.
**Something inside another** (a pizza on a microwave plate): `"parent": "mw.plate"` (the kit's attach point).
**Many copies:** `repeat` with `seed`.
**Flash on an impact:** `"post": { "flash": { "keys": [[0, 0], [0.5, 0.2], [0.6, 0]], "ease": "step" } }`.
**A world made by a stage and driven by you:** `"stage": { "use": "boilingSea", "drive": { "heat": { "keys": [[0, 0.35], [1, 1]] } } }`; a planet made by `space` is driven with a prop `{ "id": "earth", "ref": "planet", "drive": { "burn": 1, "glow": 0.3 } }`.

## A shot, in full
```json
{ "id": "s02", "from": "s2",
  "stage": { "use": "night", "top": "#0c0e28", "mid": "#26306a", "bot": "#5a4a7a" },
  "props": [
    { "id": "h1", "kit": "house", "at": [-2.7, 0, -3], "args": { "col": "#8a9ac0", "w": 2.4, "h": 2.0, "d": 2.4 } },
    { "id": "h2", "kit": "house", "at": [2.7, 0, -3], "args": { "col": "#c9704a", "w": 2.4, "h": 2.0, "d": 2.4 } },
    { "id": "ring", "kit": "waveRings", "args": { "col": "#6ad4ff", "maxR": 3.2, "n": 4 }, "drive": { "pos": [2.7, 1.4, -1.4], "on": 1 } },
    { "id": "w2", "kit": "wifi", "args": { "col": "#6ad4ff", "s": 1.3 }, "at": [-0.2, 3.4, 0],
      "drive": { "level": { "keys": [[0, 0], [0.8, 1], [1.1, 2], [1.4, 3]], "ease": "step" }, "glow": { "keys": [[0.5, 0], [1.1, 1]] } } },
    { "id": "name", "kit": "tag", "args": { "w": 3.6, "h": 0.6, "size": 80, "fill": "#ffe14a" }, "at": [0, 5, 0],
      "visible": { "keys": [[0, 0], [0.5, 1]], "ease": "step" },
      "drive": { "text": { "steps": [[0, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] } } } ],
  "cast": [ { "id": "you", "who": "you", "at": [-0.2, 0, 0], "breathe": true, "pose": { "mouth": "smile", "brow": -1, "eyes": "half", "armR": 1.3 } } ],
  "camera": { "pos": [[0, 2.6, 13], [-0.2, 2.4, 10]], "look": [[0, 2.6, 0], [-0.2, 2.6, 0]], "fov": [50, 46], "ease": "io", "drift": 0.02 },
  "post": { "bloom": 0.45, "sat": 1.05, "vig": 0.5 },
  "sfx": [ { "id": "click", "at": "+0.5", "gain": 0.6 }, { "id": "pop", "at": "+1.2", "gain": 0.5 } ] }
```

## When the checker complains
The checker lists mistakes as `shots[3] s04.props[1] ring: ...`. Fix exactly the named thing:
| message says | do this |
|---|---|
| `"x" is not a prop kit in the catalog` / `is not a stage` | spelled wrong, or no such kit: pick one from `film-kits` |
| `"x" is not an argument of K` | the arg list of that kit is in the message: use one of those names |
| `"x" is not a driver argument` | the animate names of that kit are listed: use those; time arguments are filled in for you |
| `cannot read the time "..."` / `sentence N does not exist` | anchors are `sN`, `sN+0.5`, `sN.end`, `wN`, `end`; N within the script |
| `shots must be in time order` / `leave a gap or overlap` | order the shots by start; delete `until` |
| `the last shot ends at ... but the voice runs to` | the last shot must reach `end`: remove its `until` |
| `text and boolean keys need "ease": "step"` | words, colours and true/false cannot glide: add `"ease": "step"` |
| `is not in the film's cast list` | `who` must be a series cast id |
| `is not in the sfx library` | use an id from the sound list in `film-sound` |
| `parent "x" is not an earlier prop` | put the parent prop above the child; attach points are listed in the catalog |
