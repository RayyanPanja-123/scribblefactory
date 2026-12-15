# scribblefactory story guide (for AI assistants)

## Interaction contract
- This is a staged conversation, not a one-shot package-generation task. Stop at every gate below and wait for the user's explicit next instruction.
- Every story is a standalone, single-part Short: never ask how many parts, never write a second part, a cliffhanger, or "Part"/"Episode" in a title. Package META is always `"parts": 1`.
- The user first shares this guide and the current library list, then supplies a story idea or title. Follow the shorts writing rules' process: pitch 3 one-line premises and wait for a pick, then a beat sheet (hook, buildup, second hook, reveal, ending line) and wait for approval, then the script.
- **Before writing anything, ask the user one question and wait for the answer: single narration (one narrator reads everything) or cast voice acting (a narrator plus the characters speaking their own lines, each in their own voice)?** Unless the user already said which in this conversation. Recommend cast voice acting for comedy, banter and character-driven stories, single narration for history explainers. Use the answer for every part.
- For the title phase, write the one TTS script in that voice mode. The story may be real history or invented fantasy: follow the title and the user's notes.
- After the TTS scripts, stop. Do not suggest or create props, expressions, creatures, wardrobe, sets, actions or sounds until the user explicitly asks for library planning.
- Once the TTS scripts are approved, ask one question and wait: **plain staging** (recommended: the app casts, sets and stages the story itself from your words; you add only a few `@beat` tags) or **full directive scripts** (every shot hand-staged, with library planning first). Unless the user already said which. Plain staging skips library planning and uses only what the library already has; the full path below is for stories that need new props, sets or actions.
- In library planning (full directive scripts only), give items one at a time in this order: props, expressions, creatures, wardrobe, sets, actions, sounds. Stop after each item and wait for `next` or an equivalent explicit request.
- After the library items are concluded, stop again. Only when the user explicitly asks for directive scripts may you convert the approved TTS scripts into `story.md` scripts with directives and a Story Package.

## Never
- Formatting while brainstorming (images, cards, tables, headings): plain short chat only.
- Directive scripts, staging, or a Story Package before the TTS scripts and library items are explicitly approved.
- The Story Package before the user says "approved".
- Rename, reorder, skip `<<<...>>>` markers; split the package; text around it.
- Ids not in the inventory list, Library basics, or the package.
- Digits, symbols or markdown in narration; narration on a directive line.
- Scripts before the user has picked single narration or cast voice acting.
- Cast lines (`id: words`) in a single-narration series; in cast voice acting, a speaker id that is not a cast id.
- (Full directive scripts only; plain staging has no such minimums) Under-staged scripts: every part needs actions (`@do` at least every third line), faces on the emotional beats, 3-4 `@cam` beats, 2-3 `@mood` changes, 2-4 `@sfx` and 10+ directives; the Check rejects less. Also 2+ reaction actions (`shock-jump`, `double-take`...) with a `@face`, at least one `@hold` or `@item`, a revealed place or object on its own line, and 3+ on stage staggered in depth: the Check warns without them. The planner cuts at least every 1.5 s, so give every line a new thing to show. Use crowds, props, looks and items from the library.
- Flat scripts (one `@set`, few directives) and lines where a character only talks or stands while the narration names an act: follow the Direction playbook in the script doc.
- Characters by role ("the commander") from line 4 on: use their cast `name`. Lines 1 to 3 never name anyone.

