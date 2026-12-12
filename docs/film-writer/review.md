# Reviewing a film: stills, fixes, the final

A film is judged by **looking at it**. A `shots.json` with no checker errors is only valid, not good. Always draw stills (Film tab: "Draw a still" for one shot, or the Stills step for a contact sheet of the whole film at 1 frame per second) and look at every shot.

## Checklist for each still
1. **Readable in one second?** Is it clear what the sentence is about? The hero prop big, centred in the upper-middle, in focus of the camera.
2. **In frame?** The 9:16 frame is narrow. Is anything cut off at the sides? Is the person visible, not hidden behind a prop?
3. **The caption band** (about 42%-60% of the height) is covered by captions in the final: nothing important there (labels, counters, faces).
4. **Empty?** Large flat areas of sky or floor mean the set is bare: add background props (masts, houses, a planet), a second layer, light beams, a glow.
5. **Lighting and colour**: too dark to read? Washed out (a glow sprite or beams too close to the camera blow the frame white)? Does the colour code match the rest of the film?
6. **The cast**: the right pose and face for the line? An arm pose that the art cannot draw (one arm high) shows up as both arms; fix with armR 0.9-1.8.
7. **The text**: labels spelled right, numbers match the narration, big enough (tag `size` 80-130), not overlapping each other.
8. **Variety**: put the stills side by side: do two neighbours look the same? Change the stage, the framing or the camera direction.
9. **Camera**: is the move visible but calm? A move that ends with the subject leaving the frame, or starts inside a wall, is wrong. Check the first and the last second of the shot (draw stills at both ends by splitting temporarily, or compare the neighbouring shots).

## Fix recipes
| problem | change |
|---|---|
| subject too small | move the camera closer (smaller z), or lower fov (44 -> 36) |
| subject cut off at the sides | step back, bring props together (x within about 2.2), raise fov |
| bare background | add 2-3 cheap props at z -6..-20; a `glow`; a `waveRings` |
| label hidden by captions | move the tag to y 4-5 (above the head), or higher |
| frame blown white | lower the glow's `s`, `op`; move `beams` further back (z -14 or less); lower `post.bloom` to 0.4 |
| two shots look alike | change the stage's colours, the camera side (x sign), or the prop |
| shot feels static | longer camera path (more distance between points), a drift of 0.02-0.04, animate a prop |
| a number is wrong | change the `count` values; the narration is the authority |

## After fixing
Save, draw the still again, look again. When every shot reads and the whole film flows, **tell the writer it is ready for their review of the stills**. You never approve stills or the final yourself. After they approve: render (a long step; do not edit the film while it renders: an edit makes the frames stale and the render starts over), audio, finish.

## The final
The finish step writes `qa.json` (frame count, loudness near -14 LUFS, true peak below -1 dB, dimensions). Listen to the audio, watch the captions line up with the voice at a few points, and report honestly what you did not watch or listen to.
