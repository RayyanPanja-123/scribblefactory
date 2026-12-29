## Script format

- Line 1 `# Title`, then a blank line.
- One directive per line, alone.
- `@do`, `@face`, `@at`, `@to`, `@cam`, `@fx`, `@sfx`: next narration line only (one must follow). Others last until changed.
- Narration: plain text, numbers as words; no digits, symbols, abbreviations, parentheses, markdown.
- A cast member's own line: `<cast id>: words` (the id in lowercase, e.g. `kai: Everyone alive?`); quotes around the words are optional. Every other text line is the narrator's. The narrator and the cast never speak at once: one line, one voice. A spoken twist is `!! kai: Then we walk.` Only start a line with `word:` for a speaker: a narrator line never begins with a lowercase word and a colon. The speaker must be on stage (`@cast`) to be seen talking; the others turn to them, and a quick back-and-forth plays in one held wide shot. In a story with cast lines nobody mouths the narrator's lines (use `@do` for what people do meanwhile).

## Story quality (required)

Write like a human storyteller, not a viral-content template. The story must feel specific to its characters and situation, not assembled from familiar short-form hooks.

- Give each important character a believable motive, personal stake, and distinct personality. Their choices should make sense to them, even when flawed.
- Make dialogue sound natural and character-specific. Avoid lines that exist only to explain the plot to the audience.
- Show emotion through actions, reactions, hesitation, choices, and small details instead of repeatedly naming the emotion.
- Build tension from cause and effect. Let events create questions naturally; do not manufacture suspense with empty announcements.
- Use concrete, memorable details that belong to this story. Avoid generic dramatic wording that could fit any story.
- Let reveals emerge from earlier details. Foreshadow subtly, then let the audience connect the pieces. Do not explain a twist after revealing it.
- Vary sentence length and rhythm. Use short sentences when the moment earns them, not as the default style.
- Avoid clickbait phrasing and narrator prompts such as "Here's where it gets weird", "Watch what happens", "You won't believe", or "But then things changed".
- Avoid excessive fragments, fake countdowns, arbitrary numbers, repeated rhetorical questions, and overdramatic claims.
- Do not force a twist, villain, death, or surprise ending when the story does not need one. Make the ending feel earned.
- Keep the narration clear and speakable. Every line should add meaningful action, character, emotion, atmosphere, or information.
- For a Short, the opening hook rules (tts-shorts.md) win over everything above: line 1 is one flat, complete, shocking sentence of 10 words or fewer, with motion or a sound on screen in the first second. Subtlety applies only after the first 3 seconds.
- Preserve the required script format and staging rules below. Story quality never permits breaking directives, cast IDs, line limits, or output structure.
  The hook should come from an unusual but meaningful situation or character choice, not clickbait wording. Make the audience care about the people before asking them to care about the reveal.

## Light staging: `@beat` (the easy way; use it when the user wants a plain story staged for them)

Write the narration (and `cast-id: words` lines in cast voice acting) with no other directives, and put at most one
`@beat <tags>` line before the sentences that need one. The app casts whoever the text names, picks the set from the
words ("office", "street", a set id), and turns each beat into the directives itself. Tags (space separated, any order):
- a weather: `rain`, `snow`, `fog`, `wind`, `storm`
- a mood: `tense`, `dark`, `flashback`, `bright` (lasts two lines)
- a reaction action id from the library (`shock-jump`, `double-take`, `facepalm`, `sigh-slump`, `smug-nod`...)
- the cast id it happens to (default: the cast member the line names)
Example: `@beat tense karen shock-jump` before `Karen saw the vault door open.` About one beat every 3 lines; name every
character by their cast name so they are put on stage. A script that uses `@weather`, `@mood` or `@do` itself is not
given those automatically. Skip everything below unless the user asks for the full directive script.

## Directives

- Directives are silent and must occupy their own line. They are never sent to TTS.
- Persistent directives (`@set`, `@weather`, `@mood`, `@cast`...) remain active until changed. `@do`, `@face`, `@at`, `@to`, `@cam`, `@fx`, `@fx lightning`, and `@sfx` apply to the next narration line only.

### Persistent scene state

- `@set <id>`: place the following lines in a set. Required before the first line. A set change resets the crowd teams,
    crowd wardrobe/weapons, runners, and actors' positions, then applies the set's weather default. Items are reset too. Use `@set` for a new location,
    time jump, or establishing shot.
- `@weather clear | rain | snow | fog | wind | storm [light | medium | heavy]`: persistent weather until another
    `@weather` or `@set`. Intensity defaults to medium. Use storm for war, gods, or villains; rain for loss; fog for mystery;
    snow or wind for a journey. A new set starts with its configured default weather, or clear.
- `@mood tense | dark | flashback | bright | dawn | dusk | night | off`: persistent scene tone until another `@mood` or `@set` (a new set
    starts neutral). It shifts the lighting, fog haze and colour of the whole frame and eases in over a third of a second.
    `tense` (a threat closing in: harder contrast, drained colour, a red edge), `dark` (night, a cellar, grief: dim and
    cool), `flashback` (memory: washed-out sepia haze), `bright` (relief, triumph, a sunny morning: warm and lifted).
    Use it on turns of the story, two or three per part; `off` returns to neutral. It stacks with `@weather`.
- `@cast a, b`: the characters on stage. The character named in the narration, or named by `@do`, is staged in front.
    Maximum 12 cast members; maximum 6 fit in the front row. Remove someone by writing a new `@cast` without them.
    A sudden entrance is a new `@cast` immediately above the entrance line.
    @cast lists only who is physically in the place; a `@set` does not clear it, so re-`@cast` at every set change. Never list the whole series cast at the top: a god who first appears in the palace must not stand in the pizza shop. (The Check warns about anyone on stage who never speaks, acts or is named before the scene changes.)
    Three or more on stage stand in depth lanes by @cast order (front, mid, back, mid, front...), so a group never lines up flat;
    two stay level. The first listed stands front.
