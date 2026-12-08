# Record the narration in the app (Voice step)

> **Status (2026-12-08):** built (backend, API, reader, Voice tab controls); not yet tried in a browser with a real mic. Not built: the `record` stage (compile is the `record-compile` job instead, so part.json is unchanged), the microphone picker, an auto-stop after the last word, the tour step; Whisper heard-words are compared with the story's own words (not the respelled script).
> Planned (original text follows): Goal: the creator records the narration line by line in a fullscreen reader, approves or rejects each take, and the app cleans, evens out and joins the approved takes into `voice.mp3`. Today the Voice tab only offers "Make voice" (TTS) or "Upload mp3".

## What exists and gets reused
- `stages/tts.py`: `script_lines(part_dir)` gives each spoken line (story.md line number plus text); `tts.stitch(wavs, gaps)` joins clips with the line gap or `@pause` and returns each clip's start and end; the stage writes `voice.mp3` and `voice-tts.json` (per-line start/end) as if the mp3 had been uploaded. Recording compiles through the same shape, so `timing` (`pin_to_lines`, `line_marks`) and every later stage need no change. **Check first:** `pin_to_lines` may be gated on `voice_source == "tts"`; if so, relax it to "manifest present and its mp3 sha matches".
- `voicefx.flatten_pitch` (Praat), `ff.run`, `MP3_ARGS`, `timing.transcribe` (faster-whisper with word times), `import_check.silences`, `VuMeter.vue`.
- `put_voice` in `api/part_routes.py`: replacing voice.mp3 resets approvals; the compile step does the same. A voice.mp3 that is not ours is kept as `voice-recorded.mp3` (the tts stage convention).
- `docs/plans`: no new dependency. ffmpeg (`afftdn`, `highpass`, `loudnorm`), numpy and parselmouth are already installed.

## The flow (what the creator sees)
Voice tab, source "Recorded": a new button **Record narration** next to "Upload mp3", with progress ("12 of 30 lines approved"). It opens a fullscreen overlay (`RecordVoice.vue`, Fullscreen API on the overlay, fixed inset-0 fallback).

**Screen rules (decided 2026-12-08):** one line at a time. **Type sizes (confirmed 2026-12-08): the narration line 20px, the tip line 16px**, kept as two constants in `RecordVoice.vue` (`LINE_PX`, `TIP_PX`). **Word colours: white by default; golden with a short glow animation as the word is spoken; red with a shake when it was pronounced wrong.** No previous/next lines, no dot rail, no meter, no slider, no chips, no speaker label except as part of the text colour. Dark background, no page chrome. Progress is shown only on the Voice tab, not here.

The four buttons are large, at the bottom, with keyboard keys (Space = Record/Pause, Enter = Next, Esc/Finish = Finish):
- **Record** starts a take after a 1-second beat (no countdown numbers, to keep the screen clean). The words glow at the target pace. While recording, Record becomes the stop; a long silence after the last word also stops it.
- **Pause** pauses the take in place; pressing Record again carries on in the same take.
- **Next** is approve-and-advance. It only lights up once a take exists. Before it moves on, the take plays back once with the glow at the *real* word times.
- **Finish** leaves for the Voice tab. If every line is approved it runs **Compile voice**; if not, it keeps what is approved and says "Resume later".

Feedback and reject, kept to the same rule: after a take stops, the screen shows the line with **one short tip line above it** (16px, the line itself 20px) (the worst check, e.g. "A bit fast: pause after the comma."), and the buttons change to **Redo, Play, Next**. Redo is the reject: it deletes the take and goes back to Record on the same line. Full report chips live on the Voice tab, not in the reader.

Steps:
1. **Room tone** (once per session, 2 s, the line reads "Stay quiet for a moment"): the noise floor for the cleaner and the "too noisy" check.
2. **Ready**: huge line, buttons Record / Finish (Pause and Next disabled).
3. **Recording**: words glow at the target pace (see "Glow"); buttons Pause / stop.
4. **Review**: tip line plus Redo / Play / Next.
5. Next moves to the following line. Esc or Finish leaves; approved lines are kept and **Resume** starts at the first line not approved.
6. After the last line the Next button reads **Finish**, which compiles the voice, closes the overlay onto the Voice tab with the player, and the usual "Approve voice" step follows.

## Glow: honest scope
True "lights up as it is spoken" needs live speech recognition. Browser SpeechRecognition sends audio to a third party and the local Whisper is not streaming, so v1 does this instead:
- **Live: paced glow.** Words light at a steady pace, like a teleprompter. The pace comes from the series narrator speed, or from the previous approved take's real words-per-second, adjustable with a slider (0.7x to 1.3x). Weight per word by syllable count so long words get longer.
- **Review: true glow.** After stopping, Whisper gives real word times, so the replay glows exactly as spoken and flags misses.
- Later, if wanted: live Whisper in chunks of about 1 s for a real live glow. Not in this plan.

