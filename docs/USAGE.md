# Making a video

From an idea to a posted short. The dashboard does every step; the CLI equivalent is given where it helps.
CLI: `.venv/Scripts/python -m pipeline.scribble.cli <command>` (`.venv/bin/` on macOS/Linux), written `cli` below.

## 0. Start

```sh
bash scripts/serve.sh      # http://127.0.0.1:8765
```

## 1. Series and cast (once per story)

1. Dashboard: **Series → New series**. Give a slug (`marathon-1904`), a title and the cast. Paste cast JSON
   (shape: `web/public/cast-reference.json`) or add people one by one.
   CLI: `cli new-series <slug> --title "..."`, `cli cast-add <slug> <id> --name Fred --color "#3a7bd5"`,
   then `cli cast-edit <slug> <id> --top suit --headwear flat_cap --props "medal:right" ...`.
2. Custom props (anything beyond clipboard, stopwatch, bottle, syringe, apple, medal): **Props** page.
   Custom sets (places beyond the seven built in, e.g. a kitchen or a beach): **Sets** page. A set is a floor, a back
   wall or sky, and simple pieces (boxes, cylinders, balls, mounds) with a live preview; *Build with AI* drafts one. *Copy Set Builder guide* (also on Props and World Items) copies a guide to paste once at the start of an AI chat, which then works as a dedicated builder: it asks what you want and keeps building and revising in that chat.
   Saved in the library database (library/database/scribble.db), shared by every series; stories use it by id (`@set kitchen`).
3. **Cast**: the series page shows one card per character (its idle pose). *Render* draws that character in every
   pose (`cli cast-sheet <slug> <id>`; no id: everyone); click the picture to check them all, then *Approve*
   (`cli approve-cast <slug> <id>`). *Edit* opens the character page (props, wardrobe, body, live preview). A new look
   clears the approval and only that character needs a re-render before it can be approved again.

## 2. Write story.md

**Series → New part** (`cli new-part <slug> --title "..."`), then write `library/database/storage/<slug>/<NN>-<title>/story.md` (each part folder is its number and title, e.g. `01-quota-night`).
Plain text is the narration. Lines starting with `@` are directives: never read aloud, they steer the shots.
`# Title` lines and markdown syntax are dropped from the narration too. Aim for 45-55 s (109 to 135 words); outside that the app warns.

### Directives

One per line. A directive holds until it is changed, except `@do` and `!!`, which cover only the next line.

| Directive | What it does | Example |
|---|---|---|
| `@set <name>` | Set for the following lines: room, office, street, dirt_road, countryside, orchard, stadium, or a custom set from the Sets page. Default room. A set change resets `@crowd` and `@runners`. | `@set stadium` |
| `@cast a, b` | Cast on stage (ids from series.json). Default: the first two cast members. Up to 6 stand in one row; with more (up to 12), whoever the scene's lines name or `@do` directs stands in front and the rest stand behind in the gaps, smaller and idle. For a big group, use `@crowd`. | `@cast fred, daughter` |
| `@dogs N` | Dog pack (0-6). Travel shots: they chase. Otherwise they idle or bark at the edges. | `@dogs 3` |
| `@do <cast>: <action> ...` | Overrides the guessed action for every shot of the next line. Actions: idle, talk, walk, run, point, react, wave, stagger, lie, collapse, eat [prop], give &lt;prop&gt; &lt;target&gt;, carry &lt;target&gt; (2 carriers), support &lt;target&gt; (1-2), cheer, angry, gasp; and `car: broken`. Several clauses: comma-separated. | `@do trainer1, trainer2: carry thomas` |
| `@crowd <mood> [N]` | Crowd extras behind the stage: cheer, angry, gasp, salute or neutral; N 1-12 (default 8). `@crowd off`. Not in travel shots. | `@crowd cheer 10` |
| `@crowd <group> <mood> [N]` | Named crowd team; teams occupy opposite sides. Use `fight <target>` for a fighting team. | `@crowd red angry 8` |
| `@crowd-look <group>: <wardrobe ids>` | Gives a crowd team built-in or library wardrobe items (top, headwear, legwear). | `@crowd-look red: suit, flat_cap, trousers` |
| `@crowd-weapon <group>: <prop>` | Gives every member of a crowd team a held prop from the props library. | `@crowd-weapon red: rifle` |
| `@runners N` | Background runners (0-6): run along in travel shots, cross the background otherwise. | `@runners 4` |
| `@cam [angle] [move] [fast] [shake] [dutch <deg>]` | The camera for the next line's first shot; only what is given, the planner picks the rest. Key beats only. | `@cam close push_in fast` |
| `@fx <effect>` | Caption effect for the next line: drop, shake, pop or none. | `@fx shake` |
| `@fx build <road\|tree\|lamppost\|building\|barrier> [for s]` | The set's roads / scenery of that kind build up one by one (custom outdoor sets). | `@fx build lamppost for 3` |
| `@fx dust [on <id>] [at x z] [for s]` | A low tan cloud rolling out along the ground (crashes, collapses, landings). | `@fx dust at 1 -2` |
| `@fx debris [on <id>] [at x z] [y h] [count n] [for s]` | Chunks thrown out and settling on the floor (impacts, crashes). | `@fx debris at 1 -2 count 30` |
| `@fx camshake [0.05-1] [for s]` | A camera shake with its own strength and length, from the next line's first word. | `@fx camshake 0.8 for 0.5` |
| `@fx popin <cast> [for s]` | The cast member is hidden until the line's first word, then bounces in. | `@fx popin kai` |
| `@fx lightning [target]` | One lightning strike (bolt + brief flash) at the next line, beside a cast id on stage or whoever holds a prop id. At most 3 per part. | `@fx lightning poseidon` |
| `@weather <type> [intensity]` | clear, rain, snow, fog, wind or storm; light, medium or heavy (default medium). Until the next `@weather` or `@set`; a `@set` starts the set's default weather (custom sets), else clear. | `@weather storm heavy` |
| `!! text` | The twist line: push-in with roll, music stops, low hit. The text is read aloud. | `!! And he won gold.` |

