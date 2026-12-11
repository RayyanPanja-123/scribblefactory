> **Whole web app (2026-12-11):** `/mcp` also lists `list_endpoints` and `call_api`, so an AI can do everything the web app does (create series, parts, cast, library items, sounds, approve, render jobs, delete). GET always works; POST/PUT/DELETE only with `SCRIBBLE_MCP_WRITE=1` on the API process. Not supported: binary uploads (audio, images). `/api/events` is refused (live stream).

> **Status (2026-12-08):** phase 1 (local) is built, with one change from the plan below. The Story Writer page was retired on
> 2026-11-19, so there is no package inbox or import. The AI hands over **per-part drafts** instead (`PUT .../parts/{part}/ai-draft`,
> shown as "From AI" on the part page). Tools: get_story_guide (stage, tts, script, cast, library), get_library_list, list_series,
> get_series, get_part, check_part, submit_part_draft; prompt stage_part. Code: `api/mcp_http.py`, `api/ai_routes.py`,
> `tools/mcp/scribble_story.py`. Not built: phase 2 (remote auth + tunnel), and checking a draft before it is saved
> (the Story Validator reads a saved story.md only).

> **Write tools (2026-12-08):** with `SCRIBBLE_MCP_WRITE=1` set on the **API process** (e.g. `SCRIBBLE_MCP_WRITE=1 npm run dev`), `/mcp` also lists
> `create_part`, `add_cast`, `add_library_items` (props, sets, creatures, actions, wardrobe, objects) and `save_part_story`. They only add: a taken id or an
> existing cast id is refused, nothing is overwritten, and items are refused while a render job runs. Off by default; never delete or render.

# MCP connector for story authoring from any AI console

## Context
Today a story takes a copy-paste loop: the user copies the Story Guide (`storyGuide()` in `web/src/lib/storyGuide.ts`) and the library list (`libraryRecords()`) into a chat AI, then pastes the finished Story Package into the Story Writer page. This plan lets the AI pull the guide and live library itself, check its own package, and hand it over for review, with no copying. It serves the goal in [[goal-engine-independence]] and replaces the paste step described in [[idea-story-guide-live-records]].

What exists: `tools/mcp/scribble_api.py` is a generic stdio server (`list_endpoints`, `call_api`) registered in `.mcp.json`. It is developer plumbing: the AI has to know the API, and the guide and library list are not reachable through it because both are assembled in the browser bundle.

Decisions (confirmed): local stdio first, remote HTTPS second. The AI authors and validates; the user approves import in the dashboard. Render and publish stay out of the connector. ClickUp is skipped (no `CLICKUP.txt`).

## Architecture: one implementation, two transports
- **`api/mcp_http.py`** (new): stateless JSON-RPC at `POST /mcp` (MCP streamable HTTP, plain JSON replies, no SSE). It holds the tool, resource and prompt definitions and calls the library and package code in-process. The `handle()` shape in `scribble_api.py` is the starting point.
- **`tools/mcp/scribble_story.py`** (new, about 25 lines, stdlib): the stdio bridge. It reads JSON-RPC lines on stdin, POSTs each to `$SCRIBBLE_API/mcp`, and writes the reply to stdout. This is what Claude Desktop, Claude Code and Cursor launch. Add it to `.mcp.json` next to `scribble-api`, which stays as the developer tool.
- **Remote (phase 2)** reuses the same `/mcp` route and adds auth; no second implementation.

## Server-side prerequisites (the guide and library list must move out of the browser bundle)
- **`api/ai_routes.py`** (new): `GET /api/ai/guide?topic=` concatenates `docs/story-writter/*.md`, `docs/story-package.md` and `docs/schemas/*.json` in the same order as `storyGuide()`. `GET /api/ai/library-list` is a Python port of `libraryRecords()`. It reuses the existing catalog and series loaders (`api/catalogs.py`, `api/series_routes.py`, `lib()` from `api/core.py`), not new queries.
- **One source of truth:** make `copyLibraryList()` and `storyGuide()` in the web app call these endpoints and delete the TypeScript assembly. Otherwise the two copies drift. A small pytest checks that the library list contains every set, prop and cast id from the catalogs.
- **Review inbox:** `POST /api/packages/inbox` stores a validated package as pending. `GET /api/packages/inbox` lists them. The Story Writer page shows "From AI: <title>" and opens it in the existing Review flow, where the user approves each item and then imports. It writes nothing to the library. Check how the SQLite migration (see [[sqlite-db-migration]]) stores state before choosing a table or a file under `library/`. Reuse `package.parse` and `package.summary` from `pipeline/scribble/package.py`.

