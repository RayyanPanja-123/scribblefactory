# Film kits (generated)

Generated from `film/catalog/kits.json` by `node film/tools/catalog.mjs doc`; do not edit by hand. `node film/tools/catalog.mjs check` builds every `lib` entry in a real page, so the signatures below are tested, not copied. See [film-format.md](film-format.md) for how a film uses them.

## Props

### waveRings
Expanding ring pulses from a point (a transmitter, a connection, a shockwave).

- tags: signal, transmit, radio, pulse
- build: `waveRings({ col = "#8fd0ff", n = 5, speed = 0.9, maxR = 5, w = 0.06, normal = [0,0,1] })` from `lib/kits.js`
- drive: `.at` (t, pos = [0,0,0], on = 1 [0..1])
- used in: what-if/part-02

### waveRibbon
A glowing sine wave along x; wavelength, height, phase, colour and a rainbow blend are all drivable (light stretching into radio).

- tags: wave, light, radio, spectrum
- build: `waveRibbon({ len = 14, seg = 320 })` from `lib/kits.js`
- drive: `.set` { lam = 1, amp = 0.8, ph = 0, col = "#ffffff", rb = 0 [0..1], fade = 1 [0..1] }
- used in: what-if/part-02

### beams
n columns of moving light from the sky to the ground (a beam attack, a signal landing).

- tags: energy, sky, ground, light
- build: `beams(n = 6, { col = "#ffa030", h = 60, r = 0.5, spread = [10,10], seed = 5, y0 = 0, speed = 5 })` from `lib/kits.js`
- drive: `.at` (t, on = 1 [0..1])
- used in: what-if/part-02

### squareMetre
A 1 m x 1 m patch of ground with corner brackets; heat shifts it from pale sun to white-hot red.

- tags: heat, ground, scale, energy
- build: `squareMetre(s = 1.6)` from `lib/kits.js`
- drive: `.set` { heat = 0 [0..1], on = 1 [0..1] }
- used in: what-if/part-02

### wifi
The wifi symbol (three arcs and a dot) that lights up level by level. Face it to the camera.

- tags: signal, wifi, icon
- build: `wifi(col = "#6ad4ff", s = 1)` from `lib/kits.js`
- drive: `.set` (level = 3 [0..3], glow = 1 [0..1])
- billboard: faces the camera
- used in: what-if/part-02

### notes
Music notes rising from a point.

- tags: music, sound, radio
- build: `notes(n = 14, { col = "#ffe14a", rise = 3, spread = 0.9, seed = 3, size = 0.5 })` from `lib/kits.js`
- drive: `.at` (t, pos = [0,0,0], on = 1 [0..1])
- used in: what-if/part-02

### satellite
A satellite: gold body, two solar wings, a small dish.

- tags: space, orbit, signal
- build: `satellite(s = 1)` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### dish
A parabolic dish on a pole; aim it at the sky.

- tags: radio, antenna, signal
- build: `dish(r = 2)` from `lib/kits.js`
- drive: `.aim` (pitch = 0, yaw = 0)
- used in: what-if/part-02

### mast
A cell tower: tapered mast, three sector panels, a blinking red light.

- tags: radio, tower, signal
- build: `mast(h = 10)` from `lib/kits.js`
- drive: `.blink` (t)
- used in: what-if/part-02

### pylon
A transmission pylon with cross arms. `userData.tips` lists wire attachment points [x, y].

- tags: power, grid, tower
- build: `pylon(h = 9)` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-01, what-if/part-02

### bank
A bank: steps, six columns, pediment and a BANK sign.

- tags: money, building, institution
- build: `bank()` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### airliner
A simple airliner pointing along +x.

- tags: plane, transport, air
- build: `airliner(s = 1)` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### tickerBoard
A board of flickering currency rows that can freeze into NO TIME SIGNAL (not a bar chart).

- tags: money, market, screen, freeze
- build: `tickerBoard(w = 5, h = 3, seed = 4)` from `lib/kits.js`
- drive: `.set` (t, frozen = 0 [0..1])
- used in: what-if/part-02

### microwave
A microwave oven you can look into. `userData.plate` is a Group on the turntable: attach food (or a planet) to it.

- tags: kitchen, heat, radio, appliance
- build: `microwave(s = 1)` from `lib/kits.js`
- drive: `.set` { glow = 0 [0..1], spin = 0, text = "0:00" }
- attach points: plate
- used in: what-if/part-02

