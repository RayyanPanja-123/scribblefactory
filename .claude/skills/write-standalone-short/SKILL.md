---
name: write-standalone-short
description: Write or review a standalone 9:16 stickman Short story for Scribble Factory (hook, buildup, second hook, reveal, looping ending line). Use for "write a story", "new short", "story idea", "check/review this script", or any request to draft or critique a script-for-tts.txt / story.md. Standalone only: never multi-part.
---

# write-standalone-short

Every story is ONE standalone Short, 35 to 40 s. Source of truth for the rules: `docs/story-writter/tts-shorts.md` (read it first, every time) and `docs/story-writter/tts.md` (voice mode). Package/staging format: `docs/story-writter/STORY_GUIDE.md`. Do not restate or fork those rules here; if they conflict with this file, they win.

## Why (from the channel audit, 2026-12-15)
99% of viewers are new, so nothing may depend on another part. Views sit at a ~1.0-1.3K floor regardless of retention; the only breakout (Newton, 2.27K) was a ~37 s one-off finished by 93% of viewers. Most viewers leave between seconds 4 and 9. Legal-absurd premises with one concrete funny noun did best.

## Flow
Hook -> buildup -> second hook -> reveal -> ending line that connects back to line 1.

## Write mode
1. Ask voice mode (single narration or cast voice acting) unless already said.
2. Pitch 3 one-line premises (one concrete funny noun + one-sentence conflict). Wait for a pick.
3. Beat sheet, one line per beat (hook, buildup, second hook, reveal, ending line). Wait for approval.
4. Write the script (`# Title`, one idea per line, numbers as words, last line the only `!!`). Silently self-check, then send:
   - line 1 is one sentence, 10 words or fewer, shocking fact (not a lead-in), grabbing word in the first 3
   - 90-110 words, hard max 110 / 45 s
   - a new concrete beat by seconds 3-9 (no backstory)
   - second hook near word 50-60 with something new on screen or in sound
   - last line: `!!`, 10 words or fewer, reuses key words of line 1, resolves, no moral or cliffhanger
   - no "Part", "Episode", recap, filler like "here's where it gets weird"
5. Stop. Staging (plain or full directives) and the Story Package only after the user approves the script (STORY_GUIDE.md workflow).

## Review mode (an existing script)
Read `script-for-tts.txt` and `phrases.json` (real word timings and duration) from the part folder under `library/database/storage/<series>/<NN-...>/`. Report a table: premise, hook, buildup, second hook (word index and seconds), reveal, ending line, length (words and seconds), plain English; each Pass / Weak / Fail with the exact line. Offer a tightened rewrite as text. Never edit files, and never overwrite recorded voice or staged `story.md`, without being asked: a rewrite means re-recording and restaging.

## Never
- More than one part, cliffhangers, "to be continued", or part numbers in titles.
- Staging directives, props or Story Package before script approval.
- Deleting or overwriting library data to test something; work on a copy.