- `@look <cast>: <look>`: switches a cast member to a named look. Looks come only from that member's cast entry
    (its `looks`, listed with the cast); `default` always exists and puts their own outfit back. The look stays on for
    the rest of the part, across `@set` changes, until another `@look`; each part starts in `default`. A look can
    also hold props (a look with `"props"`). A creature (cat, horse...) wears only custom headwear, face, accessory
    and back items (a crown, a saddle); no top, legwear, footwear, hair or built-in hat: use `@face` or `@do` for it. A creature's look can set its flame (`"flame": "low"` or `"high"`: fire on
    the mane, tail and hooves, eyes glowing; `"off"` puts it out), e.g. `@look charro-horse: blazing`.
    `  @look ethan: crown
  Ethan crowned himself.           <- wears the crown from here on
  @look ethan: default
  He took it off.                  <- back to his own outfit
 `
- `@hold <cast>: <prop> [left | right]`: puts a prop in a hand (right by default; one-handed props only) from the next line for the rest of
    the part, on top of the current look (it replaces only that hand, and stays through later `@look` changes).
    `@hold <cast>: none [left | right]` empties a hand; `none` without a hand empties both. Use it for any object a
    character keeps holding; `@do give` / `eat` only use a prop for one line. Creatures without hands cannot hold.
    `  @hold ethan: grocery-receipt
  Ethan stared at the deed.        <- holds the receipt from here on
  @hold ethan: flip-phone left
  His phone rang.                  <- receipt in the right hand, phone in the left
  @hold ethan: none
  He dropped everything.
 `
- `@chase <creature>: <cast>[, <cast>...]`: a creature (a cast member with a creature body: dog, cat...) chases those cast
    members from the next line until `@chase <creature>: none` or the end of the part, across `@set` changes. In a travel
    shot (outdoors, the subject runs or walks) it runs a little behind the rearmost target and gains on them; on a plain
    stage it runs toward the nearest target and stops short of it (if there is no room to run it stands facing them). All
    of them must be in `@cast` for it to show. A `@do <creature>: ...` on a line overrides the chase for that line.
    `  @chase rex: fred, amy
  Fred and Amy ran down the road.   <- Rex runs after them
  @chase rex: none`
- `@ride <rider>: <creature>`: a person rides a creature (horse...) from the next line until `@ride <rider>: none` or
    the end of the part, across `@set` changes. Rider and mount are one wider actor: move the mount
    (`@do charro-horse: walk`) and the rider goes along. In the saddle the rider can only idle, talk, point, wave,
    react, gasp, angry, cheer, give or receive; any other `@do` falls back to idle (check-story warns). One rider per creature, get off
    before riding another. The mount is a cast member with a creature
    body (the cast list marks it "rideable"); one named after a person (`charro-horse`) is that person's mount.
    Whenever a rider and their mount share `@cast`, put the rider in the saddle by default, even when the narration
    never says "rode": a horseman stays on his horse. Get off (`@ride charro: none`) only for a beat the saddle cannot
    do (eat, walk, fight...) or when the narration puts them on foot. Narration that has someone riding with no
    mount in the cast: write `MISSING: cast <id>: <creature> for <rider> to ride`.
    `  @ride charro: charro-horse
  @do charro-horse: walk
  Charro rode into town.           <- the horse walks, Charro sits in the saddle
  @ride charro: none
  He got down by the well.         <- standing beside the horse
 `
- Vehicles (cars, bikes, ships...) are World Items with seats (see `@item`): `@item ride: car stage`, then
    `@do fred: enter ride` seats a cast member (one `enter` per cast member; clauses may share an `@do`, e.g.
    `@do fred: enter ride, amy: enter ride`), and `@do ride: drive left | right` drives the whole cast away (outdoors a
    travel shot). `@do fred: exit ride` gets out. A broken-down vehicle is `@item ride: state broken` (an item in that
    state with riders sputters). There is no `@car`.
- `@item <tag>: <item> [sky | back | mid | stage | front] [far-left | left | center | right | far-right] [state]`: puts a drawn
    World Item (listed as "drawn" under WORLD ITEMS) on stage until `@item <tag>: remove` or the next `@set`. The tag is
    your name for it in later lines (not a cast id). The layer defaults to the item's own; the spot defaults to center;
    the state to its first. `@item <tag>: state <state>` switches state from the next line on. `@do <tag>: fall [from H] [to H] [slow] [soft]` drops it under gravity from its height (or `from H`) to `to H` (default the floor) from the line's first word and bounces it to rest (`soft`: no bounce, `slow`: slow motion; a standing person is about 1.45 tall); it stays at `to H` until the next fall. `@do <tag>: fly left |
  right [slow | fast]` (or `drive`) carries it across the next line, off screen that way, at most 4 units/s (slow 2,
    fast 8): on a short line it crosses the middle of the view instead of rushing the whole way; flying the same way again brings it back
    in from the other side. `drive` with the whole cast inside the item (`@do <cast>: enter <tag>` on an earlier line), outdoors, is a travel shot instead: the item stays and the world scrolls past it; anyone left outside is an error. `remove` and `state` are reserved words, never state names.
    `  @item ship: saucer back
  @item ship: state flying
  @do ship: fly left
  Something silver shot across the sky.   <- the ship crosses the whole line
  @item ship: remove
 `
- `walk` / `run` go toward the middle of the stage by default; `@do danny: run right` (or `left`) picks the way, e.g. to run away from someone.
- Using an item: `@do <cast>: <pickup | drop | open | close | push | sit | enter | exit> <tag>` (one cast member per
    clause, the item a drawn one on stage with that capability; stage items stand within reach beside the cast). A
    character out of reach walks over first, in the first part of the line (check-story warns when the line is too
    short for the walk: place the item closer or add a line).
    `pickup` puts it in a free hand (its prop) for the rest of the set until `drop` puts it back down at their feet;
    one held item per character. `open` / `close` switch it mid-line. `sit` keeps them seated until their next `@do`
    (`@do <cast>: stand` gets up). `enter` seats
    the character inside until `exit`: inside, they ride along when the item moves (`@do pod: fly right`) and no other
    `@do` is allowed for them.
    `  @item pod: escape-pod
  @do mia: open pod
  The hatch hissed open.
  @do mia: enter pod
  She climbed in.
  @do pod: fly right
  And she was gone.
 `
- `@dogs N`: persistent pack of 0–6 dogs. Dogs chase during travel shots and idle or bark at the edges otherwise.
    Use `@dogs 0` to clear them.
- `@herd <creature> <N> [action]` / `@herd <creature> off` / `@herd off`: persistent background animals of a library creature
    (`emu`, `horse`... never a human: use `@crowd`), N 1–12, drawn as that creature in the colours of the cast members
    of the same body. Action: `wander` (default: drifts slowly), `idle`, `graze` (heads down, eating), `run` (crosses
    the background, or runs the travel way ahead of the cast in a travel shot), `chase` (runs at the cast; in a travel
    shot behind them, gaining). Standing actions are left out of travel shots. A `@set` clears every herd. One herd per
    creature: a new `@herd emu ...` replaces the old one. Use it for a mob; cast members only for the animals the story
    names. `@herd emu 8 graze`, later `@herd emu 8 run` when they scatter.
- `@runners N`: persistent background runners, 0–6. They run with the scroll in travel shots and cross behind the cast
    in ordinary shots. Use `@runners 0` to clear them.
- `@crowd <mood> [N]`: one anonymous background crowd, with mood `cheer`, `angry`, `gasp`, `salute`, or `neutral`; N is 1–12,
    default 8. `@crowd off` clears it. Crowds stand behind the stage and are omitted from travel shots. Change the mood
    as the scene turns: cheer → neutral → gasp, or angry for a hostile mob.
- `@crowd <group> <mood> [N]`: a named team, such as `red` or `blue`. Named teams occupy opposing sides and face
    inward. Use `@crowd <group> off` to clear one team. `@crowd <group> fight <target>` gives the team a fighting pose
    aimed at another named team; use the command for both teams when they are fighting each other.
- `@crowd-look <group>: <top>, <headwear>, <legwear>` (each may take a colour: `suit #8a2f25`): assigns wardrobe to every member of a named crowd team.
    Items may be built-ins or IDs from the wardrobe library. For example: `@crowd-look red: suit, flat_cap, trousers`.
    Set this before or after creating the team; it persists until the set changes or another look is assigned.
