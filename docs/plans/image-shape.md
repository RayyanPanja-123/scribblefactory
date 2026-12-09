# Image shape for World Items

Goal: a card item shows a picture per state (`when: ["got"]`), so one object (a computer) can switch between banners.

## Design
- `ItemShape.shape: "image"` (not on creatures). Fields: `pts` = 2 corners like `rect`, `src` = asset name, `when`, `layer`, optional `width` (ink frame).
- Files live in `library/images/objects/<object-id>/<name>.png`. The item JSON stores only `src`.
- The engine preloads every `src` before a shot renders; `drawShapes` then draws synchronously with `g.drawImage`.
  render.mjs serves the library's `images/` folder at `/lib/`.

## Steps
1. Schema: `image` shape, `src` field, validators (needs src, 2 points, no r/ry); regenerate `docs/openapi.json`.
2. Upload API: `POST/GET/DELETE /api/objects/{id}/images/{name}`, raw body, png/jpg/webp, <= 2 MB, downscaled to <= 1024 px; delete refused while a state uses it.
3. Engine: preload into a Map, draw in `drawShapes`, count toward `CACHE_MB`.
4. Editor: "Image" shape type with file picker and rect handles; preview via the existing preview-state chips. Show names, never DB ids.
5. Checks: schema validator unit test + one engine fixture. No full suites.
6. Docs / AI guides / capability manifest.

## Risks
- Staleness hashing must include image bytes, or a changed banner will not re-render.
- Export / share must carry the images.
- Do not edit api/pipeline while a job runs (dev reload kills it).
- Official banners are copyrighted art: private use only unless checked.

## Skipped
Animated images, cropping/filters, per-pixel lighting on images.

## Status (2026-12-09)
Done: 1 schema, 2 upload API (PUT/GET/DELETE `/api/objects/{id}/images/{name}`), 3 engine (library.js `loadImages`, `drawShapes`, render.mjs `/lib/`), 4 editor (Drawing: "pictures (one per state)" + a Pictures section), 5 py tests (schema, API).
Not done: an engine render test for an image state; stage hashing / export carrying library/images (check before sharing a series); AI guides (step 6, left out on purpose: the story AI never authors pictures).
