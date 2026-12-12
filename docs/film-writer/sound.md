# Film sound design

The mix is: the recorded **voice** (always on top), **sound effects and ambience** from the library, and a little **synthesized music** (pads, plucks, a kick). Everything under the voice is ducked automatically (the voice never gets buried); the whole mix is normalised to about -14 LUFS. You only decide **what** plays **when**. Library sounds are quiet on purpose (global gain 0.4); the gains below are relative to that.

## Two places to write sound
- In a shot: `"sfx": [{ "id": "click", "at": "+0.5", "gain": 0.6 }]`. `"+0.5"` is 0.5 s after the shot starts. For a hit that belongs to what one shot shows.
- In the film's top-level `"audio"` list, for everything that spans shots (ambience under a scene, risers, music):

| op | fields | what it does |
|---|---|---|
| `cue` | `id`, `at` (time or list of times), `gain`, `dur`, `skip`, `fo` (fade out), `fi`, `rate` (0.8 = lower and slower), `until` | one hit at a time; with `until` it **ends** at that time (a riser that peaks on the beat) |
| `loop` | `id`, `from`, `until`, `gain`, `fi`, `fo` | an ambience or tension bed repeated between two times |
| `pad` | `notes` (MIDI numbers), `at`, `dur`, `gain`, `fi`, `fo` | a soft held chord |
| `pluck` | `note` (MIDI), `at`, `gain`, `dur` | one plucked note; give lists for `note` and `at` to play a run |
| `kick` | `at`, `gain` | a low thump |

Times are numbers of seconds on the recorded voice, or anchors: `"s3"` (the cut before sentence 3), `"s3+0.4"`, `"s3.end"`, `"w12"` (the start of word 12), `"end"`.

## How to design it
1. **Ambience per place**: a `loop` of crickets for a night hill, ocean for the sea, fire crackle for heat, wind for open ground; gain 0.2-0.4, fade in/out 0.3-0.6 s, cut to the shot boundaries.
2. **A hit on each visible event**: a click when something connects, a pop/sparkle when something appears, a whoosh on a fast camera move or cut (rate 0.8 for a heavier one), a glitch or wrong/error when something fails.
3. **Build and release**: a `riser` / `riser_2` / `reverse_cymbal` with `until` = the impact time, then `bass_impact`, `bass_drop` or `impact_boom` on the beat. This is the main tool for "it gets bigger".
4. **Tension bed** under an escalation: `tension_drone` as a loop, gain 0.28-0.3, fade 0.5-0.8.
5. **Music is a texture, not a tune**: low pads on tension (MIDI 38, 45, 50 or 36, 43, 48) every 2.5-3 s with gain 0.12; a bright chord (72, 76, 79, 84) for relief or the final beat.
6. **Silence is a sound**: drop the bed on the saddest line; let a single hit land in nothing.
7. **Do not cover the voice**: one or two sounds per sentence is plenty; no long loud loops under narration (a loop above 0.45 gain is too much).
8. Everything you name must exist in the list below. Never invent an id.

Example (a night start, a wifi connection, an escalation with a riser into an impact):
```json
"audio": [
  { "op": "loop", "id": "crickets_night", "from": "s1", "until": "s3", "gain": 0.25, "fi": 0.3, "fo": 0.6 },
  { "op": "cue", "id": "riser_2", "until": "s7.end", "gain": 0.6, "fo": 0.02, "dur": 1.6 },
  { "op": "cue", "id": "bass_impact", "at": "s7.end", "gain": 0.7 },
  { "op": "pad", "notes": [38, 45, 50], "at": "s4", "dur": 3.2, "gain": 0.12 },
  { "op": "pluck", "note": [72, 76, 79], "at": ["s9", "s9+0.25", "s9+0.5"], "gain": 0.2 }
]
```

## The sounds (live: id: what it is for)