### pizza
A plate with a pizza on it (food for the microwave).

- tags: food, kitchen
- build: `pizza(r = 0.5)` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### waterGlass
A glass of water that heats: bubbles, steam, colour.

- tags: heat, water, kitchen
- build: `waterGlass(h = 1.1, r = 0.45)` from `lib/kits.js`
- drive: `.at` (t, heat = 0 [0..1])
- used in: what-if/part-02

### bolt
A lightning bolt from a to b: white core, additive glow, branches. Fade it with the `strike` envelope.

- tags: lightning, energy, strike
- build: `bolt(a = [0,8,0], b = [0,0,0], { seed = 1, w = 0.04, branches = 5, glow = "#9cc8ff", seg = 16, amp = 0.07 })` from `lib/fx.js`
- drive: `.set` (k = 1 [0..1])
- used in: what-if/part-01

### glow
A soft additive glow sprite (sun, impact flash, screen glow). Driven through the generic `opacity` and `scale`.

- tags: light, bloom, flash
- build: `glow(col = "#fff0b0", s = 2, pos = [0,0,0], op = 1)` from `lib/fx.js`
- drive: generic: opacity, scale
- billboard: faces the camera
- used in: what-if/part-01, what-if/part-02

### sparks
A spark burst from a point at time t0: particles fly out under gravity and fade.

- tags: impact, burst, particles
- build: `sparks(n = 120, { col = "#ffd36a", size = 0.06, speed = 4, gravity = 6, seed = 7, life = 1.1 })` from `lib/fx.js`
- drive: `.at` (t, t0 = 0, origin = [0,0,0])
- used in: what-if/part-01

### fire
A flame with smoke: additive sprites rising and shrinking.

- tags: fire, burn, smoke
- build: `fire(n = 22, { w = 0.5, h = 1.2, seed = 3, hot = "#ffd070", cool = "#ff4a10", smoke = true })` from `lib/fx.js`
- drive: `.at` (t, k = 1 [0..1])
- used in: what-if/part-01

### rain
Rain streaks in a box that follows a centre point.

- tags: weather, storm
- build: `rain(n = 700, box = [30,18,20], { speed = 22, col = "#bfd8ff", op = 0.5, slant = 0.15 })` from `lib/fx.js`
- drive: `.at` (t, center = [0,0,0])
- used in: what-if/part-01

### planet
Earth that can burn (green -> charred, lava glow, red rim), with city lights and optional stars.

- tags: earth, planet, space, burn, disaster
- build: `planet(R = 6, { sun = [1,0.35,0.7], stars = true })` from `lib/planet.js`
- drive: `.set` { burn = 0 [0..1], glow = 0 [0..2], lights = 0 [0..2], spin = 0, halo [0..1] }
- used in: what-if/part-01, what-if/part-02

### farmland
Farmland seen from the air: patchwork fields with rows, roads, barns, silos, trees; crops can green. Adds itself to the scene.

- tags: farm, crops, food, aerial
- build: `farmland(scene, { seed = 4, size = 120, cells = 7, grown = 1 [0..1] })` from `lib/farm.js`
- drive: `.grow` (k = 1 [0..1.1])
- used in: what-if/part-01, what-if/part-02

### air
A box of N2 (blue) and O2 (red) molecules; `split` breaks every N2 and bonds each N to an O.

- tags: atoms, molecules, chemistry, nitrogen, oxygen
- build: `air(n = 220, box = [10,7,8], { seed = 3, r = 0.13, bond = 0.17 })` from `lib/atoms.js`
- drive: `.at` (t, split = 0 [0..1])
- used in: what-if/part-01

### phone
A phone whose screen shows a battery percentage.

- tags: phone, battery, device
- build: `phone(h = 0.5)` from `lib/props.js`
- drive: `.set` (pct = 100 [0..100], charging = false)
- used in: what-if/part-01

### car
A toy-like car (body, glass, wheels).

- tags: vehicle, road, street
- build: `car(col = "#d9534f", { glass = "#9fd0ee" })` from `lib/env.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### tree
A low-poly tree.

- tags: nature, plant, scenery
- build: `tree(seed = 1, h = 4)` from `lib/env.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-01

### lamp
A street lamp.