**Word states (CSS classes on each word):** `idle` white, `spoken` golden (a 250 ms fade to gold plus a soft text-shadow pulse), `wrong` red with a 300 ms horizontal shake, `missed` red without the shake. `prefers-reduced-motion` turns off the pulse and the shake; the colours stay. Colour is never the only signal: a wrong word also gets an underline, and the tip line names it.
- While recording the glow is paced, so a wrong pronunciation **cannot** be known live; words just go gold. Red and shake appear in the review replay, from Whisper's real words: a heard word that differs from the script word (after `timing.norm`) is `wrong`, a script word not heard at all is `missed`.
- The check is advisory (see Gaps below); a red word never blocks Next.

## Feedback after each take (server-side rules, no AI call)
`POST .../take` returns a JSON report; the UI turns each check into a green / amber / red chip and the worst one into the tip.

| Check | How | Tip when off |
|---|---|---|
| Words said | Whisper transcript vs line text (`timing.align`) | "You skipped 'ocean' and said 'sea'. Read it as written, or change the story." |
| Pace | words per second vs target | "A bit fast: pause after the comma." |
| Pitch life | F0 spread in semitones (parselmouth); a deadpan preset wants a low spread, a lively one a high spread | "Flat read. Lift the end of questions." / "Too sing-song for this series." |
| Level | peak and RMS | "Clipping: lean back from the mic." / "Too quiet: closer to the mic." |
| Noise | line noise floor vs room tone | "Fan noise: close the window or move the mic." |
| Edges | leading and trailing silence (`silences`) | "Start talking half a second after the click." |
| Crackle | count of short broadband spikes (decides whether step 3 runs) | "Crackle: move the mic off the table or away from your mouth." |
| Shaky voice | F0 tremor energy at 4 to 8 Hz; chips say "steady" or "shaky" | "Shaky: breathe in, drop your shoulders, read it slower. Steady my voice will smooth what is left." |
| Breath and mouth clicks | short loud bursts in the pauses | "Breathe between sentences, not in them." |

Tip wording lives in one small table in the Python module so it can be tuned without touching the UI.

## Cleaning and "auto tune" (the Python script)
`pipeline/scribble/recording.py`, runnable alone as `python -m pipeline.scribble.recording clean <in> <out>` and used by the stage. Per approved take:
1. Trim to the speech (keep 120 ms of room around it).
2. `highpass=80`, then `afftdn` (FFT denoise) seeded with the room-tone floor, plus a light gate; no new library.
3. **Repair crackle** (mic crackle, mouth clicks, small clipping): ffmpeg `adeclick` then `adeclip`, plus a de-esser (`deesser`) for harsh "s" sounds. Only runs when the take report finds crackle (a count of short broadband spikes), so clean takes are untouched.
4. **Steady a nervous voice.** Nerves show up as pitch tremor (a 4 to 8 Hz wobble in F0), a rising pitch at line ends and breathy, uneven volume. Using Praat (already installed, same route as `flatten_pitch`): low-pass the F0 contour at about 3 Hz, which removes the wobble but keeps the real intonation, then pull each line's median pitch to the session median so every line sits at the same level. Then even the volume with a gentle `acompressor` and one `loudnorm`. Strength is one slider, "Steady my voice" (off / light / strong, default light), applied at compile time, so you can compile again with a different strength without re-recording.
   Ceiling: this smooths a shaky voice, it cannot make a very shaky voice calm, and it cannot fix pace or wording. The after-take tips do that part ("Slow down, you rushed the last sentence"). It is not musical auto-tune, and real note-snapping is not planned.
5. Optional on top: the series voice preset (`voicefx`) as for TTS.
6. Join with `tts.stitch` using the line gap and `@pause`; one `loudnorm` over the whole voice; encode with `MP3_ARGS` to `voice.mp3`; write `voice-tts.json` (same fields, `speaker`/`voice` set to "recorded").

## Storage
```
<part>/recording/room.wav
<part>/recording/line-017.webm      raw take (browser MediaRecorder output; ffmpeg decodes it)
<part>/recording/state.json         per line: text sha, status taken|approved, duration, report
```
A line whose text changed since the take (sha differs) shows "line changed, record again" and is excluded from the compile. Raw takes are kept until the part is deleted; the cleaned audio is not stored (recompiled on demand). One take per line: re-recording overwrites (no take history).