Example:

```md
# The Fake Finish

@set dirt_road
@cast fred
@item ride: car stage
@do fred: enter ride
Fred climbed into a car.
@do ride: drive right
After riding eleven miles in a car, Fred rejoined the marathon.
@set stadium
@cast fred, daughter
@crowd cheer
@do daughter: give medal fred
He jogged across the line and accepted a gold medal.
!! It was all a joke.
```

Two opposing armies can be staged with reusable costumes and weapons:

```md
@crowd-look red: suit, flat_cap, trousers
@crowd-weapon red: rifle
@crowd red angry 8
@crowd blue angry 8
@crowd red fight blue
@crowd blue fight red
```

Without `@do`, actions and expressions are guessed from the words (walked, ran, waved, laughed, shocked...).

To create a series, use **Series → Create series**. After the series exists, use the story guide when writing individual parts and paste the resulting `story.md` into the part editor.

## 3. Story Validator

Part detail → **Story Validator**, or `cli check-story <slug> <part>` (exit 0 = ready, 1 = problems).
It lists, with line numbers: unknown directives, cast ids, sets, actions and props; `@do` conflicts (actor not on
stage, an `@do` with no line after it); cast not approved yet;
and words changed since the voice was recorded. Fix everything before making the voice.

## 4. Voice

First decide who speaks (the AI helpers ask you this before writing): **single narration** (one narrator reads every
line) or **cast voice acting** (the narrator plus the characters' own lines, `kai: Everyone alive?` in story.md, each
in their own voice). Cast voice acting needs a TTS voice; single narration works either way.

