# Connected worlds: sets that live in one map

Decision (2026-12-03): go for whole connected worlds (several places in one map, travel between them, aerial views over
all of it), not just "one place from more angles". Existing sets must keep working untouched: a set with no world is a
world of one place.

## Why

Today a set is a stage plus painted scenery for one viewpoint (outdoor floor 140x100, sky card at z -75, backdrop cards,
fog, actors in x -2..2 / z -0.9..3). Travel is faked: the scenery scrolls past actors running in place. `@cam ascend`
(bird's-eye) shows the limit: edges, standing cards, flat weather. Armies marching between cities, journeys, a camera
that leaves one place and arrives at the next all need one continuous space.

## Model

- **World** (new library entity): id, name, ground (colour / texture / water), sky, size, `places`, `routes`,
  `landmarks`.
- **Place**: an existing set (built-in or custom) with a world position `at [x, z]`, a heading, and its stage rectangle.
  The set's own pieces stay in set-local coordinates; the engine adds the offset.
- **Route**: polyline between two places (road, river, sea lane) with a surface.
- **Landmark**: a piece in world coordinates that belongs to no place (a mountain, a wall, a lighthouse).
- Story script: `@world <id>` once per part; `@set <place>` moves the stage and camera to that place; new
  `@go <cast|herd|mob> to <place> [via <route>]` moves them along a route with the camera following.

## Phases (each one ships on its own; 6 is mostly independent of the map work)

0. **Endless ground and sky.** Ground texture and sky dome follow the camera, fog becomes a horizon ring. No data
   change; fixes the edges of `ascend` for every outdoor set. Small.
   **Done (untested in the browser):** `Builder.apron()` adds a 2000x2000 sheet in the biggest floor's colour under every
   outdoor set (not cutaways); `ascend` pushes camera `far` and the fog out with the climb. Not done: the sky card does not
   follow the camera (it stays at z -75); revisit when a shot flies far sideways.
1. **World data and rendering.** `World` schema + SQLModel table + Alembic migration (show the tables first), one scene
   holding every place at its offset plus landmarks. A world of one place equals today's render. Medium.
   **Done (untested in the browser):** no new table: `worlds` is one more `catalog_item` kind (db.CATALOG_KINDS), so no migration. `World` = places (a set + map x, z + heading, each set once, 20+ units apart) + landmarks (box/cyl/ball/mound in map coordinates, 9+ units from every place centre); `/api/worlds` CRUD; saving checks the sets exist and belong to one world only; a set in a world cannot be deleted. Render: no `@world` directive yet, a set that is a place of a world is simply drawn with the rest (`world.js addWorld`, `worldlayout.js`): neighbours are the sets built again without sky and ground sheet, static, hidden in travel shots; the sky card hides during a world's bird's-eye climb. Stage hashes are untouched for parts no world touches (`worlds.json` is skipped when empty).
2. **Places in one view.** (started: `@cam wide ascend on world` / `descend on world` fit the whole map; `@set` between places already works from phase 1) `@set` inside a world cuts between places and the neighbours are really there; `ascend`
   shows several places and the land between them. Stage-clearance checks stay per place. Medium.
3. **Real travel.** (3a done, untested in the browser: `World.routes` = `{id, start, end, via[], surface road|river|sea, width}`, checked against the world's places, drawn as flat strips on the map with the 14 units next to each stage left bare; 3b done, untested in the browser: `@go <place> [via <route>]` before a narration line = a travel shot (walkers in place, facing right, Travel.go {to, route, p0, p1} = this shot's share of the line's walk) while the whole map, in the stage's frame, slides and turns along the route (worldlayout goPath / goPose; starts in the stage's frame, turns to the route's heading, ends in the other place's frame so `@set <place>` cuts on a matching view; the walkers' legs match the route speed); sky card hidden meanwhile; check: place and route must exist, the next line should be `@set <place>`; `@go ... map` = a hop seen from the sky: climb, banners on the two places only, a red 6 px navigation line (worldlayout hopLine, hop.js) drawn start to end, Shot.hop; 3c herds and mobs, 3d camera polish are next) `@go` replaces the scroll trick between places (scroll stays for running in place); actors, herds
   and mobs move along the route, camera tracks. Touches the travel code in world.js and storycheck. Large.
4. **Scale.** Far places as silhouettes / instanced copies (copy the `@mob` instancing), top-down markers and
   formations so an army reads from the sky, weather and fog suited to height. Medium.
5. **Authoring.** Map editor page in the web app (tags, not ids), Gemini generator from a text description, capability
   manifest entries so stories can be written without Claude Code. Large.

6. **Living sound: ambience and micro audio with micro animation** (added 2026-12-03 from niche research: channels in this niche
   have small sounds tied to small animations, e.g. a cast member working in a forge: hammer on anvil, fire crackle, sparks).
   Today audio is one-shot `@sfx` lines only (at most 12 a part, placed by hand, 25 clips, no loops, nothing tied to an action
   or a set). Mostly independent of the worlds work; only 6d needs it. Steps:
   - **6a Ambience beds per set.** A set gets `ambience: [{sound, volume}]` (forge: fire crackle + distant clanging; harbour: gulls
     + water). Loops quietly under the voice (ducked as `sfx.py` already does for one-shots), crossfades at a set change.
   - **6b Action-synced hits.** An action gets `sounds: [{at, sound, volume}]` (`at` = share of one cycle, e.g. the hammer's
     downstroke). The planner knows each shot's action, start and length, so it derives the cues for every cycle itself and the
     sound lands on the frame the animation hits: written by nobody, in sync by construction.
   - **6c Item and state sounds, with sparks.** World Item states get `sounds` and can fire the existing emitters (fire, smoke,
     sparks) on the same beat, so a forge hit also throws sparks; a lit forge hisses and crackles while it is lit.
   - **6d Distance mix in worlds.** In a bird's-eye shot the soundscape zooms out: each place's ambience is mixed by its distance
     from the camera (wind plus far-off clangs from the top, the forge up close on the ground).
   - **6e Sound library and authoring.** More clips (loops and one-shots: hammer, anvil, bellows, crackle, wind, water, crowd,
     footsteps) with licences in `CREDITS.txt`, tags so the AI can suggest them, the editors for sets / actions / items get a
     "sounds" field, and the story AI inventory lists which sets and actions already carry sound. Sound rows join the audio
     stage hash (rows the part uses only), so unrelated edits never remix.

## Status (end of session 1, 2026-12-03) and where to pick up

Everything below is coded and committed, and the Test Lab series (library/database/storage/test-lab, world `test-world`) exercises it. The user
has confirmed bird's-eye with banners and `@go ... map` work in the browser; the rest (walking `@go`, routes, landmarks) is only test-checked.

- Phase 0, 1, 2 (aerial over the whole map), 3a (routes drawn), 3b (`@go`) done.
- **Bird's-eye over a world** (`@cam wide ascend on world`): neighbours' sets give way to a banner at every place (gold rod, red swallow-tail
  cloth, gold name plate above it with the set's name; `world.js banner / plateTexture`, sized to the closest two places; shown by
  `main.js placeMarkers`). Fog fades the far land fully into ground colour; the top pose looks 78 degrees down; landmarks stand on the ground.
- **`@go <place> [via <route>]`**: a walking travel shot (map slides and turns along the route: `worldlayout.goPath / goPose`,
  `Travel.go`). **`... map`**: a sky hop (`hopLine / hopBox`, `hop.js`, `Shot.hop`): climbs, banners on the two places only, a red 6 px
  zigzag-and-curve navigation line drawn start to end. Check: place and route exist, next line should be `@set <place>`.
- Full render (web) now stops at the stills for approval.

**3c (herds) done, test-checked only:** a `@herd` in a walking `@go` shot walks in place in its rows beside the cast (`herd_extras march`); crowd and `@mob` are still dropped there (static poses would seem to keep pace; they need walking frames). Was: herds and mobs travelling with the cast (`@herd` / `@mob` in a `@go` shot: they walk the route too instead of vanishing; today
travel shots drop the standing crowd), then **3d** camera polish for walks (a follow camera that leads into bends, arrival settle, optional
`@go ... map` descend instead of the cut) and the sky card swinging with the map (hidden during walks today). Then phases 4 (scale), 5
(authoring), 6 (living sound).

**3d (sky part) done, untested in the browser:** walking `@go` keeps the sky card and clouds fixed in view (`pinFar`) instead of hiding them; the rest of 3d is done too, untested in the browser: the heading looks 18 units ahead (the map turns into bends early), the walk eases to a stop over the last 3 units (`goPose` SETTLE; the legs lag a little), and `@go ... map` settles over the last tenth into the destination's own framing (`hopOf.arrive`) instead of cutting.

**Phase 4, formations from the sky, done, untested in the browser:** `@go <place> map army N` draws a column of blue squads (instanced, at most 400; `hop.js hopArmy`, `worldlayout.armyCells`) marching along the red line. Height weather, done (untested in the browser): the fog weather's drift plane fades out between 6 and 20 units of camera height (it is a wall, it hung in the air from above); rain and snow stay a screen overlay. Open in phase 4: far places as silhouettes (only if big worlds render slowly), and armies that stand still or fight on the map (no directive yet).

**Phase 5a, map editor, done (typecheck + vitest; untested in the browser):** Library > Worlds (`/worlds`, `/worlds/:id`): list with a map thumbnail per world; editor with places (set by name, x, z, heading), routes (from / to / surface / width / bends) and landmarks (JSON), and a live top-down map (`WorldMap.vue`, `lib/worlds.ts`). **Phase 5b, done (typecheck + vitest; untested in the browser):** places and landmarks drag on the editor's map (whole units, view held still while dragging); landmarks have a form (shape, x y z, sizes by shape, colour) instead of JSON; Worlds page has Copy World Builder guide (`builderGuide` kind `world`, spec in `lib/worldPrompt.ts`, lists the usable sets) and Paste from AI (`importWorld`); the guide's example is checked against the server schema. Phase 5 left for later: capability manifest entries.

**Phase 6a + 6b done (pipeline, test-checked):** `CustomSet.ambience = [{sound, volume}]` loops under the voice for each run of shots on that set, faded 0.75 s, beds of neighbouring sets overlap so they crossfade (`sfx.ambience_clips`); `CustomAction.sounds = [{at, sound, volume}]` plays one cue per pass of the action in every shot that plays it, counted from the shot's start (`sfx.action_clips`, one cue shared by all actors, at most 150). Both join the audio stage's hash only for the sets / actions the part uses (`audio.extra_inputs`; a part with none hashes as before). The set editor (Sounds: ambience) and the action editor (Sounds) have the fields now (`SoundRows.vue`; typecheck only, untested in the browser). **6c done (test-checked, engine untested in the browser):** `WorldObject.sounds = [{sound, volume, when, every, burst}]`: no `every` = a bed looped while the item is in one of its states; `every` = a cue every N seconds from each shot's start while it is, and `burst` (sparks / hit / smoke / fire / explode) throws that effect from the item on the same frame (audio `sfx.item_clips`, engine `drawFx`; both count cues from the shot's start). Card items are authored as JSON (Paste from AI; the item builder guide teaches `sounds`), the item editor has no card form. An action's cue throwing an effect from the actor is not built. **6d done (test-checked, untested by ear):** in a part whose shots film a place of a world with more than one place and any ambience, `worldmix.py` mixes every place's ambience by the camera's distance (gain 1 / (1 + (d / 60)^2); camera model: ground = 8 in front of the filmed place, bird's-eye climb / `@go ... map` hop = up to 2.5 x the map's half-size over its centre, a walking `@go` slides toward the next place) and `World.high_ambience` (wind) grows with altitude; envelopes are smoothed over 0.4 s so cuts crossfade, baked into temp WAVs (`sfx.world_clips`) so the voice ducking still applies; the world row joins the audio hash only then. The world editor has a Sounds: wind field. A world of one place or with no ambience mixes as before. The camera model is rough (straight-line walks, fixed top height, ascend progress eased like cameraProgress without its hold tail): tune `HEAR` / `TOP_K` by ear. Open: 6e library clips (need audio files). The story AI inventory (Copy library list) now shows each set's ambience, which custom actions make their own sound (so the AI skips a duplicate @sfx) and each world's routes for `@go ... via`.

**Known gaps:** `@go` needs the world and route in the
library at render time (engine falls back to a plain travel shot if missing); per-chunk render caching deferred; `@world` directive does not
exist (a set that is a place of a world is drawn with its neighbours automatically).

## Risks

- Stage clearance (`z + depth/2 <= -1.1`) and `@mob` / `@herd` assume the fixed stage: per-place rules needed.
- Cards are flat: fine at ground level, wrong from above until phase 4.
- Do not edit api/pipeline while jobs run; no full test runs (laptop); web UI changes are tested by the user.

- Fix: in a walking `@go` shot the shot's @items now ride the map (`mapPose` in engine/page/main.js `itemPlace`), so a World Item stays on the ground while the map slides past the cast; sky-layer items stay put.
