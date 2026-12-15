# Film guide: making a film part

You are helping make a **film**: a short vertical (9:16) video drawn in 3D from a narration. Flat paper-doll characters stand in a real 3D world (sky, ground, props, camera moves, glow, bloom). It is used for explainers and "What if..." stories where every sentence needs its own picture. A film is built from **kits** (ready-made stages, props, labels) arranged by a plain JSON file, `shots.json`: nobody writes code, and you must not invent kits or write code either.

Guides, one per job (ask for the one you need):
- `film` (this one): what a film is, the workflow, how to write the narration.
- `film-shots`: the `shots.json` format, with recipes, 9:16 composition rules and fixes for the checker's messages.
- `film-kits`: which kit to use for what, then the live catalog with every kit's arguments.
- `film-sound`: the sound design: ambience, hits, risers, music, with the live sound list.
- `film-review`: judging the stills and the final, and what to change.
- `film-kit-dev`: for a developer (or coding AI) adding a NEW kit to the engine.

## The workflow in the app
1. A series and a part exist; the part's **engine** is set to **Film** (toggle in the part header).
2. The narration is **recorded** (or imported). The film follows the recorded voice, so the words must be final first.
3. **Film tab**: write `shots.json` (by hand in the tab, or "Draft with AI": paste the prompt into an AI, paste its film back). The checker marks every mistake per shot.
4. **Run next** does the Shots step (the voice is slowed a little and given a pause after each sentence, the cast art is keyed), then the Film tab can **draw a still** of any shot.
5. Look at stills, fix, repeat (see `film-review`). Approve the stills.
6. Render (about 30 minutes at 1080x1920), Audio (the mix), Finish (captions, final.mp4, QA). Approve the final.

## Writing the narration for a film
The film cuts on sentences, so **a sentence is a shot (or a few)**. Write for the eye:
- One idea per sentence, one picture per idea. Concrete nouns and numbers ("a microwave oven is only one thousand watts"), not abstractions.
- Every sentence ends with `.` `?` or `!`. Commas never cut. A sentence of 5-25 words (2-8 seconds spoken) works; a longer one is fine if it can be several shots ("Banks, power grids and phone towers all keep their clocks by it." = three cuts and a wide shot).
- Short punchy sentences make fast cuts: ("The sea boils." "The clouds cook.") One word of build-up each, then a bigger image.
- "What if you had a power..." structure (superpower What-if series only; other stories, e.g. comedy skits, use their own shape): **Ask** (the question, on screen in the first 2-3 s) ~10%, **Dull** (small everyday uses of the power, warm and a little comic) ~25-30%, **Turn** (one fixed line, below), **What more** (each use bigger and stranger, with the real science and its numbers, ending in catastrophe or a twist) ~60%. Every part of a series ends the same way if the series has a fixed ending.
  - The **turn line** is always "You are barely scratching the potential of your power." (a short sentence of its own, right after the dull uses). It is the cut from small to big: change the set-up and the music on it.
  - The **ending** of superpower What-if parts destroys the whole planet, shown as cartoon escalation; say plainly in the narration or caption what is stretched. Keep the science honest (name the real number, e.g. Earth's binding energy 2.2 x 10^32 J = the Sun's output for a week).
  - Last line starts with `!!` in story.md (the sting): "The planet is gone. But <small funny callback to the dull part>."
  - A part where "you" becomes someone (a character or creature) gets its own cast member in costume; the series' own `you`/`friend` art is not changed, so earlier parts keep their approval.
- Get the science right: numbers, scales and mechanisms must be true. Where the narration simplifies, the picture must not contradict it.
- Do not change words once the voice is recorded. A changed word means re-recording.

## How to direct (your job when drafting a film)
1. Read the script sentence by sentence; write one line per sentence: *what is the picture?*
2. Choose the **stage** (the world): night hill, studio (dark backdrop for diagrams and counters), kitchen, meadow, farm at dusk, space, orbit, sea... (`film-kits`).
3. Put the **hero prop** in: the thing the sentence is about, big and readable (a microwave, a dish, a glass of water, a planet).
4. Place the **cast**: the protagonist reacting (pose, face), small next to the prop. Use the series cast ids only.
5. Move the **camera**: never still (push in on a face, crane up to reveal, orbit a planet).
6. Add a **label or counter** (the `tag` kit) when a number or a name matters.
7. Pick **sounds** (`film-sound`).
8. Check, draw stills, look, fix (`film-review`).

Vary the set-ups: a new stage or a clearly different framing at most cuts; the same set-up repeated reads as a slideshow. Build to the biggest image on the last beat.

## Rules that never bend
- Only kits, stages, arguments, animate names, cast ids and sound ids that the catalog and the series list. If nothing fits, use the closest kit and say what is missing; a developer adds kits (`film-kit-dev`).
- A film frame is a pure function of time: everything is data, nothing random unless seeded (`repeat` with a `seed`).
- You never approve stills or the final. The writer does.
- Say honestly what is weak (an empty background, a label too close to the captions, a prop out of frame). Do not call a film finished from the JSON alone: it is judged on stills.
