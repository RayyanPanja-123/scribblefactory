# Changelog

## Unreleased
- Studio redesign (docs/studio-redesign-handoff): persistent sidebar (Studio / Library / Publish / System, theme switch Light / Dark / System), top bar (breadcrumb, job pill with live state, bell drawer), Ctrl K Jump to, handoff palette and flat cards on every page, one page header with inline search, list rail + editor pane for Props, Creatures, Actions, Voices, Worlds, World items, Characters, Wardrobe and Sets (selection in the URL), new Overview, Series and Part headers, confirm before approving the voice. The radial wheel and the right-click menu are gone. Not built (need new data): per-shot Stills review, per-line recording states, Final checklist and Redo-from, Story check side panel.
- Film AI guides (`docs/film-writer/`): `film` (what a film is, workflow, writing narration for the eye, how to direct), `film-shots` (the shots.json format, camera recipes, 9:16 composition, cast poses, a full example shot, what the checker's messages mean), `film-kits` (which kit for which need, colour/animation advice, plus the live catalog), `film-sound` (sound design rules and the audio ops, plus the live sound list), `film-review` (judging stills, fix recipes), `film-kit-dev` (for a developer adding a kit). Served at `/api/ai/guide?topic=film…` and by the MCP `get_story_guide`; a "Copy film guides" button on the Film tab. The Draft prompt now takes its format rules from `film-shots` (one source).
- Film authoring, phase 7: **Draft with AI** on the Film tab. The app writes a prompt (the script with sentence lengths, the series cast, the kit catalog, the film format, two example shots); you give it to any AI and paste the reply; the pipeline's own checker judges the draft without saving it, a bad one comes with a fix request to paste back, a good one fills the editor for you to look at. New: `GET /film/prompt`, `POST /film/check`, `FilmDraft.vue`; `spec.mjs check <film> <file>`; `sync_config(require_film=False)`.
- Film authoring, phase 6: a **Film** tab on parts that use the film engine. It lists the shots (one per sentence to start), and edits the selected shot's stage, props (any catalog kit, its arguments, position, parent), cast and pose, camera, look and sounds; the server's checker marks what is wrong per shot, and "Draw a still" renders the middle of the shot. Saves `film/<series>/<part>/shots.json`; refused after the final is approved, or over a hand-written `shots.js`. New: `api/film_routes.py`, `FilmEditor.vue`; `spec.mjs` can check before the voice is retimed and answers `at <film> <shot>` for the still.
- Film authoring, phase 5: the film stages accept a data film. A film part with `film/<series>/<part>/shots.json` gets the `shots.js` stub written, `spec.mjs check` runs in the `shots` stage (a bad file fails there, not after a render), and the `audio` stage mixes its audio list with `audio_spec.py`. Having both `shots.json` and a hand-written `shots.js` is an error.
- Film authoring, phase 4: a film can now be a `shots.json` (`film/lib/compose.js` builds it, `film/lib/spec.js` validates it, `node film/tools/spec.mjs check <film>`, `film/tools/audio_spec.py` mixes it; `retime.py` also writes `_work/anchors.json`). `film/what-if/part-02-spec/` is What if part 2 in the new format: identical sound, picture within a few levels of the hand-written film. Not wired into the pipeline yet.
- Film authoring, phase 3: the stages, props and primitives that What if part 2 wrote inline now live in `film/lib` (`stages.js`: night, studio, kitchen, dayMeadow, farmDusk, space, orbitWorld, cookingClouds; `prims.js`: box, plane, disc; `kits.js`: house, spectrumBar, skyBands, runway, signalBars) and are catalogued; part 2's `shots.js` uses them and its 79 sampled stills are pixel-identical to before.
- Film authoring, phase 1-2 (docs only plus a checker, no engine change): `film/catalog/kits.json` describes every reusable film kit as data and `node film/tools/catalog.mjs check` builds each one in a real page (and fails on a catalog drift); `docs/film-kits.md` is generated from it; `docs/film-format.md` specifies a film as `shots.json` (anchors to sentences/words, animated values, kits, cast, camera, audio), checked against all 22 shots of What if part 2; plan in `docs/plans/film-authoring.md`.
- A part chooses its engine (`engine: stick | film`, default stick and left out of part.json): Stick | Film toggle in the part header, `PUT .../parts/<part>/engine`, `set-engine`. For a film part the same job steps run the film engine (retime + cast keying, smoke frame, stills sheet, parallel resumable render, the film's audio.py, captions + encode + QA); see docs/film-engine.md. Changing a part's engine starts its shots/validate/render/audio/finish stages and the stills approval over (refused while the final is approved: reopen first). What if / part 01 was switched to film by hand: its stage records now say done (its frames, mix and final.mp4 exist; the final is untouched) and it got a qa.json measured from the existing video.
- Film engine (`film/`, docs/film-engine.md): a second, per-story Three.js engine for bespoke films (own 3D scene and continuous camera per beat, planets, atoms, storms, post FX), with stills/contact-sheet/render CLI, library-SFX audio builder and ASS captions. First film: What if / part 01 (lightning). The app's pipeline is untouched; the finished mp4 goes through the existing export endpoint.
- The closing "Follow for more" end screen is gone: shots no longer write an `end_card` (old story.json files that have one still render it), `END_SCREEN_S` is 0. The runtime range is now 35 to 45 s (a golden range, not a must; the length warning and the package word window follow it).
- Hero kits (engine/page/hero/kits, reusable parameterised hero modules): `void-lattice` (black void of instanced atoms/molecules: a wall to push against, a cloud or a shell round the head; legend labels, push ring at the hand, a light rim so the cast card reads in the dark) and its `statue-field` variant (grey crowd under one warm light). A part uses one with a one-line `hero/<name>.js` wrapper. `wave` (a procedural giant wave over a city avenue or open sea: curl, foam, speed, instanced spray, the cast member on the crest, street-to-crest camera crane). `macro-catch` (extreme close-up of a bullet / coin / mug / library prop with speed lines, shock rings, bokeh and a hand whose pinch frames the object, then holds it glowing). Camera moves (engine/page/camera-moves.js): centripetal paths with per-segment easing, keyed fov and roll, handheld drift and presets `macro-push-in`, `crane-up-reveal`, `orbit-slow`, `whip-pull-back`, `dolly-along`; every kit's `cam` accepts a preset. Docs: docs/hero-kits.md; tests engine/test/kits.test.mjs, camera-moves.test.mjs. Nothing else renders differently.
- Film look (opt-in, off by default: renders are byte for byte as before): `STYLE.film` (engine/page/film.js) adds bloom, per-frame seeded grain and chromatic aberration over the graded frame, and `@mood` entries may set `fade` / `flash`; new series preset `filmic` (= `cinematic` + film; `cinematic` itself is unchanged). New `@transition fade [frames]` dips through black. See docs/style.md.
- Hero shots: `@hero <module>` draws the next line with a Three.js module of the part (`<part>/hero/<module>.js`, else the series'): its own scene, camera and post stack (MSAA, bloom, grade, vignette, grain, chromatic aberration, fade, flash, ACES) on the engine's shared renderer, so captions, `@transition`s, popups, the series grade and speed blur work around it. A module is a pure function of the frame (seeded `ctx.rng`, no clock), so stills and resumed renders agree. Helpers in engine/page/hero (stage, camera rig, `ctx.char` = the cast's own stickman drawer); example `engine/page/hero/examples/frozen-rain.js`. Existing stories render byte for byte as before. Docs: docs/hero-shots.md.
- New series style preset `globe` (`set-style <slug> --preset globe`; engine/page/style.js PRESETS): heads are lit like balls (a bright spot toward the key light, the far edge falling into shadow; bodies stay flat) and faces slide across the head for a real three-quarter turn, both for characters facing a side and for camera-facing ones at an angle (`@at ... rot`, turning toward a partner). Other presets render exactly as before (`stickman.faceShift` 26, `stickman.yawFace` 0).
- POV World Item `open-book` (scripts/seed_pov_book.py): an open book held up to the camera by two hands, a page text per state; inked wardrobe items (scripts/seed_wardrobe_inked.py).
- Record narration in the app (Voice tab): a fullscreen one-line reader (Record / Pause / Next / Finish, a tip line, words gold as spoken and red when wrong), each take judged (words, pace, level, noise, crackle, shaky voice), approved or redone, then cleaned (denoise, crackle repair, "Steady my voice") and joined into `voice.mp3` by the `record-compile` job. The tts stage refuses to overwrite a recorded voice. Plan: docs/plans/record-voice.md.
- 2.5D stage additions (all optional; existing stories, series and sets validate and plan unchanged): a camera `path` may have up to 8 points when each carries `t` (0..1 of the shot), with an optional per-point `ease` and `cut` (whip-cut); `@at ... y / scale / rot` give a cast card a height, size and turn (Actor `scale`, `rot_y_deg`); custom outdoor sets take `roads` (Catmull-Rom ribbons) and `scenery` (low-poly tree, lamppost, building, barrier); new `@fx debris`, `@fx camshake <intensity> for <s>` and `@fx popin <cast>`. All pure functions of the frame (engine/page/motion.js, fx3d.js, roads.js), so renders stay deterministic.
- Like & subscribe nudge: 2-3 times per video a small ghostly "LIKE & SUBSCRIBE" pops in at a random edge spot (pop, heartbeat pulse, bell wiggle, flicker, colour shine), clear of the captions and the Shorts buttons. On by default; `set-cta <slug> on|off` (rides the captions file, so needs captions on).
- Write with Gemini: the YouTube title is now phrased as a question, and the description's first sentence uses every word of that title.
- Builder guides for Wardrobe, Creatures and Actions (*Copy Wardrobe / Creature / Action Builder guide*), same flow as Sets, Props and World Items: paste once at the start of an AI chat, then it asks what to build and keeps building. The guides teach every wardrobe slot, every creature rig (plus humanoid builds) and the action keyframe rules; their dialogs are JSON-only (*Paste from AI*) too.
- Sets, Props and World Items: the AI dialog is now JSON-only (*Paste from AI*): no description step, since the Builder guides run the conversation. A story check's "make <id>" link still opens it and shows the id to ask for. Creatures, Wardrobe and Actions keep the describe-then-copy flow.
- Builder chats: *Copy Set / Prop / World Item Builder guide* (on the Sets, Props and World Items pages) copies a guide to paste ONCE at the start of a chat with any AI; that chat then asks what you want to build, builds it, revises it and builds more, without pasting a prompt each time. The guides and the one-shot *Generate with AI* prompts now share one much fuller spec: set textures (wood, straw...), labels, lights, shafts, water, weather, depth bands and recipes; prop shading, grip and angle; World Item cards (shapes, states, animations, particle emitters, seats, anchors) alongside built pieces. Importers keep every new field.
- Thicker, solid ink on every set: set outlines are 6 px (was 4.5) and no longer fade into the haze with distance. New piece textures `wood` (grain, knots, seams) and `straw` (stalks) for custom sets.
- `render-stills` and `render` (and so the web buttons) now plan again first: the shots and validate stages run before the engine, so a planner fix reaches the stills and the video without a separate step. Approvals are untouched. `--keep-plan` renders the current story.json as it is (for hand edits).
- Set lighting: set surfaces take a soft key-light ramp (curved forms shade smoothly), contact darkening toward the floor, a sky rim and a toon highlight on `shiny` pieces (windows). `@mood dawn | dusk | night` now also colour and aim the key light. Fire, explosions and sparks light the set around them (up to 4 point lights a frame) and carry a soft glow halo. Tunable in style.js `shade` (soft, ao, aoH, rim, shine, lamp).
- Crowds at scale: `@mob <mood> <N up to 400> [width]` draws a massed crowd instanced from a pose atlas (one draw call), seeded and deterministic (engine/page/crowd.js).
- Depth and light: `@mood dawn | dusk | night` (time-of-day grades; dawn and dusk also stretch the cast shadows away from the low sun), and swaying grass tufts on green outdoor floors (style.js `ground.tufts`, off at count 0), which give orbits and pushes parallax.
- Lip-sync: the mouth opens by the vowel of the syllable group (a / o wide, e / u half, i / y thin) and changes shape inside a cycle.
- World Items can give off particles: `emitters` (fire, smoke, sparks, trail; position, states, scale) on a card item.
- Transitions and particles: `@transition <dissolve|glitch|flash|smear|whip> [frames]` blends into the next line's shot, and `@fx <hit|fire|smoke|sparks|explode> [on <id>] [at x z] [for s]` adds deterministic particle effects (new engine/page/fx3d.js). `@fx hit` also pauses the shot's motion for 4 frames, punches the camera in and shakes it, and draws an impact ring. Both are in the capability manifest and the story schema.
- Camera direction: the planner's moves are now visible (speed 0.3-0.6, was a 0.15-0.35 creep), never the same kind of move
  twice in a row, and it cuts away from the speaker by itself: to a World Item that appears or changes, to the herd, to
  the listener. New `@cam` words: `big` / `epic` (the move goes 2x / 3x as far, orbit up to 90 degrees), `on <cast | @item tag
  | herd | crowd>` (frame that instead of the speaker), angle `macro` (tight insert), `zoom <fov>`, `vertigo` (dolly zoom
  with push_in / pull_out) and `path <x y z look x y z [fov N]> -> ...` (2-4 waypoints, Catmull-Rom). A herd or crowd
  the camera is on is no longer dropped for overlapping a cast member's head. Stills now render a shot's first and last
  frame (`sNN-a`, `sNN-c`) next to the middle one when its camera moves. New `tools/camera_metrics.py` measures camera motion
  from a video or frames (optical flow). Plan: docs/plans/reference-parity.md.
- Removed two-handed holds: props are one-handed only (one per hand). `@hold ... both`, the "both hands" choices in the
  cast, prop and action editors and the `two_hands` prop setting are gone; a prop saved in `both` hands loads in the right
  hand.
- Plain stories: a story with no `@cast` / `@set` is cast from the names in its text (per scene) and set from set-id words;
  `autodirect` adds `@weather`, `@mood` and reaction `@do` from keywords and from `@beat <tags>` lines (weather, mood,
  reaction action id, cast id) that the AI adds. The story guide offers plain staging, and the Check no longer rejects thin
  staging (a `staging:` warning only, none for plain or `@beat` stories).
- Removed the Stage Builder and the Typewriter (the engine, planner and directives they wrote stay; hand-edit story.md or
  use Stage with AI). New parts start as plain text.
- New directive `@herd <creature> <N> [idle|wander|graze|run|chase]` (`@herd <creature> off`, `@herd off`): a background
  herd of a library creature body (emu, horse...), drawn by the engine as that creature (extras of kind `herd`, field
  `body`, painted with the colours of the series' cast of that body). Stands in two rows, wanders, grazes, runs across the
  background or chases the cast; in a travel shot only run / chase show. Cleared by a `@set`. `herd_extras` in
  stages/shots.py, `parse_herd` in stages/prep.py, `_check_extras` in validate.py, `drawExtras` in engine/page/main.js.
- New directive `@chase <creature>: <cast>[, <cast>...]` (until `@chase <creature>: none`): a cast creature runs after cast
  members, as a trailing runner in a travel shot or toward the nearest target on a plain stage (`_chasers` in
  stages/shots.py). First step of replacing `@dogs`; `@dogs` still works until it is removed.
- World Items: `@do <tag>: drive left | right` with the whole cast seated inside (`enter`), outdoors, is a travel shot
  (`ShotItem.driving`): the item keeps pace with the camera and the world scrolls past it. First step of replacing `@car`
  with vehicles as World Items (the car itself is not an item yet).
- A story may write up to 12 `@sfx` (the Check; was 5, `sfx.MAX_WRITTEN`); AI sound suggestions still stop at 5. A TTS line
  made only of dots (a series pronunciation such as `hush: "..."`) is exactly 1 s of silence made locally, never sent to
  the server or the voice effect, and the timing step pins every word of a TTS voice inside its own line's clip, so an
  `@sfx` on a silent line starts with its silence. New built-in-library action `hug` (seed + library).
- Voice effect preset "In This Town" (pipeline/scribble/voicefx.py): per voice (narrator or cast member, `fx` on its TTS
  voice, series.json), after the TTS and before the clips are stitched: pitch -1.5 semitones and tempo 0.94x with the
  formant kept (ffmpeg rubberband), lower-mid warmth, softer top, gentle compression, light saturation, peak limiter;
  the whole voice is levelled once to -18 LUFS. Pitch, speed, warmth, intensity and on/off are sliders in the voice
  picker (preview applies them); `set-voice --fx in_this_town|off` for the narrator. Clip times follow the processed
  length, so timing and video stay in sync; processed clips are cached in `_tts-cache/fx/`. Off by default.
- Snappier, more expressive renders (engine, all deterministic: pure functions of the frame and seed). Talking heads
  nod with the speech envelope and sink against the chest as it breathes; a spawn, pose change or flip squashes and
  stretches back over 0.18 s; ambient dust motes and a soft default vignette (style.js `ambient`); `@mood tense | dark |
  flashback | bright | off` (persists until the next `@mood` or `@set`, story.json `shot.mood`, eased in over 0.3 s) shifts
  exposure, contrast, colour and edge haze; reaction shots (`react`, `gasp`, `shock-jump`, `double-take`) snap the camera in
  (easeOutBack) and every loud `low_hit` cue shakes it. Eight reaction actions are added to the library
  (`double-take`, `nervous-fidget`, `lean-in`, `sigh-slump`, `shock-jump`, `smug-nod`, `facepalm`, `point-quick`; seed:
  pipeline/scribble/seed/actions.json) and the story AI docs tell it to use them, `@mood`, and a `@pause 0.4`-`0.6` before
  punchlines. Frames of existing parts change slightly (vignette, dust, pop), so they re-render.
- Jobs survive an API restart (a dev reload, a crash). Each step runs apart from the API (`api/jobstep.py`, its own
  process group) with its output in `library/_jobs/<job>-<step>.log` and its exit code in `<log>.rc`; the worker
  follows the log. A restarted API picks a still-running (or meanwhile finished) step up again and carries on with
  the job's next steps, instead of killing it as an orphan. A step gone without an exit code still fails
  ("interrupted by restart"); cancel still kills the whole tree. The logs go once the job is finished.
- AI helpers and help ask who speaks first: single narration or cast voice acting. The chat story guide
  (STORY_GUIDE.md) makes the AI ask and wait before any script; the in-app "Voice scripts with AI" asks you (Cast voice
  acting needs cast members) and the prompt states the choice; its reply check refuses cast lines in single narration
  and speakers outside the cast. docs/ai/tts.md has the voice-mode rules (lines 1 to 3 narrated, short in-character
  cast lines, one voice per line); the staging prompt keeps `id:` prefixes and puts the speaker on stage; the package
  VOICE section leaves speakers out and CAST may carry each character's `voice`; the library list a chat AI gets now
  includes TTS VOICES. Help: cast lines, `@pause`, `@pace`; USAGE: recorded vs TTS voice.
- TTS in the web app (Phase C). Cast editor (Character tab): a TTS voice for the member's own lines, with speed and
  a Preview. Series page: the narrator voice (Default: settings). Part Voice tab: Recorded / TTS switch, "Make voice"
  (prep, tts, voice check, timing as one job, with a line-by-line progress bar), and the voice's lines: play each
  one, its speaker, voice and speed, `@pause` / `@pace`. Run next plans the tts step for a TTS part instead of
  asking for an upload. API: `GET /api/tts/voices` (labels and languages from the server, or the last ids when it
  is down), `GET /api/tts/preview`, `GET /api/tts/clip/<key>`, `PUT /api/series/<slug>/voice`,
  `PUT .../parts/<part>/voice-source`; part detail has `tts_lines`.
- Shots for cast lines (Phase B3). In a story with `kai: line` lines, the speaker is the subject and talks (only
  they move their mouth), everyone else turns to them, and on a narrator line nobody talks (keyword actions and `@do`
  still apply; the narrated subject stays framed). A back-and-forth between cast members plays in one held wide shot
  instead of a cut per voice; a twist or `@cam` still cuts. story.json gets `speech` (each cast line's words and
  speaker) for speaker name tags later. check-story warns when a speaker is not on stage. Stories without cast lines
  plan byte-identically (golden plans unchanged); no engine change.
- Voice timing (Phase B2): `@pause <0-3 s>` before a line sets the silence before it, `@pace slow | fast` speaks
  the next line at 0.85x / 1.15x its voice's speed (TTS parts only; check-story warns on a recorded one). The tts
  stage trims each clip's edge silence so the gap between lines is the gap asked for, and timing keeps those gaps
  (it still shortens long pauses inside a line). A phrase never spans a change of speaker. A recorded voice without
  speaker lines times exactly as before (phrases.json and voice-tight.wav re-made byte-identical on a library copy).
- Voice: cast members speak their own lines (Phase B1). In story.md, `kai: Everyone alive?` (quotes optional,
  `!! kai: ...` for a spoken twist) is Kai's line; every other line is the narrator's. In a TTS part each line is
  made in its speaker's voice (`cast-voice <slug> kai am_adam [--speed 1.1]`; a speaker without one is read by the
  narrator, with a check-story warning) and voice-tts.json names each line's speaker. check-story: a speaker that is
  no cast id, or a voice the server does not have, is a problem. A cast voice is not part of the look (no new
  approval) nor of the series hash. Stories without speaker lines plan and render byte-identically; who moves their
  mouth on a spoken line comes in B3.
- Voice: TTS voices from the in-house Kokoro server (Phase A, single narrator). A part with
  `set-voice-source <slug> <part> tts` gets a new `tts` stage: one clip per story.md line, fetched as one job from
  the server's `/v1/jobs` API (polled; up to 500 lines a job) and cached in `library/_tts-cache` (key: text, voice,
  speed, the server's model and voices hashes, `tts_model_tag`; a new model makes new clips by itself, a fully
  cached script needs no server), joined with `tts_line_gap` silence into
  voice.mp3; every later stage runs as for an upload. A recording already there is kept as voice-recorded.mp3, and a
  server that is down leaves the part untouched. Narrator: `set-voice <slug> --tts am_adam --speed 1.1` (else
  settings `tts_voice`); server: `tts-settings --url http://host:port`; `tts-voices` (the server's 50 voices),
  `tts-cache-prune`.
  Recorded parts, plans and frames are byte-identical (the narrator voice is left out of the series hash).
- World Items: sky lock. In a low angle, sky-layer items (sun, planet) rise to stay high in the sky instead of
  sinking toward the cast (`STYLE.items.skyLock`, 0 = off). Only the sky layer; sets without sky items render as before.
- Story: a walk word moves only a character the phrase names, or one a pronoun points back at ("the saucer came
  back" walks nobody; "he came back" walks the last named). check-story warns on pronoun walks only. No library
  part's plan changes.
- Story: several `@do` lines before one narration line all apply (each to different characters or items; the same
  one twice is an error, "two @do for bob on one line"), instead of the last one replacing the others. A walk word
  that starts a walk or a travel shot gets a check-story warning (`@do <cast>: idle` stops it); nobody seated or
  inside an item walks from a word. A walk over several shots of one sentence keeps its direction (it used to turn
  back on each new shot). Item flights are capped at 4 units/s (`@do ship: fly left slow | fast`: 2 / 8): a short
  line crosses the middle of the view. Re-planning a part with such walks changes its plan once.
- Sets: a placed World Item can have its own spot in 16:9 frames (`at_wide`; set editor: "Own spot in 16:9"),
  so a wide view isn't bunched in the middle. alien-plains has them.
- World Items (Phase C): drawings `sun` and `plant`; an item's drawing options (`params`: main / accent colours,
  planet rings 0..3, plant stalks 1..6) on the World Items page; drawn items are flat like the cast (no shine or
  shading patches; the crystal's glow is two flat blobs). A built item placed in a set can take a colour (its main
  colour swapped: rock variants). Flying `back` items fly higher (overhead in a low angle). An approach walk that
  arrives late in a shot acts in the line's next shot instead of in its last frames. Demo library assets:
  alien-sun, ringed-planet, saucer, alien-rock, alien-plant, glow-crystal (+ prop) and the alien-plains set.
- World Items: a character out of reach of an item walks over first (in the first part of the line, then acts;
  check-story warns when the line is too short for the walk). sit now lasts until the sitter's next `@do`;
  `@do <cast>: stand` gets up. A World Item's held prop must be a real prop (saving it says so, check-story too),
  and a prop an item is held as can't be deleted.
- World Items (Phase B): characters use drawn items: `@do <cast>: pickup | drop | open | close | push | sit | enter |
  exit <tag>`. pickup puts the item's prop in the hand toward it (it vanishes from the stage at the hand-over) until
  drop sets it down at their feet; open / close tween the hatch mid-line; sit seats the hips on the item's seat point;
  enter seats the character inside (cut at the item's rim) and they ride along wherever it flies, until exit. Hands
  reach for the item's handle / pickup point. Stage items stand within reach beside the cast and actors keep clear
  of them; wide shots frame them. Items get capabilities sit and push, anchors, seats, a rim height and a held prop
  (World Items page: Interactions). check-story checks each use (capability, hands, already holding, inside).
  Story packages carry an OBJECTS section, and a World Item a story or set still uses can't be deleted (the
  message names them). New built-in drawings: pod, bench, crystal.
- Library: custom actions saved before keyframe `snap` existed no longer change bytes when saved again (`snap` is
  left out while false).
- World Items (Phase A): the World Objects page is now **World Items**. Besides built items (3D pieces in a set), an
  item can be **drawn**: an ink card from a built-in drawing (`planet`, `saucer`) or its own shapes, on a layer
  (`sky`, `back`, `mid`, `stage`), with states and looping animations (rotate, sway, bob, drift, pulse, blink, flow),
  previewed live on the page. Story directive `@item <tag>: <item> [layer] [spot] [state]` puts one on stage until
  `@item <tag>: remove` or the next `@set`; `@item <tag>: state <s>` switches state; `@do <tag>: fly left | right`
  flies it across the next line. `remove` and `state` are reserved (never state names); check-story checks items,
  states and tags. Sets can place drawn items too (a planet in the sky). story.json shots get `items` only when there
  are some: older plans, catalogs and every stage hash but the render's are unchanged
  (`scripts/golden_hashes.py record | check` proves it on a library). Item drawings are cached per worker (LRU,
  128 MB cap); render log lines show the cache hit rate and peak MB. Sets get an optional `water` flag (yes / no /
  auto by colour) in the set editor.
- Riding: `@ride <rider>: <creature>` puts a person in the saddle from the next line until `@ride <rider>: none` or
  the part's end, and it stays across `@set` changes. The rider is drawn on the mount's card (straddling, the far leg
  hidden, the near leg over its side, on the saddle when worn) and goes wherever the mount walks, runs or staggers;
  in the saddle only idle, talk, point, wave, react, gasp, angry and cheer (other actions fall back to idle,
  check-story warns). story.json actors get an optional `mount`. check-story refuses unknown riders or creatures, a
  humanoid mount, riding two at once and two riders on one creature, and warns when the rider is in an `@car ride`.
  The Director Script editor has a Ride card.
- Stage spacing uses each body's real width: a horse keeps its half width clear of its neighbours (a stage of
  people spaces exactly as before), wide shots fit the whole horse, and the camera rises to frame a mounted pair.
- Wide shots never cut the outermost actor: the framing keeps at least a body's width plus a wide hat's brim
  around a spread-out cast (outdoor wides allowed only 0.6, under the figure's own 0.8). Such wides now sit a
  little further back; re-rendered parts can change there.
- Creatures can wear wardrobe: custom headwear, face, accessory and back items, hung on points worked out from the
  creature's own shapes (top of the skull, eyes, neck, back) and scaled to its head or body. Fit is approximate.
  Tops, legwear, footwear, hair, facial hair and built-in hats are still refused (check-story warns, @look fails).
  New wardrobe item `saddle` (back, brown leather, blanket, small stirrup, colorable). A creature that wears
  nothing draws exactly as before. Note: a creature that already listed an item (the Almond Milk cat's crown) now
  shows it when re-rendered.
- Creatures can burn: a cast entry or look sets `flame` (off, low, high) and optionally `flame_color`. Flat tongues
  in three layers (outer, middle, core) stand on the mane, tail and every hoof, sway and flicker with the line boil,
  and the eyes glow in the core colour. `@look charro-horse: blazing` switches it on. Off or unset draws exactly as
  before and keeps every cast approval. The cast editor has the controls and a live creature preview; check-story
  warns when a humanoid sets a flame (not drawn).
- Shorts are now 30 to 35 s, never over 35: 70 to 83 words (was 110 to 175, up to 58 s). The story rules
  (docs/ai/tts.md) and every story prompt say so, with the hook, intensifier and rehook positions scaled down;
  check-story and finish QA warn above 35 s and below 30 s, the story importer outside 70 to 83 words.
- Story rules: pick a story with a visual cause and effect, build the escalation to one snap line, add one
  consequence line before the twist in true stories, and in real history every fact and joke must be real (no
  plausible guesses).
- Creatures page: every creature is drawn large on its card. Click the drawing (or **All poses**) to open its model
  sheet under the group: the standing drawing big, every pose it can render (walk, run, talk, eat, cheer, stagger,
  lie) and the headless stump, with a colour picker. Esc or the close button folds it away.
- Street set rebuilt and brought to life: a saturated sky, storybook facades (plinth, cream cornice, window sills and
  lintels, shutters, doors with a step, striped awnings, chimneys), an inked curb and a lighter road with a centre
  line. Ambient motion on every frame: pennant strings sway and flutter, chimneys smoke, ink birds flap across, the
  tree crown sways. Clouds in every outdoor sky now drift slowly (`clouds.drift`, 0 = still). Re-render to see it.
- Stickman volume: the head and body get a soft lit spot toward the key light and a cool shadow pooling on the far
  side, so the figure reads round instead of flat (style.js `figure`; `null` = flat fills as before).
- Captions: words now stamp in one by one as they are said (big, then slammed down) instead of the whole chunk at
  once; the line keeps its final layout, so nothing shifts. Bigger font (72 → 90) and lower on 9:16 (baseline 68% →
  74.5% of the height). `@fx none` keeps the word-by-word reveal without the stamp. Re-run finish to apply.
- Sets look painted, not flat (ideas from the reference's paint.ts): every wall / prop texture gets soft tone drift in
  its own hue; outdoor skies get painted clouds (none at night); indoor sets, built in and custom, get a baseboard, a
  wall that darkens toward ceiling and floor, and a contact shadow along the wall foot. Tunables `blotch`, `room`,
  `clouds` in engine/page/style.js. Library data is unchanged; re-render to see it.
- Style presets: `series.json` `style.preset` now does something. `cinematic` and `storybook` add a colour grade
  pass (contrast, saturation, warmth, lifted shadows, vignette) over every frame; `default` is unchanged. Tunables in
  engine/page/style.js (`grade`, `PRESETS`), see docs/style.md. An unknown preset fails the render.
- Story rules (docs/ai/tts.md): one everyday-analogy explanation, an optional Luckily / Unluckily deadpan pair, and
  never narrating what the picture already shows.
- 16:9: a series can be wide (1920x1080) instead of tall. Pick **Frame** on New series, or
  `set-aspect <slug> 16:9` (then re-run parts from shots). Engine, captions (lower on a wide frame), end screen,
  QA, contact sheets, thumbnail picker and the player (a phone on its side) follow `story.width`/`height`.
- Captions: the upload.md textarea is now two cards, YouTube (title, description + tags, pinned comment) and
  Instagram (one caption with everything), each field with a Copy button and a length count. **Write with Gemini**
  (`POST /api/captions`, key in Settings → Gemini API key, write-only) writes them from the story, the next part's opening and the
  new Settings > Brand tags. Gemini is used for captions only; every other AI step stays copy/paste.
- End screen: every part, the last one included, now ends 0.3 s after its last word on a silent 2.5 s black
  "Follow for more" screen with the YouTube / Instagram / Facebook handles from Settings (empty ones left off).
  The voice no longer carries a sign-off: no "To be continued." / "Part n on my profile" line, no stretched pause
  before the last sentence, and the "Part n+1 on my profile 👆" card is gone. check-story warns when a part still
  ends on a sign-off. Editing a handle only re-runs the final stage.
- Art style: two-layer rain, inked and two-tone sets, distance haze, water detail, warm/cool lighting, eased camera
  moves and idle life (all tunables in engine/page/style.js, see docs/style.md); new expression `dead` (X eyes);
  custom action keys take an optional `ease`.
- Weather: `@weather <clear | rain | snow | fog | wind | storm> [light | medium | heavy]` until the next `@weather`
  or `@set` (a `@set` starts the set's new `default_weather`, else clear), drawn in ink: rain streaks, scribble
  snowflakes, hatched fog bands behind the cast, wind lines; storm adds slanted rain, a darker tint and mild
  ambient flashes. Changes within a scene fade over 0.5 s. Seeded and pooled, so stills, test renders and the
  final match. `@fx lightning [cast | prop]`: one bolt + brief flash at the next line, beside its target, at most
  3 per part. Set editor: default weather and a preview toggle. Story check, package import, Story Guide, package
  doc and Help cover both.
- Wardrobe page: clothing, hair and cosmetics as library items (library/wardrobe.json), worn per slot (hair,
  facial_hair, headwear, top, legwear, footwear, back, accessory, face) as `"hair": "wild_hair"` or
  `{"id", "color"}`. Ink layers anchored to body points scale with any humanoid build and move with every pose;
  `when` layers follow expressions. The original tops, headwear and legwear are built-in items with the same ids
  and draw exactly as before. 23 starter items, a live editor (human + a humanoid creature, any pose), Build with
  AI, a `@look` swaps a whole outfit (`"none"` takes an item off), and the Story Package gains `<<<WARDROBE>>>`.
- Tighter pacing for Shorts / Reels: timing clamps every pause over 0.4 s to 0.3 s and writes voice-tight.wav
  (voice.mp3 untouched); phrases, shots, audio and the preview all follow the tightened voice.
- End card: non-final parts end with "Part n+1 on my profile 👆" over the last second, then a hard cut; the final
  part (series complete, last part) cuts 0.3 s after the last word. Replaces ending on "To be continued.".
- Runtime guard: QA records runtime and word count in qa.json and the dashboard warns above 58 s with the overage;
  check-story estimates runtime from the words per second of past renders (2.6 before any) and warns too.
- check-story warns when the first narration line opens on a date or backstory ("In nineteen...", "Once upon").
- Story Guide: 110 to 140 words, 45 to 58 s, Hook and Pacing sections, the twist last or second-to-last, a
  pointer line instead of "To be continued.", a pre-publish checklist, and an updated example.
- Sets page: custom `@set` locations (library/sets.json, shared by every series). Indoor or outdoor, floor and
  wall/sky colours, box/cylinder/ball/mound pieces, a live preview built by the engine, and Build with AI.
  Stage clearance and travel shots work as for the built-in sets; a set in use by a story can't be deleted.
- Part page: a Next step card names the one thing to do and does it in place (replaces Run next).
- Approving a final cleans the part up: frames, audio stems, preview, test render and captions.ass are deleted
  (final.mp4, voice, story, thumbnails and upload text kept); `cleanup <slug> <part>` does it by hand.

## v1.0.0 (2026-11-17)

First complete version: a story.md and a voice.mp3 in, a captioned, QA-checked final.mp4 out, run from one dashboard.
Build steps as in docs/brief.md.

### Step 1: repo skeleton
- Repo layout (engine, pipeline, api, web, library, docs), idempotent `setup.sh` (checks, venv, Whisper model,
  npm installs, Chromium), pinned Node 20.19 and Python 3.12, locked Python dependencies.

### Step 2: schemas
- series.json and part.json pydantic models with atomic writes (temp file, fsync, replace with retry) that never
  drop an approval or overwrite story.md / voice.mp3; JSON schemas generated into docs/schemas.

### Step 3: CLI
- `new-series`, `new-part`, `status` (stages, approvals, posts, orphan folders), `cast-add`, `set-voice`, `set-style`;
  safe recovery from interrupted runs.

### Step 4: pipeline stages
- Stage runner: status, timestamps and inputs hash in part.json; skips stages whose inputs are unchanged.
- `prep` (story.md to script-for-tts.txt, word count, duration estimate), `import_check` (plays, duration, silence).
- `timing`: local faster-whisper, aligned to the script words, natural phrase breaks.
- story.json format and validator (shot length, no repeated angles, always-creeping camera, facing, gait, speeds).
- Rule-based, seeded shot planner: lexicon for actions and expressions, plural subjects, position carry-over.

### Step 5: render engine
- Three.js r160 world in headless Chromium: marker-drawn stickman cards, toon-shaded sets with ink outlines, camera
  moves, establishing wide shots, contact shadows; cast sheet and stills contact sheet; approvals.
- 5 s test render; full render in parallel chunks, resumable, GPU with SwiftShader fallback; long-lived workers,
  render lock and process-tree cleanup.

### Step 5b: sound and finish
- Synth music and sound effects from cues, mixed under the voice to -14 LUFS / -1 dBTP.
- `finish`: final.mp4 with burned-in captions (pop, drop, shake, punch effects) and QA (resolution, fps, frame
  count, duration, frozen and black frames, loudness, captions) to qa.json.
- Thumbnail candidates, upload.md, `pick-thumbnail`, `mark-posted`, `clean-frames`, `set-captions`.

### Step 5c: content library
- Cast v2: tops (plain, suit, tank, shirt, dress), accents, chest numbers, headwear, legwear, held props, default
  expressions; custom props shared across series (props page, editor, prompt for AI drawing).
- Sets: dirt road, countryside, orchard, stadium, with marker-wipe transitions; travel shots with a scrolling world.
- Dogs (`@dogs`, chase packs), car (`@car` arrive / ride / leave, breakdown), crowd and runner extras
  (`@crowd`, `@runners`).
- Actions: wave, stagger, lie, collapse, eat, give / receive, carry / carried, support / supported, cheer, angry,
  gasp; `@do` to set them per line.

### Step 6: web dashboard
- FastAPI backend: reads, media with Range requests, actions behind the CLI's gates, one-worker job queue, live
  progress over SSE, OpenAPI export.
- Vue 3 dashboard: overview, series and part pages, Run next, jobs drawer, light table, approvals, QA, upload.md
  editor, posting tracker, review and posted tabs; create series and parts, import cast JSON, upload the voice.

### Step 7: polish and QA
- One-command app: `scripts/serve.sh` builds the web app when stale and serves it from FastAPI on one port;
  `scripts/dev.sh` runs API and Vite together.
- Restart safety: jobs persist to library/.jobs.json and resume; interrupted jobs and stages are marked failed;
  leftover render workers are stopped on API start.
- `check-story` (CLI, API, dashboard button): directives, cast, sets, actions, props, @do conflicts, cast
  approvals and changed words, with line numbers, before any voice exists.
- `clean-frames --posted` (dry run by default), small cached cover JPEGs on the dashboard.
- docs/USAGE.md, docs/backlog.md, README quick start; fresh-clone test with a full end-to-end render.
- Fixes from the fresh-clone run: the audio mix of a peaky voice reached only -14.6 LUFS (loudnorm stops at the
  peak ceiling), now its peaks are limited and the try nearest -14 LUFS is kept; the CLI no longer crashes printing
  a non-cp1252 character to a redirected Windows console.