- `@crowd-weapon <group>: <prop>`: assigns a held prop to every member of a named crowd team. The prop must be a
    built-in prop or an ID from the props library, such as `@crowd-weapon red: rifle`. Use this for weapons, banners,
    tools, torches, or any repeated group object.
  Two-team battle example:

```md
@set battlefield
@cast general_a, general_b
@weather storm heavy
@crowd-look red: suit, flat_cap, trousers
@crowd-look blue: suit, flat_cap, trousers
@crowd-weapon red: rifle
@crowd-weapon blue: rifle
@crowd red angry 8
@crowd blue angry 8
@do general_a: point
General A ordered the red army forward.
@do general_b: point
General B ordered the blue army forward.
@crowd red fight blue
@crowd blue fight red
The armies charged—and accidentally fought each other.
```

The main cast remains in the foreground while the named teams occupy opposite background halves. Use the cast for
commanders, witnesses, or a narrator; use crowd teams for armies, mobs, fans, rival factions, processions, or repeated
background characters. Add custom `military` wardrobe and `rifle` prop entries to the library when the built-ins do not
fit the story's period or design.

### Next-line staging

- `@do <cast>: <action> [prop] [target]`: controls the next narration line and must name cast members currently in
    `@cast`. Actions include `idle`, `talk`, `point`, `react`, `wave`, `cheer`, `angry`, `gasp`, `salute`, `walk`, `run`, `stagger`,
    `lie`, `collapse`, `eat [prop]`, `give <prop> <target>`, `carry <target>`, `support <target>`, and
    custom actions (a prop-exclusive one, e.g. a lightsaber swing or a gun shot, only plays while that cast member holds the prop: cast `props` or an earlier `@hold`; otherwise the check refuses it). Several clauses may be comma-separated. A later `@do` before the narration line replaces the earlier one.
- `@face <cast>: <expression>`: sets a face for the next line: `neutral`, `happy`, `grin`, `cheer`, `laughing`, `giggle`, `excited`, `proud`, `smug`, `smirk`, `cool`, `cheeky`, `cheeky_grin`, `wink`, `love`, `smitten`, `starstruck`, `content`, `relieved`, `sad`, `crying`, `sobbing`, `heartbroken`, `pleading`, `pout`, `worried`, `nervous`, `scared`, `terrified`, `guilty`, `embarrassed`, `shy`, `surprised`, `startled`, `shocked`, `angry`, `furious`, `gritted`, `grumpy`, `annoyed`, `unimpressed`, `jealous`, `disgusted`, `sick`, `evil`, `sly`, `crazy`, `suspicious`, `confused`, `thinking`, `determined`, `deadpan`, `bored`, `sleepy`, `exhausted`, `defeated`, `facepalm_ready`, `dizzy`, `drunk`, `knocked_out`, `dead`, or `blank`. Pick the exact feeling (`nervous`, `smirk`, `cool`, `terrified`, `pleading`...), not just `happy`/`sad`/`angry`.
    `dead` draws X eyes. Use it for a reaction that narration words do not make
    clear; narration mood words can also change faces during the line. With no `@face` and no mood word, the line's
    punctuation picks the speaker's face: a `!!` twist line is `shocked`, a line ending in `!` is `surprised`, a line
    ending in `?` is `confused` (a `!` or `?` mid-line does nothing). Use `@face <cast>: neutral` to keep a plain face.
