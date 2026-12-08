"""Record narration (Voice tab): a part's lines recorded in the browser one at a time, each taken, judged, approved or
rejected. Compiling the approved takes into voice.mp3 is a job step (record-compile). pipeline/scribble/recording.py."""

import os
import shutil
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from api.core import part_path
from api.events import publish
from api.jobs import check_free
from pipeline.scribble import recording as rec
from pipeline.scribble.io import load_part
from pipeline.scribble.stages.prep import voice_speed
from pipeline.scribble.stages.runner import StageError

router = APIRouter()
MAX_TAKE_BYTES = 40 * 2**20
MIN_TAKE_S = 0.3


class RecordLine(BaseModel):
    line: int  # story.md line
    text: str  # what the speaker reads
    speaker: str | None
    status: Literal["none", "taken", "approved", "changed", "silent"]
    duration: float | None = None
    report: dict | None = None


class RecordingView(BaseModel):
    steady: Literal["off", "light", "strong"]
    mic: str | None
    room: bool  # room tone recorded
    lines: list[RecordLine]


class RecordingSettings(BaseModel):
    steady: Literal["off", "light", "strong"] | None = None
    mic: str | None = None


def ready(slug: str, part: str):
    """(part folder): a recorded-voice part whose script exists"""
    pdir = part_path(slug, part)
    if load_part(pdir / "part.json").voice_source == "tts":
        raise HTTPException(409, "this part's voice is made with TTS: switch it to Recorded first")
    return pdir


def detail(pdir) -> dict:
    try:
        lines = rec.status(pdir)
    except (OSError, StageError) as e:
        raise HTTPException(409, f"{e}: run Read the story first" if isinstance(e, OSError) else str(e))
    s = rec.load_state(pdir)
    return {"steady": s["steady"], "mic": s["mic"], "room": (rec.folder(pdir) / rec.ROOM).is_file(),
            "lines": [{k: r[k] for k in RecordLine.model_fields} for r in lines]}


def save_file(pdir, path, data: bytes) -> None:
    rec.folder(pdir).mkdir(exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


async def body(request: Request) -> bytes:
    data = await request.body()
    if not data or len(data) > MAX_TAKE_BYTES:
        raise HTTPException(413 if data else 422, f"the recording must be 1 byte to {MAX_TAKE_BYTES // 2**20} MB")
    return data


@router.get("/api/series/{slug}/parts/{part}/recording", response_model=RecordingView)
def get_recording(slug: str, part: str):
    return detail(ready(slug, part))


@router.put("/api/series/{slug}/parts/{part}/recording/settings", response_model=RecordingView)
def put_settings(slug: str, part: str, b: RecordingSettings):
    pdir = ready(slug, part)
    s = rec.load_state(pdir)
    s.update({k: v for k, v in b.model_dump(exclude_unset=True).items() if v is not None or k == "mic"})
    rec.save_state(pdir, s)
    return detail(pdir)


@router.put("/api/series/{slug}/parts/{part}/recording/room", response_model=RecordingView)
async def put_room(slug: str, part: str, request: Request):
    pdir = ready(slug, part)
    data = await body(request)
    check_free(slug, part)
    path = rec.folder(pdir) / rec.ROOM
    save_file(pdir, path, data)
    try:
        rec.decode(path)
    except StageError:
        path.unlink(missing_ok=True)
        raise HTTPException(415, "that is not audio the server can read")
    return detail(pdir)


@router.put("/api/series/{slug}/parts/{part}/recording/lines/{line}/take")
async def put_take(slug: str, part: str, line: int, request: Request):
    """a take: stored, judged (words, pace, level, noise, crackle, wobble) and returned with each word's real time
    (for the replay's glow). The line is "taken" until approved; a new take replaces the old one."""
    pdir = ready(slug, part)
    row = next((r for r in detail(pdir)["lines"] if r["line"] == line), None)
    if not row or row["status"] == "silent":
        raise HTTPException(404, f"line {line} is not a line to record")
    data = await body(request)
    check_free(slug, part)
    path = rec.take_path(pdir, line)
    save_file(pdir, path, data)
    try:
        x = rec.decode(path)
    except StageError:
        path.unlink(missing_ok=True)
        raise HTTPException(415, "that is not audio the server can read")
    if len(x) / rec.SR < MIN_TAKE_S:
        path.unlink(missing_ok=True)
        raise HTTPException(422, "that take is too short: nothing was recorded")
    words = row["text"].split()
    room = rec.folder(pdir) / rec.ROOM
    try:
        heard = rec.heard_words(path)
    except StageError:  # no speech model on this machine: the word checks are left out, the rest still works
        heard = None
    speed = voice_speed((pdir / "story.md").read_text(encoding="utf-8"))
    report = rec.report(x, words, heard, rec.noise_floor(rec.decode(room)) if room.is_file() else None, speed)
    if heard:
        from pipeline.scribble.stages.timing import align
        try:
            report["timings"] = [[w["start"], w["end"]] for w in align(words, heard, len(x) / rec.SR)[0]]
        except StageError:
            pass
    s = rec.load_state(pdir)
    s["lines"][str(line)] = {"sha": rec.sha(next(r for r in rec.reading_lines(pdir) if r["line"] == line)["script"]),
                             "status": "taken", "duration": round(len(x) / rec.SR, 2), "report": report}
    rec.save_state(pdir, s)
    publish("part-changed", {"slug": slug, "part": part})
    return {"duration": s["lines"][str(line)]["duration"], "report": report}


@router.get("/api/series/{slug}/parts/{part}/recording/lines/{line}/take")
def get_take(slug: str, part: str, line: int):
    from fastapi.responses import FileResponse
    f = rec.take_path(part_path(slug, part), line)
    if not f.is_file():
        raise HTTPException(404, "no take for that line")
    return FileResponse(f, media_type="audio/webm")


@router.post("/api/series/{slug}/parts/{part}/recording/lines/{line}/{action}", response_model=RecordingView)
def approve_or_reject(slug: str, part: str, line: int, action: Literal["approve", "reject"]):
    pdir = ready(slug, part)
    check_free(slug, part)
    s = rec.load_state(pdir)
    row = next((r for r in detail(pdir)["lines"] if r["line"] == line), None)
    entry = s["lines"].get(str(line))
    if not row or not entry:
        raise HTTPException(404, f"line {line} has no take")
    if action == "approve":
        if row["status"] not in ("taken", "approved"):
            raise HTTPException(409, f"line {line} is {row['status']}: record it again")
        entry["status"] = "approved"
    else:  # the speaker's own take, deleted on their word (the Redo button)
        rec.take_path(pdir, line).unlink(missing_ok=True)
        del s["lines"][str(line)]
    rec.save_state(pdir, s)
    publish("part-changed", {"slug": slug, "part": part})
    return detail(pdir)


@router.delete("/api/series/{slug}/parts/{part}/recording", response_model=RecordingView)
def start_over(slug: str, part: str):
    """every take and the room tone; never voice.mp3"""
    pdir = ready(slug, part)
    check_free(slug, part)
    shutil.rmtree(rec.folder(pdir), ignore_errors=True)
    publish("part-changed", {"slug": slug, "part": part})
    return detail(pdir)
