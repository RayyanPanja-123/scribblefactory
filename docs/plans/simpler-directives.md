# Simpler directives: stories that are easy to write

Goal: someone who has never seen the format writes a good staged story in one sitting, and the AI guides stop
carrying a 475-line rulebook. Today there are 30 directives (`DIRECTIVES` in `pipeline/scribble/storycheck.py`),
several overlapping, plus the strict Check that demands actions/faces/cams/moods/sfx on every part.

## What is wrong now

1. **Overlap.** `@dogs` ⊂ `@herd`; `@mob` ≈ `@crowd` at another scale; `@runners` is a crowd that runs; `@go` (world
   travel) overlaps `@to`/`@ride`/`@chase`.
2. **Three syntaxes for "who does what".** `@do cast: action`, `@face cast: mood`, `@look cast: look`, `@hold cast: prop`,
   `@at`, `@to` are all "set something on a cast member" with different grammar.
3. **Persistent vs next-line-only is a memorised rule** (`@do` is one line, `@weather` lasts). Easy to get wrong.
4. **Only two levels exist:** `@beat` (almost nothing) or the full 30. Nothing in between.
5. **Strict Check rejects what the easy path never produces** (see "Full staging every part").

### Phase 0 result (2026-12-07; 14 `story.md` files in `library/database/storage`, 5 series)

Lines starting with `@name`, counted per directive (files = how many of the 14 stories use it).

| Directive | Uses | Files | | Directive | Uses | Files |
|---|---|---|---|---|---|---|
| `@do` | 260 | 10 | | `@look` | 11 | 4 |
| `@face` | 223 | 10 | | `@pause` | 11 | 3 |
| `@cam` | 75 | 10 | | `@crowd` | 9 | 3 |
| `@sfx` | 59 | 14 | | `@go` | 5 | 2 |
| `@cast` | 58 | 14 | | `@dogs` | 4 | 1 |
| `@mood` | 44 | 10 | | `@mob` | 4 | 1 |
| `@set` | 39 | 14 | | `@crowd-look` | 2 | 1 |
| `@weather` | 37 | 10 | | `@to` | 1 | 1 |
| `@hold` | 27 | 8 | | `@background-music` | 1 | 1 |
| `@herd` | 24 | 4 | | **0 uses:** `@at`, `@car`, `@ride`, `@chase`, `@crowd-weapon`, `@runners`, `@transition`, `@pace`, `@beat` | | |
| `@fx` | 22 | 8 | | | | |
| `@item` | 15 | 6 | | | | |

What it says:
- The real core is `@set`, `@cast`, `@do`, `@face`, `@cam`, `@sfx`, `@mood`, `@weather` (all in 10+ files). `@face` is used almost as much as
  `@do`, so merging it into `@do` (phase 2) pays off more than any alias; `@mood` and `@weather` belong in core, not advanced.
- `@dogs` (4, one story) and `@mob` (4, one story) are barely used, so aliasing them (phase 1) is safe.
- Nine directives are never used in stored stories. Caveats: `@beat` is stripped by autodirect before storage is read, so 0 is
  expected; `@at`/`@transition` are newer; `@ride`/`@chase`/`@runners` may be used only in test scripts. Keep them, but advanced.
- Small sample (14 files): treat the order as a hint, not a verdict.

## Principles

- Existing scripts must keep running untouched. Old names stay as aliases; nothing is deleted from the parser.
- New writing should need ~8 directives. The rest are "advanced", documented separately.
- One concept = one directive. Size/count is a parameter, not a new directive.
- The Story Validator (today's "Check") explains in plain words and offers the fix (`did you mean @herd dog 4?`).

## Target vocabulary

**Core (what a story needs, taught to users and AI by default)**
`@set`, `@cast`, `@do`, `@beat`, `@cam`, `@fx`, `@sfx`, `@pause`

**Advanced (opt-in section of the guide)**
`@weather`, `@mood`, `@look`, `@hold`, `@at`, `@to`, `@item`, `@crowd`, `@herd`, `@transition`, `@background-music`, `@pace`

**Aliases / merged (still parse, no longer documented)**
| Old | New |
|---|---|
| `@dogs N` | `@herd dog N` |
| `@mob <mood> N` | `@crowd <mood> N` (engine switches to instanced above 12) |
| `@runners N` | `@crowd run N` (or `@herd` for animals) |
| `@face a: mood` | `@do a: face mood` or inline tag |
| `@crowd-look` / `@crowd-weapon` | `@crowd <group> look ... / weapon ...` |
| `@car` | folded into `@item`/vehicles when vehicles land |

## Phases (each ships alone)

0. **Measure.** Count directive use across stories in `library/database/scribble.db` and the Great Emu War / Romans
   scripts. Anything used 0 times is a deletion/alias candidate; anything used everywhere is core. Output: a table in
   this file. No code.
1. **Aliases and merges in the parser/engine.** `@dogs`→`@herd dog`, `@mob`→`@crowd`, `@runners`→`@crowd run`. Regression
   check: old scripts render identically (compare script → timeline JSON, no video render).
2. **One grammar for cast changes.** `@do a: <action> [prop] [target]` also accepts `face <mood>`, `look <look>`, `hold <prop>`,
   `at <x> <z>`, `to <x> <z>` clauses, separated by `;` (multi-clause `@do` already exists, extend it). Old directives still work.
3. **Inline narration tags instead of directive lines.** Extend `@beat` with the missing common tags (`cam <angle>`, `sfx <id>`,
   `fx <name>`, `pause <s>`) so one line replaces a 4-line stack. `autodirect.py` already turns beats into directives; add the
   reverse mapping there, nothing new in the engine.
4. **Check relaxes by level.** Three levels the user picks per story: *Plain* (narration only, autodirect does the rest),
   *Beats* (core directives), *Full* (today's strict rules). Strict requirements only apply to *Full*.
5. **Guides and docs.** Rewrite `docs/story-writter/script.md` as: 1 page core, 1 page advanced; regenerate the AI guide prompts
   from the same source so they cannot drift. Update `STORY_GUIDE.md` and the Story guide's "Model part".
6. **Editor help (web).** Autocomplete + inline hint for directives in the script editor; the Check message shows the one-line
   fix. Typecheck + vitest only; the user tests in the browser.

## Decisions needed from you

- Is a three-level Check (Plain / Beats / Full) what you want, or should *Full* stay the only strict mode?
- Delete aliases eventually (after migrating stored stories), or keep them forever?
- Is `@beat` the right home for camera/sfx tags, or do you prefer a new short form (`> cam wide, sfx riser`)?

## Risks

- Merging `@mob` into `@crowd` changes the renderer choice; tuning the 12 threshold needs a visual look (user checks).
- Don't edit `api/pipeline` code while a job is running (dev reload kills it).
- Skip full test suites (laptop); use targeted tests on `storycheck` and `autodirect` only.
