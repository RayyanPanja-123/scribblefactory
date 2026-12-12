"""scribblefactory web API. Run from the repo root: uvicorn api.main:app --host 127.0.0.1 --port 8765

Localhost only, no auth. Files on disk are the source of truth: every read goes to the library, every write
goes through the CLI commands / pipeline io helpers, and long work runs as CLI subprocesses on one worker thread.
Write docs/openapi.json: python -m api.main
"""

import contextlib
import json
import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from api.core import OPENAPI, ROOT, all_series, parts_of
from api.jobs import load_jobs
from api.settings_routes import drop_ai_settings
from pipeline.scribble.io import part_dir_of
from pipeline.scribble.stages import render as render_stage
from pipeline.scribble.stages.runner import recover_stuck


@contextlib.asynccontextmanager
async def lifespan(_app):
    startup()
    yield


app = FastAPI(title="scribblefactory", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"])



def startup() -> None:
    """API start: jobs from .jobs.json, then every part's stuck stages and stale render locks (orphan workers)."""
    notes = load_jobs() + drop_ai_settings()
    for d in all_series():
        for pid, p in parts_of(d):
            pdir = part_dir_of(d, pid)
            notes += [f"{d.name} {pid}: {n}" for n in render_stage.clear_stale_lock(pdir)]
            notes += [f"{d.name} {pid}: {n} was left running: marked failed (interrupted)" for n in recover_stuck(pdir)]
    for n in notes:
        print(f"startup: {n}", flush=True)


from api import (  # noqa: E402
    ai_routes,
    captions,
    cast_routes,
    catalogs,
    events,
    film_routes,
    jobs,
    mcp_http,
    overview_routes,
    package_routes,
    part_routes,
    record_routes,
    series_routes,
    settings_routes,
    sounds,
    tts_routes,
)

for _module in (ai_routes, overview_routes, series_routes, part_routes, cast_routes, package_routes, catalogs, sounds,
                settings_routes, captions, jobs, events, tts_routes, record_routes, film_routes, mcp_http):
    app.include_router(_module.router)


# ---------------- web app (production: scripts/serve.sh builds web/dist and sets SCRIBBLE_SERVE_WEB=1) ----------------

DIST = ROOT / "web" / "dist"


@app.get("/{path:path}", include_in_schema=False)
def web_app(path: str):
    """web/dist files, and index.html for every other non-API path (the Vue router uses HTML5 history)"""
    if os.environ.get("SCRIBBLE_SERVE_WEB") != "1" or path.split("/")[0] == "api" or not (DIST / "index.html").is_file():
        raise HTTPException(404, "not found")
    f = (DIST / path).resolve()
    if path and f.is_relative_to(DIST.resolve()) and f.is_file():
        return FileResponse(f)
    return FileResponse(DIST / "index.html")


# ---------------- openapi ----------------

def openapi_text() -> str:
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


def dev() -> None:
    """npm run dev's backend: scripts/dev.sh runs this under watchfiles, which restarts it on code changes. Not
    uvicorn --reload: on Windows that restarts its worker with a console-wide Ctrl+C, which stops Vite and npm too."""
    import uvicorn
    # LAN binding is intentional: the Instagram QR handoff is scanned by a phone on the same network.
    uvicorn.run(app, host=os.environ.get("HOST", "0.0.0.0"), port=int(os.environ.get("PORT", "8765")))


if __name__ == "__main__":
    OPENAPI.write_text(openapi_text(), encoding="utf-8", newline="\n")
    print(f"wrote {OPENAPI}")