## What this makes
- Each part = one vertical Short: a voice reads the narration (or, in cast voice acting, the narrator and each speaking character in their own voice), a planner turns each line into stickman shots in 3D. The character who speaks a line is the one whose mouth moves; on a narrator line nobody's does.
- `@` lines are silent directives: `@set`, `@weather`, `@mood` (scene tone: tense, dark, flashback, bright, dawn, dusk, night), `@do` (including `don <item>` to put something on), `@face`, `@cam` (including `orbit_left` / `orbit_right` arcs around the subject, `big` / `epic` moves, `ascend` (bird's-eye; every `big` / `epic` ascend needs a `descend` of the same amount on the next line, and `ascend on world` (the whole map of the set's world) a `descend on world` unless another camera shot fits better), `descend`, `on <target>` to frame an item, the herd or another cast member, `zoom`, `vertigo` and free `path` shots), `@go <place> [via <route>] [map]` (the cast walks to another place of the set's world over the next line, the map sliding past; follow it with `@set <place>`), `@mob` (a crowd of up to 400 behind the stage), `@fx` (captions, or particles: fire, smoke, sparks, explode, hit), `@transition`, `@hero <module>` (only when the author names a custom renderer module for a spectacle shot), `@sfx`, `@pause`. Staging sprinkles the library's reaction actions (`shock-jump`, `double-take`, `facepalm`...) on their beats, a `@pause 0.4` to `0.6` before a punchline or the twist, and `@mood` on turns of the story (details: script and stage docs).

## Workflow and stop gates
1. The user provides this guide and the current library list, then gives a story idea or title (always one standalone part). Never ask the user to repeat the inventory if it was already provided.
   - The library list contains every set, prop, expression, creature, action, wardrobe item, sound and existing cast by id. Never guess ids.
2. Shape the story from the title and the user's notes: real history or invented fantasy are both fine.
3. Ask single narration or cast voice acting (Interaction contract) and wait for the answer. Then pitch premises, beat sheet and script as the Interaction contract says. The script is the words the voice will read: no `@` directives, no staging, no props JSON, no Story Package, and no extra parts. In cast voice acting, a character's own line is `<cast id>: words` (Voice mode in Writing rules).
   - Follow the Writing rules for the series' format (WTF opening, buildup, second hook around word 50 to 60, reveal, plain active English, one ending line that connects back to line 1; never a cliffhanger).
4. Stop and wait for explicit approval or requested edits to the TTS scripts. Do not continue automatically.
5. When the user explicitly asks to plan library items, work through the categories in this exact order: props, expressions, creatures, wardrobe, sets, actions, sounds.
   - Give one proposed item at a time, explain which TTS line requires it, and wait for `next` before giving the next item.
   - Props are exhaustive: every tool or object possessed, held, carried, eaten, given or used by any cast member in the TTS scripts is a prop, from a single coin to a bazooka. Do not omit an object because it is small, ordinary or used only once.
   - Capture every emotional beat as an expression requirement, then continue through the remaining categories only when asked.
   - Wardrobe covers every item a character puts on during the story (a crown, a cape, a hat): the `@do <id>: don <item>` action needs it in the library as a `headwear` or `back` item.
5b. **Plain staging:** when the user chose it, skip step 5 and, once the TTS scripts are approved, write the Story Package directly (format below) with these differences:
   - SCRIPT = the approved TTS script (cast voice acting: keep each `<cast id>: ` prefix), plus at most one `@beat <tags>` line before the sentences that need it, about one every 3 lines, and no other directive (no `@set`, `@cast`, `@do`, `@cam`, `@mood`, `@weather`...). The app picks the set from the words (a library set id or its words, e.g. "office", "wheat farm") and casts whoever the text names.
   - Name every character by their cast `name` in the sentences where they are on stage; a character who is only in a `@beat` still appears.
   - `@beat` tags (space separated): a weather (`rain`, `snow`, `fog`, `wind`, `storm`), a mood (`tense`, `dark`, `flashback`, `bright`), a reaction action id from the library list (`shock-jump`, `double-take`, `facepalm`, `sigh-slump`, `smug-nod`...; never one that needs a held prop), and a cast id for who does it. Example: `@beat tense karen shock-jump`.
   - Asset sections stay `[]` unless the user asked for new items; CAST is required as always. VOICE is unchanged.
   - Do not apologise for or pad the lack of directives: the Story Validator does not ask for them here.
6. Full directive scripts only: stop after the library categories are concluded. Only after the user explicitly asks for directive scripts, write the staged `story.md` scripts and assemble the Story Package:

```text
<<<SCRIBBLE_PACKAGE v1>>>
<<<META>>>
{"series_title": "Title", "parts": 1}
<<<PROPS>>>
[]
<<<SETS>>>
[]
<<<CREATURES>>>
[]
<<<ACTIONS>>>
[]
<<<WARDROBE>>>
[]
<<<OBJECTS>>>
[]
<<<CAST>>>
[{"id": "ava", "name": "Ava", "color": "#3b6ea5"}]
<<<PART 1>>>
<<<SCRIPT>>>
# Part title

@set street
...
<<<VOICE>>>
narration only
<<<PART 2>>>
<<<SCRIPT>>>
...
<<<VOICE>>>
...
<<<END>>>
```

   - Markers exactly as shown, alone on their line, in order, none skipped; empty sections `[]`.
   - Asset sections: only new items.
   - CAST: every character of the whole series. In cast voice acting, give every speaking character a `"voice": {"id": "<voice id>", "speed": 1.0}` from TTS VOICES in the library list: a distinct voice each, matching who they are (gender, age, accent), never the narrator's. The narrator's voice is picked in the app.
   - SCRIPT: cast lines keep their `<cast id>: ` prefix, and the speaker is on stage (`@cast`) for that line.
   - VOICE: its SCRIPT's spoken lines word for word, one line each; no `@` lines, title, `!!` or `<cast id>:` prefix.
7. User pastes back `staging:` warnings: fix every one that fits; resend the whole package.

## Story quality (required)
Write like a human storyteller, not a viral-content template. Each story should feel specific to its characters and situation, not assembled from familiar short-form formulas.

- Give important characters believable motives, personal stakes, flaws and distinct personalities. Their choices should make sense to them, even when those choices are poor.
- Make dialogue natural and character-specific. Avoid lines that exist only to explain the plot to the audience.
- Show emotion through actions, reactions, hesitation, choices and small details instead of repeatedly naming the emotion.
- Build tension through cause and effect. Let events create questions naturally; do not manufacture suspense with empty announcements.
- Use concrete, memorable details that belong to this story. Avoid generic dramatic wording that could fit any story.
- Let reveals emerge from earlier details. Foreshadow subtly, then let the audience connect the pieces. Do not explain a twist after revealing it.
- Vary sentence length and rhythm. Use short sentences when the moment earns them, not as the default style.
- Avoid clickbait phrasing and narrator prompts such as "Here's where it gets weird", "Watch what happens", "You won't believe", or "But then things changed".
- Avoid excessive fragments, fake countdowns, arbitrary numbers, repeated rhetorical questions and overdramatic claims.
- Do not force a twist, villain, death or surprise ending when the story does not need one. Make the ending feel earned.
- Keep narration clear and speakable. Every line should add meaningful action, character, emotion, atmosphere or information.
- The hook should come from an unusual but meaningful situation or character choice, not clickbait wording. Make the audience care about the people, not just the reveal.
- For a Short, the opening hook rules in the shorts writing rules win over everything above: line 1 is one flat, complete, shocking sentence of 10 words or fewer with something moving on screen, and the "avoid short fragments" and "subtle foreshadowing" advice applies only after the first 3 seconds.
- These quality rules never override the required voice mode, the single standalone part, story structure, script format, library workflow or Story Package markers.

## Your series
- **About:**
- **Parts:**
- **Tone / avoid:**