**Recorded** (the part's Voice tab, Recorded):
1. **Run next** runs `prep`, which writes `script-for-tts.txt` (the spoken lines without directives or speakers).
2. Paste it into freetts.ai with the series voice, download the mp3.
3. Part detail → Voice → **Upload mp3** (or save it as `part-NN/voice.mp3`). An import check runs.

**Record it in the app** (Voice tab, Recorded → **Record narration**; after Run next has read the story): a fullscreen
reader shows one line at a time (20 px, tip above it at 16 px) with four buttons, **Record, Pause, Next, Finish**
(Space records or stops, P pauses, Enter is Next, Esc is Finish). Words are white, gold as they are spoken, red when a
word was said wrong. After a take the tip names the worst problem (skipped or wrong words, pace, too loud or quiet,
noise, crackle, a shaky voice, long silences) and the buttons become **Redo, Play, Next**: Next approves the line.
Cast lines are read in the same session by you. Approved lines are kept if you leave; **Continue recording** resumes.
After the last line the app cleans each take (denoise, crackle repair, steadier pitch: the **Steady my voice** setting
on the Voice tab, off / light / strong) and joins them into `voice.mp3` as a job. It is then checked and timed like any
upload. A recorded voice is never replaced by TTS: **Start over** first. Takes live in `part-NN/recording/`.
Try the cleaner on one file: `python -m pipeline.scribble.recording clean in.wav out.wav --steady strong`.

Edited story.md after recording? The Story Validator tells you which words no longer match: re-record, or undo the edit.

**TTS** (the in-house Kokoro server; set it once: `cli tts-settings --url http://192.168.1.6:8765`):
1. Series page → **Narrator voice** (else the default, settings `tts_voice`). For cast voice acting, each speaking
   character's **TTS voice** in the cast editor (Character tab). Preview plays a sample.
2. Part detail → Voice → switch to **TTS** → **Make voice**: prep, then one clip per line on the server (only changed
   lines are made again), the voice check and timing. A recording already there is kept as `voice-recorded.mp3`.
3. The Lines list plays each line with its speaker and voice. `@pause 1.2` before a line adds a beat (a recorded voice too: it is cut into its lines, the line stretched or padded, and the captions and cues follow), `@pace slow | 0.8 |
   fast` changes one line's speed. CLI: `set-voice-source <slug> <part> tts`, `set-voice <slug> --tts <id>`,
   `cast-voice <slug> <id> <voice>`, `run <slug> <part> --stage tts`, `tts-voices`, `tts-cache-prune`.

## 5. Dashboard flow

**Run next** queues every automatic step up to the next thing only you can do, and says where it stops.
Progress shows live in the jobs drawer. The stops, in order:

1. **Cast approval** (if a new cast member appears): cast sheet, then approve.
2. **Stills approval**: one still per shot on the light table. Approve the stills, or fix story.md and run again.
3. **Final approval**: Run next renders all frames (parallel, resumable: a crash or restart continues where it
   stopped), adds music and sound effects, burns in captions, runs QA (qa.json) and writes upload.md (once).
   Watch final.mp4 to the end and check the QA card, then approve the final.

Any stage can be re-run from its chip menu. Captions on or off: `cli set-captions <slug> on|off`, then re-run finish.

## 6. Upload text, posting

1. **Captions** (saved as upload.md): a YouTube card (title, description with tags, pinned comment) and an Instagram
   card (one caption with everything), each field with Copy. **Write with Gemini** fills them from the story plus the
   brand tags in Settings; review, then Ctrl+S. Gemini is the only outside AI and only writes captions: paste
   your key in **Settings → Gemini API key** (write-only). **Settings → Caption model** picks the free model tried
   first (default `gemini-flash-latest`); when it is busy or out of quota the next free one answers.
2. Upload final.mp4 to YouTube Shorts and Instagram Reels by hand.
3. **Mark posted** with each link (`cli mark-posted <slug> <part> youtube --url https://...`).

## Backup

Series, parts, cast, catalogs and settings live in `library/database/scribble.db`; media are plain files beside it in
`library/database/storage/`. `cli export [--out DIR]` writes the database as JSON (default `library/export/`): settings
without the Gemini key, the catalogs, and every series.json / part.json, laid out as a library. To restore, copy the
export into an empty library: the files are imported on first use.

## 7. Cleaning up

Rendered frames are large (about 1-2 GB a part). final.mp4 does not need them.

- **Automatic**: approving the final deletes everything that only made final.mp4: `frames/`, `audio/` (music,
  sfx and mix stems), captions.ass and end-card.png (and preview.mp4, test-render.mp4, thumbs/ left by older versions). Kept: final.mp4, qa.json, voice.mp3,
  story.md, script, phrases.json, story.json, upload.md, the stills sheet. Changing the video afterwards
  means rendering it again. Approved before this existed, or the cleanup was skipped: `cli cleanup <slug> <part>`.
- Frames only, before approving: Disk card → **Clean frames** (`cli clean-frames <slug> <part>`), once finish is done.
- Every posted part: `cli clean-frames --posted [<slug>]` lists what it would delete (approved final, posted on
  both platforms); add `--yes` to delete. It prints the space freed.

A later re-render needs the frames again (it re-renders them all).

## Deleting

- A part: part page → Disk → **Delete part** (`cli delete-part <slug> <part> --yes`; without `--yes` it only
  lists what would go). Its whole folder goes: story.md, voice.mp3, videos, frames. Other parts keep their numbers.
- A series: series page → **Delete series** (`cli delete-series <slug> --yes`). Every part, the cast and its sheet.
  Custom props and sets (the library database) are kept.
- Both are refused while a job is queued or running on it. Neither can be undone.

## When something goes wrong

- A stage failed: its chip turns red; hover for the error, fix, re-run.
- The API was stopped mid-job: on restart, queued jobs resume, the interrupted job and stage are marked failed
  ("interrupted"), and leftover render browsers are stopped. Run next continues from there.
- `cli status <slug>` prints every part's stages, approvals and posts (and fixes stages stuck at running).

## Connect your AI console (MCP)

An AI with MCP support can read the guide and the live library and stage a part itself, with no copy and paste. It never
saves anything: its script waits on the part page as **From AI**, and you put it in the story box, run the Story Validator
and save.

1. Create the series and the part in the dashboard first; the AI cannot create them.
2. Start the app (`bash scripts/serve.sh`), then register the bridge in your AI client. Claude Code reads `.mcp.json` in
   this repo (server `scribble-story`). Claude Desktop and Cursor take the same entry in their MCP settings:

```json
{ "mcpServers": { "scribble-story": { "command": "python", "args": ["D:/path/to/scribblefactory/tools/mcp/scribble_story.py"],
  "env": { "SCRIBBLE_API": "http://127.0.0.1:8765" } } } }
```

3. Ask the AI to run the `stage_part` prompt (or: "stage part-01 of <series>"). Tools: `get_story_guide`, `get_library_list`,
   `list_series`, `get_series`, `get_part`, `check_part`, `submit_part_draft`.

Local only for now: the endpoint is `POST /mcp` on the API, with no auth, so do not expose the port. Remote consoles
(ChatGPT, claude.ai web) need a tunnel and a token first; see `docs/plans/mcp-connectors.md`.