- tags: street, light, scenery
- build: `lamp(h = 4.5)` from `lib/env.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-01

### building
A building with a painted facade and windows.

- tags: city, architecture, scenery
- build: `building(w = 4, h = 8, d = 4, seed = 1, { roof = "flat" })` from `lib/env.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-01

### box
A plain block. enough for fences, counters, bars.

- tags: primitive, block, fence, wall, table
- build: `box({ size = [1,1,1], color = "#888888", roughness = 1, metalness = 0, emissive, shadow = false })` from `lib/prims.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### plane
A flat rectangle, lying (floor) or standing (wall). Built into the composer.

- tags: primitive, floor, wall, road
- build: `plane({ size = [10,10], color = "#888888", roughness = 1, metalness = 0, lying = true, texture, shadow = false })` from `lib/prims.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### disc
A flat disc (a round table top, a circular floor). Built into the composer.

- tags: primitive, table, floor
- build: `disc({ radius = 1, color = "#888888", roughness = 1, metalness = 0, shadow = false })` from `lib/prims.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### house
A small house with a lit window and a door.

- tags: building, home, neighbour
- build: `house(col = "#c9704a", w = 3, h = 2.2, d = 2.6)` from `lib/kits.js`
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### spectrumBar
A labelled electromagnetic-spectrum ruler (light ... radio) with a marker that slides along it.

- tags: spectrum, light, radio, diagram
- build: `spectrumBar()` from `lib/kits.js`
- drive: `.set` (k = 0 [0..1])
- used in: what-if/part-02

### skyBands
A field of 12 wave ribbons across the sky that all swing to point at one spot (a hand).

- tags: signals, sky, control, radio
- build: `skyBands({ n = 12, seed = 8, target = [0.5,0.95,0.1], len = 22 })` from `lib/kits.js`
- drive: `.set` (k = 0 [0..1], t)
- used in: what-if/part-02

### runway
A long runway with centre dashes and a line of approach lights.

- tags: airport, plane, landing
- build: `runway()` from `lib/kits.js`
- drive: `.set` (t, lights = 3 [0..8])
- used in: what-if/part-02

### signalBars
Five mobile signal bars that light up one by one.

- tags: signal, phone, icon
- build: `signalBars()` from `lib/kits.js`
- drive: `.set` (level = 5 [0..5])
- used in: what-if/part-02

### moonFace
A cartoon Moon with a face (it faces +z). Drive `mood` (neutral, glare, smile, smug, sad, surprised; needs "ease": "step"), `look` (-1..1, where the eyes point) and `talk` (0..1, mouth open on neutral/glare).

- tags: moon, face, character, space
- build: `moonFace(R = 3, { seed = 4, glow = 0.5 })` from `lib/court.js`
- drive: `.set` { mood = "neutral", look = 0 [-1..1], talk = 0 [0..1] }
- used in: moon-court/part-01

### flag
A flag on a pole with a top bar (it stays out on the Moon), base at the origin. Drive `fall` 0..1 to tip it over towards +x; `shake` wobbles it.

- tags: flag, moon, apollo
- build: `flag(h = 2.4, { w = 1.6 })` from `lib/court.js`
- drive: `.set` { fall = 0 [0..1], shake = 0 }
- used in: moon-court/part-01

### lander
A gold-foil lunar lander with four legs and a ladder. Drive `lift` (metres the top half has risen) and `flame` 0..1 (the engine plume) to make it leave.

- tags: moon, apollo, spacecraft
- build: `lander(s = 1)` from `lib/court.js`
- drive: `.set` { lift = 0, flame = 0 [0..1] }
- used in: moon-court/part-01

### gavel
A judge's gavel on its sound block, block at the origin. Drive `lift` 0..1 (raises the hammer) and `hit` 0..1 (a flash on the block).

- tags: court, judge, law
- build: `gavel(s = 1)` from `lib/court.js`
- drive: `.set` { lift = 0 [0..1], hit = 0 [0..1] }
- used in: moon-court/part-01

## Stages

### boilingSea
A whole stage: a sea seen from just above the water under a red sky; waves, bubbles and steam. Heat drives the colour.

- tags: planet, ocean, heat, disaster
- build: `boilingSea(S, { size = 320 })` from `lib/kits.js` (returns a world: { scene, update })
- drive: `.update` (t, heat = 0 [0..1])
- used in: what-if/part-02

### night
A hill at dusk or night: gradient sky, stars, cool key light, grass.

- tags: outdoor, night, dusk, hill
- build: `night(S, { top = "#070a1c", mid = "#1c2250", bot = "#4a3a6a", fog = "#1c2250", tint = 6978200, sunI = 0.9, hemiI = 0.75, fogNear = 25 })` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### studio
A dark backdrop with a glossy floor and a soft key light, for diagrams, counters and close props. (Written inline five times in part 2: s05, s06, s10c, s16, s20.)

- tags: dark, diagram, indoor, floor
- build: `studio(S, { bg = "#0a0820", envInt = 0.3, sun = [-3,6,8], sunCol = 16777215, sunI = 1, sky = 6974120, ground = 1052700, hemiI = 0.6, shadow = 6, fog, floor })` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### kitchen
A kitchen wall, floor and counter for the microwave shots.

- tags: indoor, kitchen, counter
- build: `kitchen(S, { sunI = 1.6 })` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### dayMeadow
Open grass under a bright sky and strong sun (the square-metre shots).

- tags: outdoor, day, sun, grass
- build: `dayMeadow(S, { groundTint = 16777215 })` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### farmDusk
Farmland under a dusk sky with a low sun.

- tags: outdoor, farm, dusk, aerial
- build: `farmDusk(S)` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-02

### space
A black scene with stars for planet shots, or a person standing in the dark with the planet behind them.

- tags: space, planet, dark
- build: `space(S, { bg, envInt = 0, fog, planet, pointLights = [] })` from `lib/stages.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: what-if/part-01, what-if/part-02

