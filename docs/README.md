# docs

- [USAGE.md](USAGE.md): making a video, step by step, with every story directive.
- [STORY_GUIDE.md](story-writter/STORY_GUIDE.md): self-contained guide to share with any AI so it writes valid story.md files.
- [story-writter/](story-writter/): the guide's step rules (tts, library, cast, script); the app joins them with STORY_GUIDE.md.
- [story-package.md](story-package.md): the legacy Story Package format for whole-series imports.
- [hero-shots.md](hero-shots.md): `@hero` shots: a custom Three.js scene per shot (module contract, helpers, determinism rules).
- [style.md](style.md): the renderer's art style config (`engine/page/style.js`): every tunable in one place.
- [backlog.md](backlog.md): known gaps and ideas.
- [future-desktop-app.md](future-desktop-app.md): plan for packaging ScribbleFactory as a self-contained desktop app.
- [brief.md](brief.md): the project brief and build order.
- [design.md](design.md): the dashboard design system.
- [reference-engine.md](reference-engine.md): notes on the borrowed engine parts.
- `schemas/`, `openapi.json`: generated from the models (`python -m pipeline.scribble.schemas.export`, `python -m api.main`).
