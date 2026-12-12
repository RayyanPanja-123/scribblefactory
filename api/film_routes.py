"""The Film tab: read and write a film part's shots.json (docs/film-format.md), check it, render a still of one shot.

The file is the source of truth (film/<series>/<part>/shots.json); the checker is film/tools/spec.mjs, the one the pipeline
runs too, so the tab and the pipeline can never disagree about what is valid."""

import json
import re
import subprocess

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from api.core import part_path, series_path
from api.events import publish
from api.jobs import check_free
from pipeline.scribble.io import atomic_write_text, load_part, load_series
from pipeline.scribble.stages import film
from pipeline.scribble.stages.runner import StageError

router = APIRouter()
STILL = "edit-still.png"


class SpecBody(BaseModel):
    spec: dict


class StillBody(BaseModel):
    shot: str


def _part(slug: str, part: str):
    pdir = part_path(slug, part)
    if load_part(pdir / "part.json").engine != "film":
        raise HTTPException(409, "this part uses the stick engine: switch it to film first")
    return pdir


def _run(args: list, timeout: int) -> subprocess.CompletedProcess:
    try:
        return subprocess.run([str(a) for a in args], capture_output=True, text=True, timeout=timeout, encoding="utf-8", errors="replace")
    except subprocess.TimeoutExpired as e:
        raise HTTPException(504, f"{args[1]} took longer than {timeout} s") from e


def _check(pdir) -> dict:
    """errors and warnings of shots.json, from the same checker the pipeline runs"""
    f = film.film_dir(pdir)
    if not (f / "film.json").is_file():
        film.sync_config(pdir)
    r = _run([film.node(), film.FILM / "tools" / "spec.mjs", "check", film.film_id(pdir)], 60)
    lines = (r.stdout or "").splitlines()
    out = {"errors": [l[6:] for l in lines if l.startswith("ERROR ")], "warnings": [l[6:] for l in lines if l.startswith("warn  ")]}
    if r.returncode not in (0, 1):
        out["errors"].append((r.stderr or r.stdout or "the checker crashed").strip()[-300:])
    return out


def _sentences(pdir) -> list[dict]:
    """the script as the film format sees it: sentences of the recorded voice (a sentence ends at a word ending . ? !)"""
    f = pdir / "phrases.json"
    if not f.is_file():
        return []
    out, cur = [], []
    for w in json.loads(f.read_text(encoding="utf-8")).get("words", []):
        cur.append(w)
        if re.search(r"[.?!][\"')]*$", w["text"]):
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return [{"n": i + 1, "text": " ".join(w["text"] for w in s), "start": s[0]["start"], "end": s[-1]["end"]} for i, s in enumerate(out)]


def _sfx_ids() -> list[str]:
    f = film.REPO / "library" / "sfx" / "sfx.json"
    if not f.is_file():
        return []
    d = json.loads(f.read_text(encoding="utf-8"))
    return sorted(s["id"] for s in (d.get("sfx") if isinstance(d, dict) else d) or [])


@router.get("/api/series/{slug}/parts/{part}/film")
def film_detail(slug: str, part: str):
    pdir = _part(slug, part)
    f = film.film_dir(pdir) / "shots.json"
    spec = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None
    kits = json.loads((film.FILM / "catalog" / "kits.json").read_text(encoding="utf-8"))["kits"]
    cast = [{"id": c.id, "name": c.name} for c in load_series(series_path(slug) / "series.json").cast]
    hand = (film.film_dir(pdir) / "shots.js").is_file() and spec is None   # a hand-written film: nothing for this tab to edit
    return {"spec": spec, "hand_written": hand, "sentences": _sentences(pdir), "kits": kits, "cast": cast, "sfx": _sfx_ids(),
            "diagnostics": _check(pdir) if spec else {"errors": [], "warnings": []},
            "stills_ready": (film.work(pdir) / "timemap.json").is_file(), "has_still": (film.work(pdir) / STILL).is_file()}


@router.put("/api/series/{slug}/parts/{part}/film")
def film_save(slug: str, part: str, body: SpecBody):
    """saves shots.json (even with mistakes in it: the answer lists them) and makes the part's stages see the change"""
    pdir = _part(slug, part)
    check_free(slug, part)
    if load_part(pdir / "part.json").approvals.final.approved_at:
        raise HTTPException(409, "the final is approved: a change here would no longer match it")
    d = film.film_dir(pdir)
    d.mkdir(parents=True, exist_ok=True)
    if (d / "shots.js").is_file() and (d / "shots.js").read_text(encoding="utf-8") != film.STUB:
        raise HTTPException(409, f"{film._rel(d)} has a hand-written shots.js: this tab edits data films only")
    atomic_write_text(d / "shots.json", json.dumps(body.spec, indent=1, ensure_ascii=False) + "\n")
    try:
        film.sync_config(pdir)
    except StageError as e:
        raise HTTPException(409, str(e)) from e
    publish("part-changed", {"slug": slug, "part": part})
    return {"diagnostics": _check(pdir)}


@router.post("/api/series/{slug}/parts/{part}/film/still")
def film_still(slug: str, part: str, body: StillBody):
    """one frame from the middle of a shot, saved shots.json as it is on disk; needs the Shots step (retimed voice, keyed cast) done"""
    pdir = _part(slug, part)
    check_free(slug, part)
    w, fid = film.work(pdir), film.film_id(pdir)
    if not (w / "timemap.json").is_file():
        raise HTTPException(409, "run the Shots step first: the voice has to be retimed before a still can be drawn")
    t = _run([film.node(), film.FILM / "tools" / "spec.mjs", "at", fid, body.shot, "mid"], 30)
    if t.returncode != 0:
        raise HTTPException(404, f"no shot {body.shot!r} in the saved film (save first)")
    out = w / "edit-still"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.png"):
        old.unlink()
    r = _run([film.node(), film.FILM / "tools" / "film.mjs", "shoot", fid, 540, t.stdout.strip(), out], 120)
    pngs = sorted(out.glob("*.png"))
    if r.returncode != 0 or "PAGEERR" in (r.stdout or "") or not pngs:
        raise HTTPException(500, ((r.stderr or r.stdout or "").strip()[-600:]) or "the still was not drawn")
    pngs[0].replace(w / STILL)
    return {"ok": True}


@router.get("/api/series/{slug}/parts/{part}/film/still.png")
def film_still_file(slug: str, part: str):
    f = film.work(_part(slug, part)) / STILL
    if not f.is_file():
        raise HTTPException(404, "no still yet")
    return FileResponse(f, media_type="image/png", headers={"Cache-Control": "no-store"})
