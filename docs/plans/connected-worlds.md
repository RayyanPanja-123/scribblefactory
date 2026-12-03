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

## Phases (each one ships on its own)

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
3. **Real travel.** `@go` replaces the scroll trick between places (scroll stays for running in place); actors, herds
   and mobs move along the route, camera tracks. Touches the travel code in world.js and storycheck. Large.
4. **Scale.** Far places as silhouettes / instanced copies (copy the `@mob` instancing), top-down markers and
   formations so an army reads from the sky, weather and fog suited to height. Medium.
5. **Authoring.** Map editor page in the web app (tags, not ids), Gemini generator from a text description, capability
   manifest entries so stories can be written without Claude Code. Large.

## Risks

- Stage clearance (`z + depth/2 <= -1.1`) and `@mob` / `@herd` assume the fixed stage: per-place rules needed.
- Cards are flat: fine at ground level, wrong from above until phase 4.
- Do not edit api/pipeline while jobs run; no full test runs (laptop); web UI changes are tested by the user.