The browser opens the mic with `echoCancellation`, `noiseSuppression` and `autoGainControl` all **off**: the Python cleaner does that job, consistently, and gain stays predictable.

## API (new, in `api/part_routes.py` or a small `api/record_routes.py`)
- `GET  /api/series/{slug}/parts/{part}/recording`: lines with text, status, report.
- `PUT  .../recording/room`: raw body, the room tone.
- `PUT  .../recording/lines/{line}/take`: raw body (like `put_voice`, no multipart); stores it, runs the report, returns it with Whisper's word times.
- `POST .../recording/lines/{line}/approve` and `/reject`.
- `POST .../recording/compile`: starts the `record` stage as a job (progress per line in the job drawer). Refuses if any line is not approved. If voice.mp3 exists and is not the previous compile's output, ask to replace (same confirm as Upload).

New stage `record` (`stages/record.py`: `INPUTS = script-for-tts.txt, story.md, recording/state.json`, `OUTPUTS = voice.mp3`) so staleness and hashes behave like `tts`. It is only started by the Compile click, never by Run, like Make voice.

## Build order
1. `recording.py`: report (Whisper, pitch, level, noise, edges), clean, smooth, compile, plus the `clean` CLI. Tests: `pipeline/tests/test_recording.py` with synthetic audio (sine plus noise) for report and clean, and a stand-in line set for compile. Run only that file.
2. Stage `record` and the `pin_to_lines` check above.
3. API routes and `web/src/api` client and types. Extend `api/tests/test_api.py` for state transitions (take, reject, approve, changed text, compile refusal).
4. `RecordVoice.vue` and a `lib/recordLines.ts` helper (line status, resume point, glow word weights) with vitest; wire the button in the Voice tab and `partSteps` copy.
5. Docs: `docs/USAGE.md` Voice section; CHANGELOG.

Testing: typecheck + vitest + the one pytest file, then the creator tries it in the browser (no browser automation, no full suites).

## Gaps closed (review of 2026-12-08)
1. **A recording is never overwritten by TTS.** The compile writes `voice-tts.json` with `"source": "recorded"`. The tts stage refuses to replace a voice.mp3 whose manifest says recorded (it must be moved to `voice-recorded.mp3` or the recording deleted on purpose first). Test: compile, switch to TTS, run the tts stage, expect a StageError and an unchanged mp3.
2. **Reader text.** It shows the story's own words, not the respelled `script-for-tts.txt`. Whisper is compared against the respelled script (what is meant to be said); a word whose respelling differs from the story word is never flagged `wrong`.
3. **Whisper is advisory.** `base.en` mishears invented names. Word checks show as a tip and red words only; they never block Next. A per-part "ignore these words" list is not built; add it if names keep false-flagging.
4. **Lines.** Silent lines (`tts.is_silent`) are skipped in the reader. `@pause` sets the gap before a line in the compile; `@voice-speed` and `@pace` set the pace target for the pace check.
5. **Microphone.** The device picker, the "Steady my voice" strength and Start over live on the Voice tab (saved in `state.json`), not in the reader. A denied permission or a missing mic shows a plain message with the browser's fix, and the reader does not open.
6. **Uploads.** Each take uploads the moment it stops; on failure the tip line says so and Record is replaced by Retry upload (the take is held in memory). A refresh loses nothing that was uploaded.
7. **Start over** on the Voice tab, with a confirm; it deletes `recording/` only, never voice.mp3.
8. **Steady my voice** strength is stored per part and applied at compile; compiling again with another strength needs no re-recording.
9. **Compile is a job** through the existing runner, with the "no edits during jobs" rule: the Compile button is disabled while another job runs.
10. **Accessibility.** The tip line is an `aria-live="polite"` region; all four buttons are real buttons with visible focus and the keys above; contrast gold on the dark background is at least 4.5:1.
11. **Docs.** `docs/USAGE.md` gets a Voice recording section, the in-app tour (`Tour.vue`) a short step, and CHANGELOG an entry.

## Left out on purpose
- Live speech recognition glow (above), take history and A/B, multi-speaker recording (per-cast pitch shifting), mobile recording, a denoise ML library (afftdn is enough until a real noisy take proves otherwise).

## Decisions (2026-12-08)
- "Auto tune" means repairing a nervous or crackly voice (steps 3 and 4 above), not musical pitch correction.
- Cast lines are recorded in the same session by the creator. The reader shows the speaker's name above each cast line; the voice is the creator's own, not changed per character in v1. A line's `speaker` is kept in `voice-tts.json` so a per-cast pitch shift can be added later.