- `@at <cast>: <x> <z> [left|right|camera|away] [y <0..20>] [scale <0.2..4>] [rot <deg>]`: pins where cast stand on the next line (x -2..2, z -0.9..3; `away` = seen from behind; `y` lifts the card off the ground, `scale` resizes it, `rot` turns it on top of its facing). `@cam ... at <x y z> look <x y z> [fov N]` is a free camera.
- `@to <cast>: <x> <z>`: walk or run to that spot, steadily over the whole next line (pace 0.6-4.0 units/s).
- `@mob <cheer|angry|gasp|salute|neutral> <N 1-400> [width 3-24] | off`: a massed crowd behind the stage, drawn instanced (rows from z -2.2 back, seeded places, twelve looks, each person on its own pose timing). Stays until `@mob off` or a `@set`. Not in travel shots. For crowds beyond `@crowd`'s 12.
- `@transition <dissolve|glitch|flash|redflash|smear|whip|zoom|fade> [frames 4-24]`: how the next line's first shot is cut into from the shot before it (dissolve: cross-fade, glitch: torn bands with colour bars, flash: through white, redflash: through an anime-red glare, smear: blurred cross-fade for a time jump, fade: dip through black, whip: both shots slide left, zoom: a dive through the old shot into the new one: the old swells and fades while the new settles in from a close framing; for the map-to-world move end the shot with `@cam macro push_in on <map item>` (a tabletop map item), then `@transition zoom` and open the next line on `@cam wide descend on world`). Default frames per kind: dissolve 10, glitch 10, flash 8, smear 14, whip 8. Not on the first shot. A set change already wipes without it.
- `@hero <module>`: the next line (all of its shots) is drawn by the part's own renderer module instead of a set and cast cards: `<part>/hero/<module>.js`, else `<series>/hero/<module>.js` (a custom 3D scene with its own camera, lights and bloom; see docs/hero-shots.md). The Story Validator checks the file exists. `@transition`, captions and popups still work around it. Not for the AI story writers to invent: only use a module the author names.
- `@flow <on|off>`: no camera cuts. While on, the camera glides over the first 12 frames of every new shot from where the previous shot's camera ended, instead of jumping (same set only; a `@transition` or a `@set` change still cuts as usual). Lasts until `@flow off`. Fast camera moves (`@cam ... fast`, `@cam path`, a `!!` twist, a map `@go`; not a `@flow` glide, and not a travel shot's scrolling world) get speed blur: the frame is smeared along a pan or truck and outward from the centre on a push, pull or zoom, automatically (style.js `camera.blur`). Put `@flow on` once near the top of a part; combine with `@cam path` / `orbit` beats for long continuous moves.
- `@fx <hit|fire|smoke|sparks|explode> [on <cast|@item tag>] [at x z] [for seconds]`: particles on the next line, from its first word. `fire`, `smoke`, `sparks`, `explode` need `on` (a cast member or an `@item` tag in that shot) or `at` (a spot on the floor, x z); `hit` is an impact on a cast member (`on`, else the speaker): spark burst and a spinning ring of stars, motion pauses 4 frames, the camera punches in and shakes. `for` is how long it emits (defaults: hit 0.4 s, fire/smoke 3 s, sparks 0.8 s, explode 1.5 s); the particles then fade out by themselves.
- `@cam [angle] [move] [fast] [shake] [dutch <deg>]`: picks the camera for the next line's first shot; the planner
    chooses everything you leave out (and every other shot). angle: `wide`, `medium`, `close`, `low`, `high`,
    `over_shoulder` (needs two on stage); move: `push_in`, `pull_out`, `truck_left`, `truck_right`, `crane_up`,
    `crane_down`, `ascend` (bird's-eye: the camera backs off and climbs until it looks down on the scene; `@cam wide ascend epic` for a whole army from the sky; `@cam wide ascend on world` climbs until every place of the set's world fits, at a fixed pose, so `descend on world` always matches it), `descend` (the same pose backwards: starts up in the sky and settles down into the normal view; give it the same `big` / `epic` as the `ascend` before it so the cut is seamless), `orbit_left` / `orbit_right` (the camera arcs up to 15° around the subject and stays centred on them; the side is where the camera drifts on screen), or `hold` (still); angle `macro` is a tight insert; `big` / `epic` make a move 2x / 3x as far (orbit up to 30° / 45°); `on <cast|item|herd|crowd>` frames that instead of the speaker; `zoom <fov>` eases the lens; `vertigo` (with `push_in` / `pull_out`) holds the subject's size while the world stretches; `path <x y z look x y z> -> <x y z look x y z>` glides through 2-4 waypoints (up to 8 when every point carries `t <0..1>` of the shot, rising from `t 0` to `t 1`; a point may add `ease <linear|in-out|back-out|cubic-in-out|quintic-out>` for the glide leaving it, or `cut` to jump to it at its `t` instead of gliding: `... -> 3 2 6 look 0 1 0 t 0.5 cut -> ...`); `fast` speeds a move up (a fast push punches in); `shake` jolts the camera on the
    line's first word; `dutch <deg>` tilts the horizon (-25..25). On a `!!` line the twist keeps its push and roll
    unless you give a move or `dutch`. `fast` works best with `push_in` / `pull_out`: trucks and cranes on close shots
    barely speed up (the camera slows them so the cast stays in frame). Key beats only (two or three a part), never every line:
    `@cam low crane_up` (someone rises to power), `@cam close push_in fast shake` (the reveal hits),
    `@cam dutch 15` (something is off).
- `@fx dust [on <cast|@item tag>] [at x z] [for seconds]`: a low tan cloud that rolls out along the ground, swells and thins (needs `on` or `at`). Pair it with `@fx debris` and `@fx camshake` on a crash, a collapse or a heavy landing. `@fx dust | debris | explode on <cast>` also leaves that cast dusty (tan haze up the legs, smudges) from that line to the end of the part; a second one on the same cast makes them filthier.
- `@fx build <road|tree|lamppost|building|barrier> [for seconds]`: the build-up. From the next line's first word, that kind of the current custom outdoor set's `roads` / `scenery` is hidden, then comes in one by one over the length (default 3 s, up to 10): a road draws itself along its length, a prop pops up from its own spot, in the order the set lists them. Use one per kind, in order, a line apart: road, barrier, lamppost, tree. Needs a custom set that lists that kind; a built-in set or a kind it lacks is left alone, and travel shots are not affected.
- `@fx debris [on <cast|@item tag>] [at x z] [y <height>] [count <1-200>] [for seconds]`: chunks thrown out that fall and settle on the floor (like `explode`, it needs `on` or `at`). `@fx camshake [0.05-1] [for seconds]`: a camera shake of that strength and length. `@fx popin <cast> [for seconds]`: that cast member (on stage on the next line) is hidden until its first word, then bounces in. `@fx popup [red|green|yellow|blue|white] [top|middle|bottom] <text> [for seconds]`: an on-screen UI window with that text (1-60 characters, e.g. `@fx popup red LOAN APPROVED`) bounces in from the line's first word; several at once stack.
- `@fx drop | shake | pop`: animates the next line's caption. Use `shake` for impact, `pop` for a reveal, and `drop` for
    a dramatic entrance or punchline. Use sparingly.
