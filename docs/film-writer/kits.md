# Film kits: what to use for what

A **kit** is a ready-made piece of the 3D world: a **stage** (a whole scene: sky, light, ground), a **prop** (something you place in it) or a **label** (text that faces the camera). Pick from this list only. Each kit has **args** (how it is built, written in the prop's `"args"`; a stage's options go beside `"use"`) and **animate** names (what you may change during the shot, written in `"drive"`). The full list with every argument is at the end of this guide (live from the catalog).

## Which kit for which need
| Need | Kit |
|---|---|
| a hill at night or dusk, stars, grass | `night` (stage; `top` `mid` `bot` are the sky colours: dusk `#7a3a6a`..`#ffa070`, deep night `#070a1c`) |
| a dark backdrop for diagrams, counters, close-ups (optional glossy floor) | `studio` (stage) |
| a kitchen with a counter at y 0.95 (a microwave sits on it) | `kitchen` (stage) |
| bright open grass and sun | `dayMeadow` (stage) |
| farmland from above at dusk | `farmDusk` (stage; the farm can be driven: `ref: "farmland"`) |
| a planet in space, or a person in the dark with a planet behind | `space` (stage; its planet is driven with `ref: "planet"`) |
| a planet ringed by satellites, signals lost | `orbitWorld` (stage) |
| a storm: dark sky, rain, lightning strikes | `stormWorld` (stage; list the strikes in `strikes`) |
| a sea seen from just above, boiling | `boilingSea` (stage; animate `heat`) |
| clouds cooking red | `cookingClouds` (stage) |
| a transmitter, mast, tower | `mast` (blinking light), `pylon`, `dish`, `satellite` |
| a signal, pulse, shockwave, connection | `waveRings` (expanding rings from a point), `beams` (columns of light from the sky), `waveRibbon` (a glowing wave) |
| the wifi / signal symbol | `wifi` (animate `level` 0-3), `signalBars` (animate `level` 0-5) |
| light stretching into radio (the spectrum) | `waveRibbon` + `spectrumBar`; a field of waves in the sky: `skyBands` |
| musical notes floating | `notes` |
| a house, a car, a tree, a street lamp, a building | `house`, `car`, `tree`, `lamp`, `building` |
| a bank, an airliner, a runway, a stock ticker | `bank`, `airliner`, `runway`, `tickerBoard` |
| a microwave oven with a spinning plate and timer | `microwave` (attach point `plate`; put a `pizza` or a `planet` on it) |
| a glass of water that heats and bubbles | `waterGlass` |
| a patch of ground that gets hot (a square metre) | `squareMetre` |
| a planet that can burn or glow | `planet` (animate `burn` 0-1, `glow`, `spin`, `halo`, `lights`) |
| lightning, sparks, fire, rain | `bolt`, `sparks`, `fire`, `rain` |
| a glow sprite (a sun, a backlight) | `glow` (animate `opacity`) |
| molecules of air splitting | `air` (animate `split` 0-1) |
| a phone with a battery or signal | `phone` |
| farmland that greens | `farmland` |
| a text label, name, counter, timer, status word | `tag` (a label: always faces the camera) |
| a plain block, a floor, a round table top | `box`, `plane` (can be an asphalt/grass/pave texture), `disc` |
| a courtroom with a judge's bench, flags and a seal | `courtroom` (stage; the judge stands at `[0, 0.5, -5.2]` behind the bench) |
| a judge's gavel that can lift and bang | `gavel` (animate `lift`, `hit`) |
| the Moon as a character with a face and moods | `moonFace` (animate `mood`, `look`, `talk`) |
| the Moon's surface, bootprints, Earth in the sky | `lunar` (stage; `prints`, `rocks`, `earth`) |
| a flag on the Moon that can fall over | `flag` (animate `fall`, `shake`) |
| a lunar lander that can lift off | `lander` (animate `lift`, `flame`) |

## Choosing well
- **Stage first.** It sets mood for the whole shot; change it at big turns of the story (a calm hill, then a dark kitchen, then space).
- **One hero.** One large clearly readable prop per shot beats five small ones. Add a few cheap background props (masts, houses, a distant planet) for depth.
- **Colour as meaning.** Keep one colour per idea for the whole film (e.g. cyan = signal, orange = heat, green = ok, red = failure/no signal, yellow = labels). The same kit in the same colour every time teaches the viewer.
- **Animate with intent.** Switch things on at the word that names them (`"on"` keys), count numbers up while the narrator says them, and let the biggest change land on the last second of the shot.
- **No fitting kit?** Do not fake it with the wrong kit. Say what is missing; a developer can add it (`film-kit-dev`).

## The catalog (live)