## MCP surface
Tools (all carry `readOnlyHint`, except `submit_package`, which only writes to the inbox):
- `get_story_guide(topic?)`: `full`, `tts`, `library`, `cast`, `script`, `stage`, `package` or `schemas`. The full guide is large, so topics keep the AI from loading everything at once.
- `get_library_list()`: sets, props, creatures, actions, wardrobe, sfx, world items, cast and TTS voices.
- `list_series()` and `get_series(slug)`: cast, parts and status, so the AI can continue an existing series.
- `validate_package(text)`: wraps `POST /api/packages/validate`. It returns errors and warnings with section and line, so the AI fixes its own output.
- `check_part(slug, part)`: wraps `check-story` (the Story Validator).
- `submit_package(text)`: validates, and on success puts the package in the inbox and returns "ready for your review in Story Writer".
- Not exposed: import, delete, render jobs, settings. Import and delete mutate real library data; jobs are blocked while editing (see [[no-edits-during-jobs]]). Later, optional tools behind `SCRIBBLE_MCP_WRITE=1`, the flag the existing server already uses.

Resources: the guide topics and the library list as readable resources, for clients that attach resources.
Prompts: `write_story(title, parts)` starts the staged workflow from `STORY_GUIDE.md` (voice-mode question, TTS gate, plain vs full staging) and tells the AI to call `get_story_guide`, then `get_library_list` after the story is approved. Consoles show it as a slash command.

## Phase 2: remote
- Expose `/mcp` over HTTPS through a tunnel (Cloudflare Tunnel), never directly on `0.0.0.0` (`scripts/serve.sh` binds all interfaces today).
- Bearer token stored in settings and generated on demand in the Settings page. Reject a missing token, check the `Origin` header, cap request size (packages are large but bounded), and rate-limit.
- Ordinary remote connectors may require OAuth rather than a static token (claude.ai custom connectors, ChatGPT). **Verify each console's current auth requirement before building**; if OAuth is required, add a minimal single-user OAuth flow as its own step.
- The remote surface keeps the same read-only plus inbox tool set. No write flag is exposed remotely.
- Standalone exe build: the same endpoint ships with it; the bridge is the only extra file.

## Build order
1. `api/ai_routes.py` plus tests; switch the web app to it (typecheck and vitest only; no browser testing, the user checks it).
2. `api/mcp_http.py` with the six tools, resources and prompt; wire the router in `api/main.py`.
3. `tools/mcp/scribble_story.py` bridge and the `.mcp.json` entry.
4. Inbox endpoints plus the Story Writer "From AI" list.
5. A docs page `docs/plans/mcp-connectors.md` and a short "Connect your AI" section in `docs/USAGE.md` with copy-paste config for Claude Desktop, Claude Code and Cursor.
6. Phase 2 remote auth and tunnel.

## Verification
- Targeted pytest only (no full suite): new `api/tests/test_mcp.py` covers `initialize`, `tools/list`, `get_library_list` containing known ids, `validate_package` on a good and a bad package (`docs/test-scripts` likely has samples), `submit_package` rejecting an invalid package and writing no library files, and an unknown tool returning `isError`.
- Library-list check in `api/tests` against the catalogs; vitest and typecheck for the web change.
- Bridge smoke test: pipe `initialize` then `tools/list` JSON lines into `python tools/mcp/scribble_story.py` with the API running, and confirm replies.
- End to end: register the bridge in Claude Code, run the `write_story` prompt for a one-part story, confirm the package lands in the inbox, then review it in Story Writer.
- Test only against a copy of the library, never real data (see [[no-destructive-probes]]), and do not edit `api/` or `pipeline/` while a render job runs.