- `@fx lightning [cast | prop]`: creates one lightning bolt and flash beside a cast member or the holder of a prop on
    the next line. Maximum 3 per part. It is useful for divine entrances, weapon reveals, and major reversals.
- `@sfx <id> [volume 0-1]`: plays a library sound on the next line. Maximum 12 per part (2 to 4 is typical) and never on back-to-back lines.
    Use a riser before a reveal, an impact on a strike, or a location sound to establish a scene.
- `@background-music <track> [volume 0-1]`: starts a named music file from the Stickman History Shorts pack and keeps
    it under the narration until another `@background-music` changes it. The default volume is `0.5` (about 6 dB under the voice); use
    `@background-music off` to stop it. Without any `@background-music` the part plays the default synth loop (it stops on the `!!` line). Prefer the four moods, switching as the story turns: `calm` (the world at ease), `mysterious` (something unexpected happened, or is building up), `funny` (a funny moment) and `scary` (exploring the unknown). Named tracks also work: `monkeys-spinning-monkeys`, `comedy-quirky-sneaky`, `sneaky-snitch`,
    `fluffing-a-duck`, `scheming-weasel-faster`, `funny-comedy-quirky`, `darkling` and `hus-hus-hus-numbers`.
- `@pause <seconds>` (0-3): silence before the next line, for comic timing (a beat before the punchline). `@pace
- `@voice-speed <0.6-1.25>`: the whole part's voice at that speed (0.85 = 15% slower; once per part, the last one wins). A TTS voice is made at that speed (times each line's `@pace`); a recorded `voice.mp3` is stretched in the timing stage with the pitch kept, and the shots, captions and sound cues follow the slower audio. Use it when the voice races; the Story Validator's runtime estimate already counts it.
  slow | fast | <0.5-2>` (0.8: a fifth slower): the next line spoken slower or faster. Both work for a TTS voice and for a
    recorded one (the timing stage cuts it into its lines, stretches or pads each, pitch kept); the narrator and the cast still never overlap.
- `!! <line>`: the twist line. The line is read aloud and gets a push-in, roll, and low hit. Use it for the
    final reversal, not for ordinary emphasis.
  `@do` actions:
- `idle talk point react wave cheer angry gasp walk run stagger lie collapse`; the library's reaction micro-actions
    (`double-take`, `nervous-fidget`, `lean-in`, `sigh-slump`, `shock-jump`, `smug-nod`, `facepalm`, `point-quick`)
