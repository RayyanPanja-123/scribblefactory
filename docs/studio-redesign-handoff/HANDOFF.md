# Studio app redesign — handoff for Claude Code

Source of truth: the `.dc.html` files in `design/`. Each is one screen or component.
Markup is plain HTML with inline styles. `{{x}}` holes are filled by the `renderVals()` script at the bottom of each file. Read that script for the sample data and the theme palette.

## Files
| File | What |
|---|---|
| `Main.dc.html` | IA, nav map, shell anatomy, rationale table |
| `Tokens.dc.html` | Colors (light/dark + contrast), type, spacing, radius, elevation, component inventory |
| `Patterns.dc.html` | List page, editor page, Generate-with-AI modal, empty, error, job drawer, shell states |
| `Sidebar.dc.html`, `Topbar.dc.html`, `PartHeader.dc.html` | Shared shell components |
| `Overview`, `SeriesDetail`, `PartStory`, `PartVoice`, `PartStills`, `PartFinal`, `Review`, `LibraryProps`, `Settings` (`.dc.html`) | Screens. `theme` prop = `light` / `dark` |
| `*-dark.dc.html` | Wrappers that render a screen with `theme="dark"`. Ignore when implementing |
| `canvas.json` | Board layout only |

## Theme tokens (CSS custom properties)
Every root sets: `--desk --side --sheet --raised --sunk --ink --ink-2 --ink-3 --line --line-2 --or --or-t --or-bg --or-on --or-soft --bl --bl-t --bl-soft --ok --ok-soft --bad --bad-soft --shadow`.
Values for both themes are in the `P` object inside any screen's script.

- Raw orange `#e8692c` = marks/bars/borders only. Buttons use `--or-bg` + `--or-on`.
- Fonts: Inter (UI), JetBrains Mono (tags, timecodes), Kalam (scribble accents only).
- Radius: 4 tags · 7–8 buttons/inputs · 10 tiles · 14 cards · 999 pills.

## Implementation rules
1. Persistent sidebar (Studio / Library / Publish / System). Remove radial wheel and right-click menu.
2. Top bar: breadcrumb, job pill (SSE: running tag, progress, queued count, live/reconnecting), bell.
3. Theme switch: Light / Dark / System in sidebar footer.
4. Every list page: same header + inline search + status select.
5. All Library pages = list rail + editor + live preview + "Generate with AI" modal.
6. Part steps = PartHeader + work area + one action bar with a single primary action.
7. Approvals are one-way: confirm dialog before approve.
8. No hover-only controls. Visible focus ring (2px `--bl`, offset 2px). Respect `prefers-reduced-motion`.
9. Never show DB IDs; show slugs in mono (`kite-hill/p03`).
10. Desktop + large tablet only. At < 1180px stack right panels under main.

## Suggested prompt
> Read `HANDOFF.md` and the files in `design/`. Implement the shell first (Sidebar, Topbar, theme tokens) in our stack, then migrate pages screen by screen. Match spacing, colors and copy from the `.dc.html` files. Ask before changing any data model.
