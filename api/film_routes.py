"""The Film tab: read and write a film part's shots.json (docs/film-format.md), check it, render a still of one shot.

The file is the source of truth (film/<series>/<part>/shots.json); the checker is film/tools/spec.mjs, the one the pipeline
runs too, so the tab and the pipeline can never disagree about what is valid."""

import json
import re
import subprocess

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse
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


def _check(pdir, file=None) -> dict:
    """errors and warnings of shots.json (or of `file`, a draft), from the same checker the pipeline runs"""
    f = film.film_dir(pdir)
    if not (f / "film.json").is_file():
        film.sync_config(pdir, require_film=False)
    r = _run([film.node(), film.FILM / "tools" / "spec.mjs", "check", film.film_id(pdir), *([str(file)] if file else [])], 60)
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


def _val(v) -> str:
    return json.dumps(v, separators=(",", ":"), ensure_ascii=False)


def catalog_text(kits: dict) -> str:
    """the kit catalog as one short line per kit: what an AI (or a person) needs to pick and fill in a kit"""
    out = []
    for name, k in sorted(kits.items()):
        if k.get("status") != "lib" or k.get("kind") == "helper":
            continue
        c, d = k.get("ctor") or {}, k.get("drive") or {}
        args = [f"{a['name']}:{a['type']}" + (f"={_val(a['default'])}" if a.get("default") is not None else "") for a in c.get("positional", [])]
        args += [f"{n}:{o['type']}" + (f"={_val(o['default'])}" if o.get("default") is not None else "") for n, o in (c.get("options") or {}).items()]
        anim = [f"{a['name']}:{a['type']}" + (f" {a['range'][0]}..{a['range'][1]}" if a.get("range") else "") for a in d.get("args", []) if a["type"] not in ("time", "progress")]
        if d.get("method") == "generic":
            anim = ["opacity:number"]
        extra = (f" | attach: {', '.join(k['attach'])}" if k.get("attach") else "") + (f" | handles: {', '.join(k['handles'])}" if k.get("handles") else "")
        out.append(f"- {name} [{k['kind']}]: {k['summary']}\n    args: {', '.join(args) or 'none'} | animate: {', '.join(anim) or 'nothing'}{extra}")
    return "\n".join(out)