### stormWorld
A storm: dark sky and clouds, rain, lit ground, scripted strikes that flash the whole scene. Returns {scene, update(lt, center)}.

- tags: storm, rain, lightning, outdoor
- build: `stormWorld(S, { ground = "grass", strikes = [], rainN = 700, hemi = 0.55, fog = "#2b3447", far = 140, groundTint = "#8a96a8" })` from `lib/worlds.js` (returns a world: { scene, update })
- drive: `.update` (lt, center = [0,0,0])
- used in: what-if/part-01

### orbitWorld
The planet with 11 satellites on orbit, each sending a time pulse down, with a clock readout. `off` 0..1 kills the signals.

- tags: space, satellites, orbit, planet, signal
- build: `orbitWorld(S, { off, wrong = false })` from `lib/stages.js` (returns a world: { scene, update })
- drive: `.update` (lt, t)
- used in: what-if/part-02

### cookingClouds
A whole stage: a red sky of clouds that turn from white to orange-red as they cook, with beams from below.

- tags: clouds, weather, heat, disaster
- build: `cookingClouds(S)` from `lib/stages.js` (returns a world: { scene, update })
- drive: `.update` (t, u = 0.5)
- used in: what-if/part-02

### courtroom
A wood-panelled courtroom: a raised judge's bench with front panels, a gold seal and two flags on the back wall. The judge stands at [0, 0.5, -5.2] behind the bench ledge; the camera looks towards -z.

- tags: court, judge, law, indoor
- build: `courtroom(S, { wall = "#6b4a30", floor = "#4a3222", gold = "#d9b04a", flags = true, lamp = 1 })` from `lib/court.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: moon-court/part-01

### lunar
The Moon's surface: grey dust, black sky with stars, Earth hanging low, a hard low sun, hills at the horizon. `prints` lays bootprints along a line (two feet); `rocks` scatters stones. Ground is y = 0.

- tags: moon, space, surface, outdoor
- build: `lunar(S, { ground = "#ffffff", sunI = 3, earth, prints, rocks = 24, hills = true, seed = 6 })` from `lib/court.js` (returns a world: { scene, update })
- drive: not animated (move it with at / rot / scale)
- used in: moon-court/part-01

## Labels

### tag
A text label that always faces the camera; the text and colour change per frame (counters, names, status words). Film format: kit `tag`.

- tags: text, label, counter
- build: `tag(S, scene, w = 3, h = 0.8, { size = 96, fill = "#ffffff", stroke = "#10131c", bg = null })` from `lib/kits.js`
- drive: `.set` (text = "TEXT", color = "#ffffff")
- billboard: faces the camera
- used in: what-if/part-01, what-if/part-02

## Helpers

### climb
A value that climbs from v0 to v1 between two local times (the Value type `count` in the film format wraps it).

- tags: counter, number
- used in: what-if/part-02