- `eat [prop]`, `give <prop> <target>`, `climb [up|down]` (the character walks up the set's stairs or slope, the camera rising with them; only in a set that has a `trail` in the library; they stay at the top until the next `@set`; one `climb` per line, the line should be 2 to 3 s of speech for a natural pace), `don <item>` (hands rise to the head, the headwear or back wardrobe item appears halfway through the line and stays on; face turns smug: `@do ethan: don crown`), `carry <target>` (exactly 2 carriers), `support <target>` (1 or 2)
- Custom actions, optionally aimed: `@do marcus: attack-with-spears neptune` (faces them and lunges toward them, never
    past; too close: strikes where they stand)
- Several characters on one line: one `@do` line, comma separated: `@do fred: lie, amy: wave`, or several `@do`
    lines before the same narration line (`@do ship: fly left`, then `@do bob: walk`): they all apply, as long as each
    names different characters or items. The same one in two `@do` lines is an error ("two @do for bob on one line").

### Less-obvious directive behavior

- Indentation is allowed: `  @do fred: wave` is still a directive. Any line whose first non-space character is `@` is
    silent and is removed from the TTS script.
- Directive lines do not consume a narration line. You can stack `@do`, `@face`, `@fx`, `@sfx`, and other state changes
    immediately above one narration line; all next-line directives apply to the next spoken line.
- `@do <cast>, <cast>: <action>` applies one action to several cast members. Multiple clauses can mix actions, for
    example `@do fred: point, amy: gasp`. A cast member may not receive two actions in the same directive.
- `@face fred, amy: surprised` and `@look fred, amy: armour` target several cast members at once. `@look ...: default`
    returns each member to their own base look.
- `@do <cast>: eat` automatically uses an apple when no prop is named. `give` accepts the prop and target in either
    order, as long as one argument is a known prop and the other is a cast target. `carry` requires exactly two carriers;
    `support` accepts one or two.
- Custom `@do` actions may take one target: `@do cassius: attack-with-spears caligula`. The target is faced or moved
    toward according to that action; the action does not automatically add the target to `@cast`.
- `@fx lightning` can target a cast id, a prop id, or no target. A prop target resolves to whoever holds that prop on
    the next line, including a prop supplied by a named `@look` or a previous `give`. If another lightning directive is
    placed before any narration, the later one replaces the earlier pending strike.
- Several `@sfx` lines may be stacked above the same narration line and all attach to it. `@sfx id 0.6` overrides the
    library sound's default volume only for that use. A sound left without a following narration line is reported by
    `check-story`.
- When there is no explicit `@do`, the planner infers actions from narration words such as `walked`, `ran`, `waved`,
    `laughed`, or `gasped`. Explicit `@do` wins over that inference; `@face` wins over the inferred face for its line.
    A walk word (`came`, `went`, `left`, `ran`...) moves only a character the phrase names ("Bob came back" walks Bob;
    "the saucer came back" walks nobody). A pronoun (`he`, `she`, `they`, `you`...) points back at the character last
    named, so "he came back" walks them; outdoors a walk turns the shot into a travel shot. check-story warns on each
    pronoun walk; `@do <cast>: idle` (or any `@do` for them) stops it. Nobody seated or inside an item walks from a word.
- A walk over several shots of one sentence keeps going the same way (it stops at the stage edge, never turns back).
- A line that cannot fit a walking or running action may be kept in place rather than forced off the stage. Use a
    deliberate in-place action such as `react`, `angry`, `gasp`, or `cheer` when the beat must remain visible.

### Staging (required: the video shows only what directives and names tell it)

- New place, new `@set`, then a fitting `@weather`: `storm` sea, gods, war, villains; `rain` loss; `fog` mystery;
    `snow` / `wind` journeys.
- Match the era: built-in sets are modern. Past stories use a period set from the inventory, or add one under SETS.
- Name a cast member in every line from line 4 on (the planner picks who acts by name). Lines 1 to 3 name nobody, so
    give each of them a `@do` for whoever acts.
- Faces:
    - A line's first mood word (angry, laughed, sobbed, gasped, scared...) sets the named character's face; each later
      mood word switches it ("grinned, then screamed" = happy, then angry).
    - No mood word: `@do angry | gasp | react | cheer` or `@face`.
    - Otherwise the default face shows: every emotional beat needs one of these.
- Direct every line: a `@do` and / or `@face` on nearly every narration line (the Model part: 12 of 12
    lines have a `@do`, 8 a `@face`). An undirected line plays as generic idle shots.
- Groups: `@crowd` with the right mood, changed as the scene turns (cheer, then neutral, then gasp); `@herd` for a mob of animals (`@herd emu 8 graze`, then `run`); `@dogs`,
    `@runners` where they fit.
- Objects are seen: props held through a `@hold` (or a `@look`) switched on the line they are first used (coins before the give,
    the spear before the attack).
- Punch: `@fx shake` or `drop` on line 1 (hook), `@fx pop` on line 3, `@fx drop` or a `@sfx` (`camera_flash`,
    `metallic_riser`) on the rehook line, `@fx lightning` on one to three big beats.
- Reactions: sprinkle the library's reaction micro-actions on the beat they belong to instead of a plain `react`:
    `shock-jump` (jump scare, sudden reveal), `double-take` (a second look at something absurd), `facepalm` (someone's
    stupidity), `sigh-slump` (defeat, bad news), `smug-nod` (pleased with themselves), `nervous-fidget` (worried, caught
    out), `lean-in` (secrets, listening), `point-quick` (an accusing jab). Pair each with a matching `@face`
    (`shock-jump` + `surprised`, `facepalm` + `facepalm_ready`, `smug-nod` + `smug`). Only use ids that are in the
    inventory; one per beat, never on every line. `shock-jump` and `double-take` also snap the camera in.
- Comic timing: put `@pause 0.4` to `@pause 0.6` right above the line that delivers a punchline or the `!!` twist, so
    the audience gets a beat of silence first (once or twice per part, not every joke).
- Mood: set `@mood` when the tone turns (`tense` into the strike, `dark` for the night scene, `flashback` for a memory
    set, `bright` for the relief), and `@mood off` when it ends.
- Thirty or more directives besides `@set` and `@cast` (the model part has 39).

### Direction playbook (make full use of the engine: nobody just stands and narrates)

The picture must show what the line says. For every narration line ask five questions, in this order, and answer each with a directive:

1. **Who acts?** The one the line is about (lines 1 to 3: a `@do` names them). Everyone else stays idle.
2. **What do they physically do?** A `@do` for the verb of the line, never `talk` or `idle` for an act. Map the verb:
    - puts on / wears / crowns / dons something: `@do <id>: don <item>` (a `headwear` or `back` wardrobe item that is in the library, e.g. `crown`, `cape`): the hands rise, it appears halfway through the line and stays on until their `@look` changes. A whole outfit change = `@look`.
    - hands over / receives: `@do <id>: give <prop> <target>`. Eats: `eat <prop>`. Picks up / opens / pushes / sits on a drawn thing: `@do <id>: pickup|open|push|sit <item tag>` after `@item <tag>: ...`.
    - strikes / fights: an aimed custom action (`attack-with-spears <target>`). Falls: `collapse`, then `lie` + `dead`.
    - climbs a mountain, stairs or a slope: `@do <id>: climb` (up) or `climb down`, in a set with a `trail`; plain `walk` only crosses flat ground.
    - goes somewhere: `walk` / `run` (only with free room). Points, waves, cheers: `point`, `wave`, `cheer`.
    - reacts: the reaction actions (`shock-jump`, `double-take`, `facepalm`, `sigh-slump`, `smug-nod`, `nervous-fidget`, `lean-in`, `point-quick`).
3. **What do we see them holding or wearing?** Switch it on the line it first matters: `@hold <id>: <prop> [left|right]` (the note, the newspaper, the bag), `@look <id>: <look>` for a different outfit (broke / rich / emperor), `@item` for a big drawn object. Take it away with `@hold <id>: none` the moment they lose it ("lost everything").
4. **What is the face?** `@face <id>: <expression>` on every emotional beat (smug on a power move, scared on a loss). Narration mood words also change it.
5. **Where is the camera?** Only on the beats that matter, `@cam` (see below). Everywhere else the planner already cuts (at least every 1.5 s, on a word, never the same angle twice) and drifts, and it arcs around the subject on medium, close and low shots.

Camera (`@cam [angle] [move] [fast] [shake] [dutch deg]`, three or four key beats a part (3 is the enforced minimum), never two in a row, never the same angle twice in a row):
- `orbit_left` / `orbit_right`: the camera arcs up to 15 degrees (30 with big, 45 with epic) around the subject, who stays in the middle of the frame. The side is where the camera drifts on screen. Use it for a power move, a transformation, a reveal of what someone is (crowning, a new outfit, a villain's entrance): `@cam medium orbit_left` above the line.
- `on <target>`: cut away from the speaker to what the line is about: `@cam macro push_in on barrel` (a World Item reveal), `@cam low pull_out epic on herd` (the army or herd), `@cam medium on amy` (the listener's reaction). The planner does this itself every few shots; write it where you need it exactly.
- `mount front|behind` (after `on <vehicle item tag>`): the camera rides the vehicle for every shot of that line (it creeps in, then out, so a long drive never cuts away from it): `@cam on car mount front` sits just ahead of the bonnet looking back at the driver with the road converging behind the car; `@cam on car mount behind` looks down the road over the rear. Use it in the shot where the car drives (`@do <driver>: enter ride`, then `@do ride: drive left|right`) with a `fast` push or a `!!` twist for speed; the item must be on stage in that shot. A vehicle whose World Item has `views` (a head-on `front` and `back` drawing with their own side-by-side seats, library: objects) is drawn from straight ahead / behind with the riders side by side; one without them shows its side drawing, seen from a 45 degree angle so no rider hides another.
- `alone` (after `on <item tag>`): only that World Item is drawn, on a plain background, with no set, cast, other items or weather: `@cam macro push_in on pc alone`. Anyone sitting in the item disappears with the rest of the cast. Items drawn from their own shapes are framed by what is drawn, so they fill the frame.
- `ascend`: the camera backs away and rises into the sky, ending looking down at the ground: an army, a battlefield, a city, someone lost in a huge place. Use `wide ascend epic` (3x: about 45 up) with `@mob` or `@herd` for the shot from above. Once or twice a story. A climb or dive is one unbroken shot over the line's first phrase (up to 4.5 s) and takes 85% of it, at most 2.5 s, then rests up there (after an ascend, before a descend): give it a phrase of about 2.5 s or more, never a two-word one. `ascend` / `descend` `on world` pass through a cloud bank (thickest halfway up; style.js `camera.cloud`): the Hawk Eye (stage to world) and Hawk Dive (world to stage) views. **Rule:** every `big` / `epic` `ascend` (and every `ascend on world`) is followed on the next line by `@cam wide descend <same amount>` (`descend on world` for a world one), so the camera comes back down smoothly instead of snapping to the ground, unless another camera shot fits that line better (a ground-level close-up on a reaction, a new set, a transition).
- `push_in` (`fast` for a hit): a reaction, a secret, a threat closing in. `low crane_up`: someone rises to power. `high crane_down` / `pull_out`: someone is small, lost or alone. `dutch 12`: something is wrong. `shake`: an impact.
- The `!!` twist already pushes in and rolls: do not add a move unless you mean a different one.

Tone and scene shape: a new `@set` + `@weather` for every place or time jump; `@mood` two or three times a part on the turns (`flashback` for a memory, `tense` into the strike, `bright` for relief); a crowd (`@crowd`) wherever a public scene needs one; keep weather rising toward the twist.

Required every part (the Story Validator enforces it): a `@do` on at least every third line, 3 or 4 `@cam` beats (never two in a row), 2 or 3 `@mood` changes, 2 to 4 `@sfx`, 10+ directives besides `@set`/`@cast`, a `@face` or emotional `@do` on every emotional beat. A thinly staged script fails the Check. Pacing: the Check also warns (never fails) when narration runs more than about 6 s with no `@do`, `@face`, `@cam`, `@item`, `@look`, `@hold`, `@fx`, `@at`, `@to`, `@set`, `@mood`, `@weather` or other on-screen change before it: split the line or add a beat.

Budget per part: 30 or more directives besides `@set` and `@cast`; every line with a `@do` or `@face`; one reaction action on each emotional turn (about four a part, never on every line); at most one `don` / `@look` change per character per beat; props and looks always switched on at the line where they are first seen.

Common mistakes: a line that names an act but only `talk`s or idles; a prop used with no `@hold` or `@look` before it; a character used before `@cast` adds them; forgetting to take the prop away; the same camera on every line (or an `@cam` on every line); `@pause` or voice-length changes after the voice is recorded (keep narration word for word).

### Entrances, attacks, deaths (do these exactly)

- Sudden entrance: a character is not in `@cast` until the line they appear on; add them with a new `@cast` right
    above it. Anyone on stage earlier stands, walks and gets moved around by the planner.
- Attack: the attacker enters on the strike line and plays an aimed action at the victim:
    `@do cassius: attack-with-spears caligula`. Never `run` / `walk` to reach someone: that roams around them.
- The victim reacts on the strike line: `@face caligula: surprised` (or `worried`).
- Death: `@do <victim>: collapse` + `@face <victim>: dead` on the next line. On every later line of that scene keep
    them down: `lie` in that line's shared `@do` plus `@face <victim>: dead` (else they stand up again).
- Every on-stage character with a role in the beat gets the `@do`; bystanders stay idle (no `@do`).
- Moving actions (`walk`, `run`, `stagger`) need free stage room: with four or more on stage they often have none and
    play as idle. Use an in-place action there (`react` for a hit, `gasp`, `angry`, `cheer`, an in-place custom action).

### Scene shape (the model part)

- Build-up scene: one `@set`, the full cast, a crowd, six or seven lines of escalation.
- Payoff scene: a time jump ("Months later, ...") on a new `@set` with moodier `@weather`, a small cast (one or two),
    the strike and the fall in two lines, then the `!!` twist.
- Raise the weather toward the twist: clear, then fog, then storm as a god or villain arrives.
- The twist character may enter on the `!!` line itself: `@cast` adds them, their signature custom action plays,
    `@fx lightning <prop>` hits what they hold, `@sfx riser` + `@sfx bass_impact`.
- Use the inventory: follow "use for" notes, switch on cast looks, give characters their custom actions (a god raises
    a trident before `@fx lightning`).

### Sound effects

- Real ids and purposes: inventory list. Defaults:
    - `fahhh`: the hook (plays after its line)
    - `camera_flash`: smooth transition
    - `metallic_riser`, `riser`: tension before a payoff (end as the line starts)
    - `right` / `wrong`: positive / negative
    - `vine_boom`: comedy only
    - `bass_impact`: weight before the main reveal
    - `core`: a statement, emphasis
    - `among_us`: unexpected reveal (traitor, fake)
    - `pop` / `click`: pop-up text, UI
    - `glitch`: transition between clips
    - `money`: money moments only
- `@sfx` goes directly above its narration line (next to `@do` / `@fx` is fine). Volume overrides: `@sfx riser 0.6`.
- Risers only right before a payoff, usually the `!!` line.
- Default: `fahhh` on line 1 of part 1; `riser` + `bass_impact` (or `among_us`) on the twist.

## Model part (copy the staging quality, not the story or its narrative formula)

A finished part that played exactly as written (its first three lines since reworded to hide names): the standard every part should match.

- Series library: sets `colosseum`, `roman-street` (period sets); custom actions `attack-with-spears`, `raise-trident`;
    looks `caligula: coins` (prop `stack-of-silver-coins`), `marcus: shell`, `cassius: spear`; Neptune holds a
    `trident`. Use your own inventory's ids.
- Length: it predates the 35 to 45 s range. A part now has about 90 to 130 words (docs/story-writter/tts-shorts.md): match this part's staging
    density per line, not its length or its word positions.
- 120 words, 12 lines, no name in lines 1 to 3 and a name in every later line; 39 directives besides `@set` and
    `@cast`; 12 lines with a `@do`, 8 with a `@face`.
- Loops: hook = line 1 (a parade for seashells); intensifier = lines 2 to 5 (a hundred coins, Rome cheered instead,
    a seashell crown, one sandal); rehook = lines 7 and 8 at words 55 to 75 (Caligula mocks Cassius, who starts
    counting the days); twist = the `!!` line.
- Scenes: build-up in the colosseum with a crowd whose mood turns (cheer, neutral, gasp); then a time jump to a
    foggy street: Caligula alone, Cassius appears and strikes on one line, Caligula falls on the next and stays down,
    and Neptune arrives on the twist line as the storm breaks.

```md
# The Seashell Parade

@set colosseum
@weather clear
@cast caligula, cassius, marcus, lucius
@crowd cheer 12
@fx shake
@face caligula: happy
@do caligula: wave
@sfx fahhh
An emperor threw Rome a giant victory parade for seashells!
@look caligula: coins
@do caligula: give stack-of-silver-coins marcus
@face caligula: happy
He paid his champion one hundred silver coins for the win.
@do cassius: react
@fx pop
His own guard thought Rome would laugh. Rome cheered instead.
@look marcus: shell
@do marcus: cheer
Marcus waved his seashell like a golden crown.
@do lucius: walk
@sfx vine_boom
Lucius marched proudly in his one remaining sandal.
@crowd neutral 12
@do caligula: point
@face caligula: happy
Caligula told the senators to bow to the conqueror of the sea.
@crowd gasp 12
@do caligula: point
@face caligula: cheeky
Caligula pointed at Cassius and mocked him in front of everyone.
@do cassius: angry
Cassius gritted his teeth and started counting the days.
@set roman-street
@weather fog
@cast caligula
@do caligula: walk
@face caligula: happy
Months later, Caligula strolled down a quiet Roman street.
@cast caligula, cassius
@look cassius: spear
@do cassius: attack-with-spears caligula
@face caligula: surprised
@fx lightning cassius
@sfx among_us
Cassius jumped out with his spear and a very long grudge.
@do caligula: collapse
@face caligula: dead
Caligula, conqueror of the ocean, lost to one angry soldier.
@cast caligula, cassius, neptune
@weather storm medium
@do neptune: raise-trident, caligula: lie
@face neptune: happy
@face caligula: dead
@fx lightning trident
@sfx riser
@sfx bass_impact
!! Neptune rose from a puddle, raised his trident and laughed last.
```

Why it works, line by line:

- Lines 1 to 3 name nobody ("An emperor", "his champion", "his own guard"); each line's `@do` says who acts.
- Line 1: hook with an absurd claim, `@fx shake`, `fahhh`, a happy face, a cheering crowd.
- Line 2: the coins look is switched on the line the give uses them; the target (`marcus`) is on stage.
- Line 3: the flip ("should laugh ... cheered instead") gets `@fx pop` and a reaction.
- Lines 6 to 8: the crowd turns (neutral, gasp) as the mood turns; a cheeky face on the insult; Cassius's anger plants
    the rehook.
- Line 9: the time jump opens a new set, foggy, with Caligula alone: nobody waits on stage for a later beat.
- Line 10: Cassius enters on his line, spear look on, aimed attack, victim surprised, lightning and `among_us`.
- Line 11: `collapse` + `dead`. Line 12: still `lie` + `dead` in the shared `@do`, while the twist character enters
    with his custom action, lightning on his trident, `riser` + `bass_impact`.
- Nothing after the `!!` line: the story ends there (no end screen).

## Verified staging pitfalls (found by rendering stills; keep these)
- `@at <cast>: x z [facing] [y h] [scale s] [rot deg]` lasts one narration line, and every shot of that line keeps it: repeat it on each line the pose must hold (a floating or rising character needs `y` on every line). `y` lifts a character or creature off the floor (a stickman is 1.45 tall: `y 1.5` floats, `y 8` leaves the frame); `rot` turns around the vertical axis, it does NOT flip anything upside-down. Keep floating things inside the camera: the medium shot sees about 1 unit either side and 2.5 up.
- Place things that belong together (toaster on a table, bread in a toaster) with the same layer and the same `at <x>`; cast and items near the speaker, because the planner frames the speaker and an item 1.5 units away sits off-screen.
- `@set` clears items and positions; `@cast` drops everyone not listed; an item you do not `@item <tag>: remove` stays on screen (an exploded toaster haunting the next scene).
- A prop a character holds or eats is a prop (`@hold`, `@do eat`); the same thing shown on its own is a World Item. A hand-off needs both: `@hold <cast>: none` plus an `@item` appearing, or `@item <tag>: remove` plus `@hold`.
- Never call a part done from the check alone: render the stills (`render-stills`), look at every shot, and fix what is missing, tiny, off-frame or overlapping before handing it over.
- POV foreground prop (a book, sign or phone held up to the camera): a `front`-layer World Item such as `open-book` (`@item book: open-book front center my-son-timmy`). It is a flat card in the room, so it only reads from the shot it was drawn for: show it for ONE line with `@cam medium hold`, then `@item book: remove` on the next line, or it covers the cast in every other angle. Page texts are states of the item (see scripts/seed_pov_book.py).
- `@at ... rot <deg>` turns a character's flat card about the vertical axis; it reads as a slight angle, not a three-quarter turn. For a real diagonal feel give the pair different depths (`z`), put one nearer the camera, and cut with `over_shoulder` shots.
- Diagonal depth in the `globe` style (`set-style <slug> --preset globe`): the head is a shaded ball and the face slides across it with the character's angle. Stand a pair on different depths (`@at a: -1.0 0.3 right rot -30`, `@at b: 1.1 -0.9 left rot 28`), cut with `over_shoulder` and `close` shots, and put a POV prop (`open-book`) in front for one line.