FORMAT_RULES = """A film is ONE JSON object: { "format": 1, "cast": [...ids used...], "shots": [...] }. It is drawn in 3D (vertical 9:16, Three.js) from KITS, never from code.

SHOT: { "id": "s01", "from": <time>, "stage": { "use": "<stage kit>", ...stage options, "drive": {...} }, "props": [...], "cast": [...], "camera": {...}, "post": {...}, "sfx": [...] }
- Shots are in time order, the first has "from": 0, and a shot lasts until the next one starts (do not write "until"). Cover the whole script.
- TIME: a number of seconds, or an anchor: "s3" = the cut before sentence 3, "s3+0.8" = 0.8 s after it, "s3.end" = after sentence 3. Start shots on sentence anchors; split a long sentence into several shots ("s9", "s9+0.65", "s9+1.2"). Aim for shots of 1.5-4 seconds, never under 0.5.
- Inside a shot every time is SECONDS SINCE THE SHOT STARTED.

VALUES (anything animated; a constant is a plain number, list or text):
  { "keys": [[0, 0], [0.5, 1]], "ease": "lin|io|out|in|smooth|step" }   (holds the first/last value outside the keys; "step" for text, booleans, words)
  { "osc": { "base": 0, "amp": 1, "hz": 0.5, "phase": 0 } }   { "lin": { "base": 0, "rate": 1 } }
  text only: { "steps": [[0, "FREE WIFI", "#ffe14a"], [1.4, "CONNECTED", "#46e07a"]] }  { "count": { "a": 0.4, "b": 1.9, "from": 0, "to": 1000, "ease": "out", "fmt": "int|group|mss|hms|ss", "suffix": " W" } }  or { "count": { "from": 300, "rate": -90, "fmt": "mss" } }

PROP: { "id": "ring", "kit": "<prop kit>", "args": { ...only that kit's args }, "at": [x, y, z], "rot": [x, y, z], "scale": 1, "visible": <value>, "parent": "otherPropId" or "otherPropId.attachPoint", "drive": { "<animate name>": <value> } }
- Use only kits, args and animate names listed in the catalog. Positions: x right, y up, z towards the camera; the ground is y = 0; a person is 1.8 tall.
- "ref": "planet" (instead of "kit") drives the planet a stage like "space" made.
- "tag" is a text label that always faces the camera: args { "w", "h", "size", "fill" }, drive { "text": <text value>, "color": "#fff" }.
- { "repeat": 9, "seed": 14, "each": [ ...props... ] } makes 9 copies; inside, { "rand": [lo, hi], "as": "x" }, { "pick": [a, b] } and { "var": "x" } vary them; "$i" in an id is the index.
CAST: { "id": "you", "who": "<cast id>", "at": [x, 0, z], "h": 1.8, "breathe": true, "pose": { "mouth": "smile|grin|open|o|sad|scream", "eyes": "dot|wide|half", "brow": -1..1, "armR": 0..2.7, "armL": -.3..2.7, "lean": 0..1, "sweat": true } } (pose values may be animated values; word values need "ease": "step").
  Art limits: one raised arm needs armR between 0.9 and 1.8; above 1.8 on either arm shows both arms up; keep a person's x within about 2.5 of the camera axis.
CAMERA: { "pos": [[x,y,z], [x,y,z]], "look": [[x,y,z], [x,y,z]], "fov": [50, 44], "ease": "io|out|in|lin", "drift": 0.02 }: it glides through the points over the shot. Never leave it still: push in, crane, orbit or track.
POST: { "bloom": 0.45, "sat": 1.05, "vig": 0.5 } (also tint [r,g,b], flash, fade, ca; each may be animated).
SFX: [{ "id": "<sound id>", "at": "+0.5", "gain": 0.5 }]  ("+0.5" = 0.5 s after the shot starts). Pick sounds that match what happens on screen.

PLAN LIKE A DIRECTOR: a new stage or camera move for most shots, close-ups on the key prop, one idea per shot, a counter or label when a number matters, and the biggest visual on the last beat. Vary stages and framing; do not repeat one set-up."""


@router.get("/api/series/{slug}/parts/{part}/film/prompt")
def film_prompt(slug: str, part: str):
    """everything an AI needs to draft this part's shots.json: the script as sentences with their lengths, the kits, the format"""
    pdir = _part(slug, part)
    kits = json.loads((film.FILM / "catalog" / "kits.json").read_text(encoding="utf-8"))["kits"]
    cast = load_series(series_path(slug) / "series.json").cast
    sents = _sentences(pdir)
    ex = film.FILM / "what-if" / "part-02-spec" / "shots.json"
    example = ""
    if ex.is_file():
        shots = {x["id"]: x for x in json.loads(ex.read_text(encoding="utf-8"))["shots"]}
        example = "\n\nEXAMPLE (two shots of another film; copy the style, not the content):\n" + "\n".join(_val(shots[i]) for i in ("s02", "s12") if i in shots)
    script = "\n".join(f"s{s['n']} ({s['end'] - s['start']:.1f} s): {s['text']}" for s in sents)
    ids = ", ".join(_sfx_ids())
    return PlainTextResponse(
        "You are directing a short vertical film as data. Read the script, then reply with ONE ```json block holding the complete film "
        "(no other text).\n\n" + FORMAT_RULES + f"\n\nCAST (use these ids in \"who\"): " + ", ".join(f"{c.id} ({c.name})" for c in cast)
        + f"\n\nSCRIPT: sentence number (spoken length): text\n{script}\n\nKITS (a stage kit for \"stage.use\", prop and label kits for props):\n{catalog_text(kits)}\n\nSOUNDS (ids only from this list): {ids}"
        + example)


@router.post("/api/series/{slug}/parts/{part}/film/check")
def film_check(slug: str, part: str, body: SpecBody):
    """the checker's answer for a spec that is NOT saved (an AI's draft): nothing is written to the film"""
    pdir = _part(slug, part)
    f = film.film_dir(pdir)
    if not (f / "film.json").is_file():
        film.sync_config(pdir, require_film=False)
    tmp = f / "_work" / "draft-check.json"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_text(json.dumps(body.spec), encoding="utf-8")
    try:
        return _check(pdir, tmp)
    finally:
        tmp.unlink(missing_ok=True)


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
