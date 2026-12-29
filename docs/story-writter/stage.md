## Format
- Line 1 `# Title`, blank line. One directive per line, alone, above its narration line.
- Keep narration as given. Speaker lines `<cast id>: words`; the speaker must be in `@cast`. `!! line` = final twist, nothing after it.
- Next line only: `@do @face @at @to @cam @fx @sfx @pause @pace` (a narration line must follow). Everything else (`@mood` too) persists until changed.

## Directives
- `@set <id>`: new place/time jump; required before line 1. Resets crowds, positions. Then `@weather clear|rain|snow|fog|wind|storm [light|medium|heavy]` (storm = war/gods/villain, rain = loss, fog = mystery, snow/wind = journey).
- `@mood tense|dark|flashback|bright|dawn|dusk|night|off`: scene lighting, haze and colour until the next `@mood` or `@set` (a new set is neutral). `tense` before a strike or threat, `dark` night/grief, `flashback` memory, `bright` relief/triumph. 2-3 per part, required.
- `@cast a, b`: on stage (max 12, 6 in front). Sudden entrance = new `@cast` right above the entrance line.
- `@look <cast>: <look>`: only looks listed on that cast member; `default` = own outfit. Lasts until changed.
- `@hold <cast>: <prop> [left|right]` / `none`: keeps a prop in hand.
- `@ride <rider>: <creature>` / `none`: rider stays in the saddle while mount is in `@cast`; saddle allows only idle talk point wave react gasp angry cheer give receive.
- `@item <tag>: <item> [sky|back|mid|stage|front] [far-left|left|center|right|far-right | at <x>] [state]` (`at <x>`: an exact spot across the stage in world units, clamped to the layer's edge), `@item <tag>: state <s>`, `@item <tag>: remove`. Drawn items only.
- `@dogs N`, `@runners N` (0-6). `@herd <creature> <N 1-12> [idle|wander|graze|run|chase]`, `@herd <creature> off`, `@herd off`: background animals of a library creature body (a set change clears them). `@crowd <mood> [N]` mood cheer|angry|gasp|salute|neutral, `@crowd off`; teams: `@crowd <group> <mood> [N]`, `@crowd <group> fight <other>`, `@crowd-look <group>: top, headwear, legwear` (each may take a colour: `soldier-armor #8a2f25`), `@crowd-weapon <group>: <prop>`.
- `@do <cast>: <action>`: actions idle talk point react wave cheer angry gasp walk run stagger lie collapse, `eat [prop]`, `give <prop> <target>`, `climb [up|down]` (walks up or down the set's stairs/slope, only in a set whose library entry has a `trail`; the character stays at the top until the next `@set`), `don <item>` (puts on a headwear or back wardrobe item halfway through the line, smug, and keeps it on for the rest of the part; the item must exist in the wardrobe: `@do ethan: don crown`), `carry <target>` (2 carriers), `support <target>`, `car: broken`, custom actions (`@do marcus: attack-with-spears neptune`; reaction micro-actions when in the inventory: `double-take nervous-fidget lean-in sigh-slump shock-jump smug-nod facepalm point-quick`). Comma-separate several: `@do fred: lie, amy: wave`. Item use: `@do <cast>: pickup|drop|open|close|push|sit|enter|exit <tag>`; `@do <tag>: fly|drive left|right [slow|fast]`, `@do <tag>: fall [from H] [to H] [slow] [soft]` (gravity: the item drops from its height, or `from H`, to `to H`, default the floor, and bounces to rest, `soft` = no bounce, `slow` = half speed; heights in world units, a standing person is about 1.45 tall; it stays at `to H` until the next fall).
- `@face <cast>: <expression>`: neutral happy grin cheer laughing giggle excited proud smug smirk cool cheeky cheeky_grin wink love smitten starstruck content relieved sad crying sobbing heartbroken pleading pout worried nervous scared terrified guilty embarrassed shy surprised startled shocked angry furious gritted grumpy annoyed unimpressed jealous disgusted sick evil sly crazy suspicious confused thinking determined deadpan bored sleepy exhausted defeated facepalm_ready dizzy drunk knocked_out dead blank. Beyond the basics: `cool` (sunglasses grin), `smirk`, `cheeky_grin`, `giggle`, `nervous` (sweat drop), `terrified`, `startled`, `shy`/`smitten` (blush), `pleading`, `pout`, `sobbing`, `heartbroken`, `gritted`, `grumpy`, `unimpressed`, `sly`, `defeated`, `starstruck`: pick the exact feeling, not just `happy`/`sad`/`angry`.
- `@cam [wide|medium|close|low|high|over_shoulder|macro] [push_in|pull_out|truck_left|truck_right|crane_up|crane_down|orbit_left|orbit_right|ascend|descend|hold] [big|epic] [fast] [shake] [dutch deg] [on <cast|item|herd|crowd>] [zoom fov] [vertigo] [at x y z look x y z [fov 20-90] | path x y z look x y z [fov N] -> x y z look x y z ...]`: the planner now moves the camera on every shot (a visible push, orbit, crane or truck, never the same kind twice running) and cuts to the listener, the herd or a changed World Item on its own, so `@cam` is for the beats that need a specific shot (3-6 per part). `big` / `epic` make the move 2x / 3x as far (orbit up to 90 degrees); `on <target>` frames a cast member, an `@item` tag, `herd` or `crowd` instead of the speaker (the object of attention: macro push-in on the spike board, low angle up at the herd); `macro` is a tight insert, level with the target; `zoom 30` eases the lens to that field of view; `vertigo` with `push_in` / `pull_out` keeps the subject the same size while the world stretches; `path` glides through 2-4 free waypoints (an aerial pull-back, a dive down an object) and replaces the angle and move. `at ... look ...` is a free camera (world units: x sideways, y height, z toward the camera; the wide camera is `at 0 1.5 6.5 look 0 1 0 fov 50`) that replaces the angle's framing; the move, dutch and shake still apply.
- `@mob <cheer|angry|gasp|salute|neutral> <N 1-400> [width 3-24] | off`: a massed crowd behind the stage, drawn instanced (rows from z -2.2 back, seeded places, twelve looks, each person on its own pose timing). Stays until `@mob off` or a `@set`. Not in travel shots. For crowds beyond `@crowd`'s 12.
- `@transition <dissolve|glitch|flash|redflash|smear|whip|zoom|fade> [frames 4-24]`: how the next line's first shot is cut into from the shot before it (dissolve: cross-fade, glitch: torn bands with colour bars, flash: through white, redflash: through an anime-red glare, smear: blurred cross-fade for a time jump, fade: dip through black, whip: both shots slide left). Default frames per kind: dissolve 10, glitch 10, flash 8, smear 14, whip 8. Not on the first shot. A set change already wipes without it.
- `@fx <hit|fire|smoke|sparks|explode> [on <cast|@item tag>] [at x z] [for seconds]`: particles on the next line, from its first word. `fire`, `smoke`, `sparks`, `explode` need `on` (a cast member or an `@item` tag in that shot) or `at` (a spot on the floor, x z); `hit` is an impact on a cast member (`on`, else the speaker): spark burst and a spinning ring of stars, motion pauses 4 frames, the camera punches in and shakes. `for` is how long it emits (defaults: hit 0.4 s, fire/smoke 3 s, sparks 0.8 s, explode 1.5 s); the particles then fade out by themselves.
- `@at <cast>[, <cast>]: <x> <z> [left|right|camera|away]`: stand there for the next line (x -2..2; z 0 is the front lane, -0.9 the back lane, up to 3 in front of it, but the preset `close`/`medium` cameras sit at z 2.2 / 4, so use a free `@cam at` for people that far forward; keep 0.8 between people). `away` shows them from behind, facing into the set. The planner places everyone else.
- `@to <cast>[, <cast>]: <x> <z>`: walk (or run) from where they start the line (their `@at`, else the planner's spot) to this spot, one steady move over the whole line; the pace must be 0.6-4.0 units/s (a longer line wants a longer move), else the planner says so. Someone with a `@do` on the same line cannot also `@to`.
- `@fx drop|shake|pop` (caption), `@fx popup [red|green|yellow|blue|white] [top|middle|bottom] <text> [for s]` (on-screen UI window), `@fx lightning [cast|prop]` (max 3 per part). `@sfx <id> [vol 0-1]` (2-4 per part, max 5, never back-to-back lines). `@background-music calm|mysterious|funny|scary|off [vol]`. `@pause 0-3`, `@pace slow|fast`.

## Staging rules
- New place = new `@set` + fitting `@weather`. Match the era with a period set from the inventory.
- Lines 1-3 name nobody: give each a `@do` for whoever acts. From line 4 on, name a cast member in every line.
- Act it out, never just narrate it: the picture must show what the line says. A line that names an act (crowned himself, threw, bowed, ran, opened) gets a `@do` for that act (`don`, `give`, `pickup`, a custom action), not `talk`/`idle`. Pair each key act with a `@face` and a `@cam` that frames it: an orbit (`orbit_left`/`orbit_right`) around the actor for a reveal or a power beat, `push_in` for a reaction. The camera is never still on a key beat.
- Direct nearly every line with `@do` and/or `@face`. Every emotional beat needs a mood word, `@face` or an emotional `@do`. An undirected line plays as generic idle.
- Reactions: use the reaction actions on their beat, with a matching `@face`: `shock-jump` (scare/reveal), `double-take` (absurd), `facepalm` (stupidity, `facepalm_ready`), `sigh-slump` (defeat), `smug-nod` (`smug`), `nervous-fidget` (worried), `lean-in` (secret), `point-quick` (accuse). One per beat; `shock-jump`/`double-take` also snap the camera in.
- Comic beat: `@pause 0.4`-`0.6` right above a punchline or the `!!` twist line (1-2 per part).
- Props are seen: `@hold` or switch `@look` on the line they are first used.
- Crowds change mood as the scene turns (cheer, neutral, gasp).
- Punch: `@fx shake|drop` on line 1, `@fx pop` on the flip, `@fx lightning` on 1-3 big beats. At least 10 directives besides `@set` and `@cast`.
- Use the inventory: follow "use for" notes, cast looks and custom actions.
- Direction playbook: for every line answer in order: who acts (`@do` names them, lines 1-3), what they physically do (the verb of the line as a `@do`: `don <item>` puts on a headwear/back wardrobe item mid-line and keeps it, `give`, `pickup`, `collapse`, an aimed custom action, a reaction action; never `talk`/`idle` for an act), what they hold or wear (`@hold` / `@look` / `@item` switched on the line it first shows, `@hold <id>: none` the moment they lose it), the face (`@face` on every emotional beat), the camera (`@cam` on 3-4 key beats only).
- Bird's-eye: `@cam wide ascend epic` backs off and climbs until it looks down on an army, herd, city or battlefield (once or twice a part); in a set that is a place of a world (library inventory: worlds), `@cam wide ascend on world` climbs until the whole map, every place and landmark, is in frame. Every `ascend` with `big` or `epic`, or `on world`, is followed on the next line by `@cam wide descend <same amount>` (`descend on world` after an `ascend on world`), so the camera comes back down instead of snapping to the ground, unless another camera shot fits that line better (a ground-level close-up on a reaction, a new set, a transition).
- Travel between places of a world: `@go <place> [via <route id>]` before a narration line makes the cast walk (in place, facing right) while the map turns and slides along the route to that place; the walk covers the whole line, however many shots it splits into. The next line starts with `@set <place>` (the check warns if it does not). Only between places of one world (library inventory: worlds), in outdoor sets; `via` names a route that joins the two places, else the route between them is used, else a straight line. Add `map` (`@go <place> [via <route>] map`) for a quick hop shown from the sky instead: the camera climbs, only the two places keep banners (with their names), and a red navigation line winds between them; nobody walks. Add `army N` (`... map army 3000`, N 1-100000) and a column of blue squads (at most 400 drawn) marches along the line: an army reads from the sky. Use it for fast moves, the walk for journeys worth watching.
- Camera beats: `orbit_left|orbit_right` (arcs up to 15 degrees (30 with big, 45 with epic) around the subject, who stays centred: a power move, transformation, crowning, villain's entrance), `push_in` (reaction, threat; `fast` for a hit), `low crane_up` (rise to power), `high crane_down`/`pull_out` (small, lost), `dutch 12` (something is wrong). Never two `@cam` lines in a row or the same angle twice in a row; the planner already moves and orbits on other lines. For an object reveal use `@cam macro push_in on <tag>` on the line that shows it; for the army or herd `@cam low pull_out epic on herd`.
- Cutaway sets (`cutaway-street`): `@cam pull_out` or `crane_down` there is the reveal, gliding from the street to the whole slice (soil, tunnel, rooms). Use it once, on the line that shows the plan.
- Per part: 30+ directives besides `@set`/`@cast`, a `@do` or `@face` on every line, 2-3 `@mood`, about 4 reaction actions, a new `@set`+`@weather` on every place/time jump. Never change narration words (the voice is already timed).

## Required in every part (the Story Validator enforces it: a thin script is a problem, not a warning)
- A `@do` on at least every third narration line, and a `@face` or emotional `@do` on every emotional beat. No line is just people standing and talking.
- 3 or 4 `@cam` beats on the key lines (reveal, power move, threat, fall, twist), never two in a row, never the same angle twice running.
- 2 or 3 `@mood` changes on the story's turns (`tense`, `dark`, `flashback`, `bright`, back with `off`).
- 2 to 4 `@sfx` on the moments that need one, never on back-to-back lines.
- At least 10 directives besides `@set` and `@cast`. Crowds (`@crowd`, `@crowd-look`, `@crowd-weapon`; mood `cheer|angry|gasp|salute|neutral`) wherever a public scene needs one: police or soldiers saluting a leader are `@crowd-look police: ...` + `@crowd police salute 8`.
- Use the library fully: its sets, props, items, looks and custom actions. Never leave a part flat.
- Pace like a Short: the planner cuts at least every 1.5 s (a long line becomes several shots, cut on a word, never the same angle twice), so give every line something new to show: a different `@do`, `@face`, prop or `@cam`. A held shot with nothing changing reads as a mistake.
- Reactions cut in close: every shock, reveal, accusation or punchline gets a reaction action (`shock-jump`, `double-take`, `sigh-slump`...) plus a `@face` on the person it lands on; at least 2 per part. The camera snaps in on it.
- Stagger the cast: 3 or more on stage stand front/mid/back, never in a line, and a bystander is behind the actor, not beside. A give or attack shares one lane so contact lines up. Foreground and background people count as depth.
- One reveal or insert per part: a place or object the story hinges on shown on its own line (the vault door, the hole, the lunchbox, a screen): an `@item`, a `@hold` or a set from the inventory, with a `@cam` (`push_in` or `orbit_*`) on that beat.
- Props are acted on, not shown: a shovel is `@hold` first, then used by a `@do` (`pickup`, `open`, `give`, a custom action); a broken thing changes `@item <tag>: state broken`. At least one `@hold` or `@item` per part (the Check warns without).
- Let faces change on every beat: a new `@face` whenever the feeling turns (smug, then shocked, then relieved), and sunglasses, hats or masks via `@look` for a joke. Never one face for a whole scene.

## Entrances, attacks, deaths
- Entrance: new `@cast` right above the line they appear on.
- Attack: attacker enters on the strike line with an aimed action: `@do cassius: attack-with-spears caligula`. Never `run`/`walk` to reach someone. Victim reacts on that line (`@face ...: surprised`).
- Death: `@do victim: collapse` + `@face victim: dead`; on every later line of the scene `lie` + `dead` again.
- Only characters with a role in the beat get a `@do`; bystanders stay idle.
- `walk`/`run`/`stagger` need room: with 4+ on stage use an in-place action (`react`, `gasp`, `angry`, `cheer`).
- Scenes: build-up in one `@set` with crowd; payoff after a time jump on a new `@set`, moodier weather, small cast. Raise weather toward the twist.

## Sounds
- `fahhh` hook (line 1 of part 1); `riser`/`metallic_riser` before the payoff; `bass_impact` reveal weight; `among_us` unexpected reveal; `vine_boom` comedy; `camera_flash`/`glitch` transitions; `right`/`wrong`; `money` money only. Real ids: inventory.

## Example (shape only)
```md
# The Seashell Parade

@set colosseum
@weather clear
@cast caligula, cassius, marcus
@crowd cheer 12
@fx shake
@face caligula: happy
@do caligula: wave
@sfx fahhh
An emperor threw Rome a giant parade for seashells!
@look caligula: coins
@do caligula: give stack-of-silver-coins marcus
He paid his champion one hundred silver coins.
@set roman-street
@weather fog
@cast caligula
@do caligula: walk
Months later, Caligula strolled down a quiet street.
@cast caligula, cassius
@look cassius: spear
@do cassius: attack-with-spears caligula
@face caligula: surprised
@fx lightning cassius
@sfx among_us
Cassius jumped out with his spear and a long grudge.
@do caligula: collapse
@face caligula: dead
Caligula lost to one angry soldier.
@cast caligula, cassius, neptune
@weather storm medium
@do neptune: raise-trident, caligula: lie
@face caligula: dead
@fx lightning trident
@sfx riser
!! Neptune rose from a puddle and laughed last.
```

## Verified staging pitfalls (found by rendering stills; keep these)
- `@at <cast>: x z [facing] [y h] [scale s] [rot deg]` lasts one narration line, and every shot of that line keeps it: repeat it on each line the pose must hold (a floating or rising character needs `y` on every line). `y` lifts a character or creature off the floor (a stickman is 1.45 tall: `y 1.5` floats, `y 8` leaves the frame); `rot` turns around the vertical axis, it does NOT flip anything upside-down. Keep floating things inside the camera: the medium shot sees about 1 unit either side and 2.5 up.
- Place things that belong together (toaster on a table, bread in a toaster) with the same layer and the same `at <x>`; cast and items near the speaker, because the planner frames the speaker and an item 1.5 units away sits off-screen.
- `@set` clears items and positions; `@cast` drops everyone not listed; an item you do not `@item <tag>: remove` stays on screen (an exploded toaster haunting the next scene).
- A prop a character holds or eats is a prop (`@hold`, `@do eat`); the same thing shown on its own is a World Item. A hand-off needs both: `@hold <cast>: none` plus an `@item` appearing, or `@item <tag>: remove` plus `@hold`.
- Never call a part done from the check alone: render the stills (`render-stills`), look at every shot, and fix what is missing, tiny, off-frame or overlapping before handing it over.
- POV foreground prop (a book, sign or phone held up to the camera): a `front`-layer World Item such as `open-book` (`@item book: open-book front center my-son-timmy`). It is a flat card in the room, so it only reads from the shot it was drawn for: show it for ONE line with `@cam medium hold`, then `@item book: remove` on the next line, or it covers the cast in every other angle. Page texts are states of the item (see scripts/seed_pov_book.py).
- `@at ... rot <deg>` turns a character's flat card about the vertical axis; it reads as a slight angle, not a three-quarter turn. For a real diagonal feel give the pair different depths (`z`), put one nearer the camera, and cut with `over_shoulder` shots.
- Diagonal depth in the `globe` style (`set-style <slug> --preset globe`): the head is a shaded ball and the face slides across it with the character's angle. Stand a pair on different depths (`@at a: -1.0 0.3 right rot -30`, `@at b: 1.1 -0.9 left rot 28`), cut with `over_shoulder` and `close` shots, and put a POV prop (`open-book`) in front for one line.
