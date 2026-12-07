# Cinematic camera + world animation (from the "road" video analysis)

Source: 3294 frames (1080x1920, 9:16) of a stickman explainer, sampled every 55 frames (2026-12-07). Flat inked
stickmen in a real 3D world, one continuous camera, a world that builds itself on screen.

## What the video does

**Camera**
- One continuous camera; no hard cuts between unrelated shots. Dive from sky to road, fly along it, pull back to a
  country-wide shot.
- Heavy speed blur (radial / directional) on every fast move; whips and zooms hide scene joins.
- Camera tied to a vehicle: behind or in front of the car, driver's face over the hood, road in vanishing-point
  perspective.
- Scale contrast: tiny stickman under a giant golden statue, then a full-country aerial.
- Map-to-world transition: push into the tabletop map, the same layout becomes the real landscape.

**World**
- Flat inked characters in a rendered 3D world: soft shading, volumetric clouds, depth haze, real cast shadows.
- The world builds itself on screen: red line -> asphalt -> barriers -> lamps -> flower beds, each within a few frames.
- Dense props (cones, buckets, hay bales, power poles, tulip beds, steamroller, trucks, cars) for scale and depth.
- Consequences shown: truck through a barrier into the wheat, road collapse with dust and debris, dirt splotches left
  on the stickmen afterwards.
- Palette: saturated sky blue, wheat yellow, grass green, red as the single accent.

**Pacing / text**
- One word at a time, bold white with black outline, fixed at screen centre so the eye stays put while the camera moves.
- Face changes every beat (smug, furious, shocked, bored), readable even in blurred frames.
- A new shot or camera move every 1-2 s; no static shot held longer than a beat.

## Gaps against our engine (already have: timed camera paths, roads, scenery, popin, camshake, debris)

1. **Speed-blur post effect** driven by camera velocity (radial for dives/zooms, directional for pans and flights).
2. **Build-up sequence primitive**: props pop in staggered along a road or line (`@build` style), cheap per item.
3. **Vehicle-mounted camera**: camera rides a vehicle with the driver framed over the hood. Pairs with the planned
   vehicles item in [[idea-custom-actions-vehicles-animals]].
4. **Map-to-world match transition**: tabletop map push-in that resolves to the same layout in the world. Pairs with
   [[plan-connected-worlds]] (worlds already have places and routes).
5. **Impact emitters and wear**: dust cloud + debris on impacts and collapses; dirt/dust splotches that stay on
   characters afterwards.
6. **Scale-contrast shots**: giant landmark pieces plus a camera path that goes ground -> aerial in one move
   (needs the endless ground/sky from connected-worlds phase 0).
7. **Pacing check**: Story Validator warning when a shot runs longer than ~2 s with no camera move or face change.
8. **Look presets**: the video's palette (blue/yellow/green + one red accent) as a style preset; see
   [[idea-custom-art-styles]].

## Order (suggested; each ships alone)

1. Speed blur (1): one post pass, biggest visual win per line of code.
2. Impact emitters + wear (5): reuses debris/popin.
3. Build-up primitive (2).
4. Vehicle camera (3), then scale-contrast shots (6).
5. Map-to-world transition (4) after connected-worlds phases land.
6. Pacing check (7) and look preset (8) last.

Done (untested in the browser): no camera cuts (`@flow on`, engine glide across shot boundaries) and speed blur (item 1,
style.js `camera.blur`, main.js `speedBlur`; only on fast-move frames, one extra probe draw each). Impact emitters + wear (item 5): `@fx dust` kind (fx3d.js) and automatic dust on a cast hit by `@fx dust|debris|explode on <cast>` (main.js `dirtStains`); no way to wash it off yet. Build-up primitive (item 2): `@fx build <kind>` (story.builds; world.js tags `userData.buildable`, main.js `applyBuilds`); custom sets only. Vehicle camera (item 3): `@cam on <item> mount front|behind` (main.js `mountPose`, Camera.mount). (Speed blur once also read travel-shot scroll speed and `@flow` glides; both removed 2026-12-07, they blurred every car shot.) Pacing check (item 7): storycheck `staging()` warns on a run of narration over 6 s with no on-screen change (a script-level check; the planner itself already cuts every 1.5 s). Look preset (item 8): style.js preset `vivid` (set it with `set-style <slug> --preset vivid`). Map-to-world transition (item 4): `@transition zoom` (main.js `blend`) plus the existing `@cam wide descend on world`; the tabletop map is an ordinary World Item the author draws (nothing generates a miniature of the world). Everything on the plan is done; none of it is seen in the browser yet.
