"""Parts: detail, story check, media and downloads, export, approvals, uploads, create / delete."""

import json
import os
import re
import shutil
import socket
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, TypeAdapter, ValidationError

from api.actions import cli_call, part_action
from api.core import (
    APPROVE_NEEDS,
    MEDIA_TYPES,
    PART_FILES,
    du,
    lib,
    part_json,
    part_path,
    safe_folder_name,
    series_json,
    series_path,
    waiting_approvals,
    write_story,
)
from api.events import publish
from api.jobs import JOBS, busy, check_free
from api.models import PartDetail
from pipeline.scribble import ff, settings, storycheck
from pipeline.scribble.io import (
    atomic_write_text,
    load_part,
    load_series,
    part_dir_of,
    save_part,
    storage_root,
)
from pipeline.scribble.schemas import Approvals, PartModel, SeriesModel, Slug, Stages
from pipeline.scribble.stages.import_check import probe_duration
from pipeline.scribble.stages.runner import StageError
from pipeline.scribble.stages.tts import MP3_ARGS

router = APIRouter()

# the voice is approved by hand once its stages are done (stills and final: once their file is ready)
GATE_STAGES = {"voice": ["import_check", "timing"]}


@router.get("/api/series/{slug}/parts/{part}", response_model=PartDetail)
def part_detail(slug: str, part: str, audio_notice: str | None = None):
    pdir = part_path(slug, part)
    files = {f: (pdir / f).is_file() for f in PART_FILES}
    try:
        voice = probe_duration(pdir / "voice.mp3") if files["voice.mp3"] else None
    except StageError:
        voice = None
    qa, upload, story, tts = pdir / "qa.json", pdir / "upload.md", pdir / "story.md", pdir / "script-for-tts.txt"
    versions = {rel: (pdir / rel).stat().st_mtime_ns for rel in PART_FILES if files[rel]}
    return {"part": part_json(pdir), "files": files, "versions": versions,
            "qa": json.loads(qa.read_bytes()) if qa.is_file() else None,
            "upload_md": upload.read_text(encoding="utf-8") if upload.is_file() else None,
            "story_md": story.read_text(encoding="utf-8") if story.is_file() else None,
            "tts_script": tts.read_text(encoding="utf-8") if tts.is_file() else None,
            "voice_duration": voice, "frames_bytes": du(pdir / "frames"), "part_bytes": du(pdir),
            "busy": busy(slug, part), "audio_notice": audio_notice, "tts_lines": tts_lines(pdir),
            "ai_draft": (f.read_text(encoding="utf-8") if (f := draft_file(slug, part)).is_file() else None)}


def tts_lines(pdir: Path) -> list[dict] | None:
    """voice-tts.json's lines (a TTS part's voice: each line's speaker, voice, clip and time), or None"""
    m = pdir / "voice-tts.json"
    try:
        return json.loads(m.read_text(encoding="utf-8"))["lines"] if m.is_file() else None
    except (ValueError, KeyError):
        return None


class MissingItem(BaseModel):
    kind: Literal["cast", "set", "prop", "item", "action", "look", "sound", "wardrobe", "unapproved"]
    ids: list[str]
    owner: str | None = None  # a look: the cast member who lacks it


class StoryIssue(BaseModel):
    line: int | None  # story.md line, None: the whole story
    message: str
    missing: MissingItem | None = None  # names something that does not exist yet (storycheck.MISSING)


class StoryCheck(BaseModel):
    ok: bool  # no problems: ready for voice and the pipeline
    problems: list[StoryIssue]
    warnings: list[StoryIssue]
    words: int
    seconds: float  # estimated video duration (speech at the measured words/s + end card)


@router.get("/api/series/{slug}/parts/{part}/check-story", response_model=StoryCheck)
def check_story(slug: str, part: str):
    return storycheck.check_story_plain(part_path(slug, part))


@router.get("/api/media/{slug}/{path:path}")
def media(slug: str, path: str):
    try:
        TypeAdapter(Slug).validate_python(slug)
    except ValidationError:
        raise HTTPException(404, "not found")
    root = (storage_root(lib()) / slug).resolve()
    first, _, rest = path.partition("/")  # web urls name a part by its id (part-01/final.mp4): its folder on disk
    if rest and first.startswith("part-"):
        path = f"{part_dir_of(root, first).name}/{rest}"
    f = (root / path).resolve()
    if not f.is_relative_to(root) or f.suffix.lower() not in MEDIA_TYPES or not f.is_file():
        raise HTTPException(404, "not found")
    # no-cache: the browser may keep a copy but checks it first, so a re-rendered file never shows stale
    return FileResponse(f, headers={"Cache-Control": "no-cache"})  # Starlette answers Range requests with 206


@router.get("/api/download/{slug}/{part}/final.mp4")
def download_final(slug: str, part: str):
    """Download endpoint used by the mobile QR handoff for an approved/final render."""
    pdir = part_path(slug, part)
    f = pdir / "final.mp4"
    if not f.is_file():
        raise HTTPException(404, "final video not found")
    filename = f"{slug}-{part}-instagram.mp4"
    return FileResponse(f, filename=filename, media_type="video/mp4", headers={"Cache-Control": "no-cache"})


@router.get("/api/mobile-download-url/{slug}/{part}")
def mobile_download_url(slug: str, part: str, request: Request):
    """Return a phone-reachable URL even when the desktop app was opened as localhost."""
    part_path(slug, part)
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("192.0.2.1", 1))  # no packets are sent; this asks Windows for the LAN interface
        lan_ip = sock.getsockname()[0]
    except OSError:
        lan_ip = request.url.hostname or "127.0.0.1"
    finally:
        try:
            sock.close()
        except UnboundLocalError:
            pass
    port = request.url.port or int(os.environ.get("PORT", "8765"))
    host = f"{lan_ip}:{port}" if port not in (80, 443) else lan_ip
    return {"url": f"http://{host}/api/download/{urllib.parse.quote(slug)}/{urllib.parse.quote(part)}/final.mp4"}


@router.post("/api/series/{slug}/parts/{part}/export")
def export_final(slug: str, part: str):
    """Copy a completed final video into the user's reels export library."""
    check_free(slug, part)
    series_dir = series_path(slug)
    part_dir = part_path(slug, part)
    source = part_dir / "final.mp4"
    if not source.is_file():
        raise HTTPException(409, "final.mp4 is not ready to export")
    series = load_series(series_dir / "series.json")
    model = load_part(part_dir / "part.json")

    export_root = Path(settings.load(lib())["export_directory"])
    destination_dir = export_root / safe_folder_name(series.title, slug)
    destination_dir.mkdir(parents=True, exist_ok=True)
    destination = destination_dir / f"Part {model.number:02d} - {safe_folder_name(model.title, part)}.mp4"
    shutil.copy2(source, destination)
    return {"path": str(destination), "filename": destination.name}


class EngineBody(BaseModel):
    engine: Literal["stick", "film"]


@router.put("/api/series/{slug}/parts/{part}/engine", response_model=PartModel)
def set_engine(slug: str, part: str, body: EngineBody):
    """which engine makes this part: stick (engine/) or film (film/<series>/<part>/, built by hand)"""
    return part_action(slug, part, "set-engine", slug, part, body.engine)


@router.post("/api/series/{slug}/parts/{part}/approve/{what}", response_model=PartModel)
def approve(slug: str, part: str, what: Literal["voice", "stills", "final"]):
    pdir = part_path(slug, part)
    m = load_part(pdir / "part.json")
    if what in GATE_STAGES:  # a step's approval needs its stages done (and the voice its file)
        if not all(getattr(m.stages, st).status == "done" for st in GATE_STAGES[what])                 or (what == "voice" and not (pdir / "voice.mp3").is_file()):
            raise HTTPException(409, f"nothing to approve: the {what} step has not finished yet")
    elif what not in waiting_approvals(pdir, m) and not getattr(m.approvals, what).approved_at:
        raise HTTPException(409, f"nothing to approve: {APPROVE_NEEDS[what]} not ready yet"
                                 + (" (finish not done)" if what == "final" else ""))
    return part_action(slug, part, "approve", slug, part, what)


class Posting(BaseModel):
    platform: Literal["youtube", "instagram"]
    url: str
    date: str | None = None  # YYYY-MM-DD, default today (UTC)
    force: bool = False


@router.post("/api/series/{slug}/parts/{part}/mark-posted", response_model=PartModel)
def mark_posted(slug: str, part: str, body: Posting):
    argv = ["mark-posted", slug, part, body.platform, f"--url={body.url}"]
    argv += [f"--date={body.date}"] * bool(body.date) + ["--force"] * body.force
    return part_action(slug, part, *argv)


@router.post("/api/series/{slug}/parts/{part}/reopen", response_model=PartModel)
def reopen(slug: str, part: str):
    """start a part over (taken down, or redone): clear its posts, approvals and stages; files stay"""
    return part_action(slug, part, "reopen", slug, part)


class UploadText(BaseModel):
    text: str


MAX_DRAFT_CHARS = 200_000


def draft_file(slug: str, part: str) -> Path:
    return lib() / "inbox" / slug / f"{part}.md"  # ponytail: one plain file per part; the part id comes from part_path, never from the caller


@router.put("/api/series/{slug}/parts/{part}/ai-draft", response_model=PartDetail)
def put_ai_draft(slug: str, part: str, body: UploadText):
    """an AI's script for this part waits here (the MCP submit_part_draft): story.md is untouched until the writer applies it"""
    pdir = part_path(slug, part)
    if not body.text.strip() or len(body.text) > MAX_DRAFT_CHARS:
        raise HTTPException(409, "draft is empty or too large")
    f = draft_file(slug, part)
    f.parent.mkdir(parents=True, exist_ok=True)
    atomic_write_text(f, body.text)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


@router.delete("/api/series/{slug}/parts/{part}/ai-draft", response_model=PartDetail)
def drop_ai_draft(slug: str, part: str):
    pdir = part_path(slug, part)
    draft_file(slug, part).unlink(missing_ok=True)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


@router.put("/api/series/{slug}/parts/{part}/upload.md", response_model=PartDetail)
def put_upload_md(slug: str, part: str, body: UploadText):
    pdir = part_path(slug, part)
    check_free(slug, part)
    atomic_write_text(pdir / "upload.md", body.text)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


class NewPart(BaseModel):
    title: str | None = None
    story: str | None = None  # story.md body; default: the CLI's "# <title>" stub


def auto_pick_part_audio(slug: str, part: str, title: str, number: int) -> str:
    """Copy an unambiguous mp3 from the series audio folder into a new part, or explain what is missing."""
    series_dir = series_path(slug)
    series = load_series(series_dir / "series.json")
    audio_dir = Path(settings.load(lib())["audio_directory"]) / safe_folder_name(series.title, slug)
    if not audio_dir.is_dir():
        return f"No audio folder found yet: {audio_dir}. Add an mp3 there and upload it in Voice."

    def key(value: str) -> str:
        return re.sub(r"[^a-z0-9]+", "", value.lower())

    wanted = {key(part), key(f"part-{number:02d}"), key(f"part {number}"), key(f"{number:02d}"), key(title)}
    matches = sorted(f for f in audio_dir.iterdir() if f.is_file() and f.suffix.lower() == ".mp3" and key(f.stem) in wanted)
    if not matches:
        return f"No matching mp3 found in {audio_dir}. Expected a file named {part}.mp3 or {title or f'Part {number}'}.mp3."
    source = matches[0]
    data = source.read_bytes()
    if len(data) > MAX_VOICE_BYTES:
        return f"Audio found ({source.name}) but it is over {MAX_VOICE_BYTES // 2**20} MB; upload it in Voice."
    if not (data[:3] == b"ID3" or (len(data) > 1 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0)):
        return f"Audio found ({source.name}) but it is not a valid mp3; upload it in Voice."
    destination = part_dir_of(series_dir, part) / "voice.mp3"
    destination.write_bytes(data)
    return f"Audio auto-selected: {source.name}"


def reset_after_story(pdir: Path) -> None:
    """every step after the story starts over: stages and approvals cleared, the stills sheet deleted (it shows the old story); other files and posts stay"""
    model = load_part(pdir / "part.json")
    model.stages, model.approvals = Stages(), Approvals()
    save_part(pdir / "part.json", model, drop_approvals=True)
    (pdir / "stills-sheet.png").unlink(missing_ok=True)  # made from the old story: render it again


@router.post("/api/series/{slug}/parts/{part}/reset-to-story", response_model=PartDetail)
def reset_to_story(slug: str, part: str):
    pdir = part_path(slug, part)
    check_free(slug, part)
    reset_after_story(pdir)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


@router.put("/api/series/{slug}/parts/{part}/story.md", response_model=PartDetail)
def put_story_md(slug: str, part: str, body: UploadText):
    """replace story.md; a real change resets every step after the story (stages and approvals; files and posts stay)"""
    pdir = part_path(slug, part)
    check_free(slug, part)
    f = pdir / "story.md"
    changed = not f.is_file() or f.read_text(encoding="utf-8") != body.text
    write_story(pdir, body.text)
    if changed:
        reset_after_story(pdir)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


@router.post("/api/series/{slug}/parts", response_model=PartDetail)
def create_part(slug: str, body: NewPart):
    d = series_path(slug)
    check_free(slug)
    cli_call("new-part", slug, *([f"--title={body.title}"] if body.title else []))
    part = load_series(d / "series.json").parts[-1]
    model = load_part(part_dir_of(d, part) / "part.json")
    audio_notice = auto_pick_part_audio(slug, part, model.title, model.number)
    if body.story is not None:
        write_story(part_dir_of(d, part), body.story)
    publish("series-changed", {"slug": slug})
    return part_detail(slug, part, audio_notice)


@router.delete("/api/series/{slug}/parts/{part}", response_model=SeriesModel)
def delete_part(slug: str, part: str):
    """the whole part folder and its series.json entry; refused while a job or render runs on it"""
    d = series_path(slug)
    part_path(slug, part)
    check_free(slug, part)
    if any(j["status"] == "queued" and j["slug"] == slug and j["part"] == part for j in list(JOBS)):
        raise HTTPException(409, f"a job is queued on {slug} {part}; cancel it first")
    cli_call("delete-part", slug, part, "--yes")
    publish("series-changed", {"slug": slug})
    return series_json(d)


MAX_VOICE_BYTES = 100 * 2**20


def is_mp3(data: bytes) -> bool:
    return data[:3] == b"ID3" or (len(data) > 1 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0)


def install_voice(slug: str, part: str, pdir: Path, tmp: Path) -> PartDetail:
    """tmp becomes voice.mp3 (user-owned file, so not via io.atomic_write_bytes: it refuses PROTECTED names on purpose)"""
    os.replace(tmp, pdir / "voice.mp3")
    # a new voice: Run next must redo import_check onward (it plans from statuses; Re-render alone keeps the old
    # voice-tight.wav, so the old audio). Its later steps re-plan themselves once one step runs.
    model = load_part(pdir / "part.json")
    model.stages.import_check.status = "pending"
    model.approvals = Approvals()  # a new voice: it and everything after it is approved again
    save_part(pdir / "part.json", model, drop_approvals=True)
    (pdir / "stills-sheet.png").unlink(missing_ok=True)
    publish("part-changed", {"slug": slug, "part": part})
    return part_detail(slug, part)


@router.put("/api/series/{slug}/parts/{part}/voice.mp3", response_model=PartDetail)
async def put_voice(slug: str, part: str, request: Request, replace: bool = False):
    """Raw mp3 body (no multipart dep). voice.mp3 is protected: replacing it needs ?replace=true."""
    pdir = part_path(slug, part)
    check_free(slug, part)
    if (pdir / "voice.mp3").exists() and not replace:
        raise HTTPException(409, "voice.mp3 already exists; pass replace=true to overwrite it")
    data = await request.body()
    if len(data) > MAX_VOICE_BYTES:
        raise HTTPException(413, f"voice.mp3 is over {MAX_VOICE_BYTES // 2**20} MB")
    if not is_mp3(data):
        raise HTTPException(415, "not an mp3 file (no ID3 tag or MPEG frame header)")
    tmp = pdir / ".voice.mp3.upload.tmp"
    tmp.write_bytes(data)
    return install_voice(slug, part, pdir, tmp)


MAX_VOICE_FILES = 50


def voice_piece(pdir: Path, n: int) -> Path:
    return pdir / f".voice-piece-{n:02d}.upload.tmp"


@router.put("/api/series/{slug}/parts/{part}/voice-pieces/{n}")
async def put_voice_piece(slug: str, part: str, n: int, request: Request):
    """Several voice files: stage piece n (1-based, raw mp3 body), then POST voice-merge. Piece 1 clears older leftovers."""
    pdir = part_path(slug, part)
    check_free(slug, part)
    if not 1 <= n <= MAX_VOICE_FILES:
        raise HTTPException(422, f"piece number must be 1 to {MAX_VOICE_FILES}")
    data = await request.body()
    if len(data) > MAX_VOICE_BYTES:
        raise HTTPException(413, f"a voice file is over {MAX_VOICE_BYTES // 2**20} MB")
    if not is_mp3(data):
        raise HTTPException(415, "not an mp3 file (no ID3 tag or MPEG frame header)")
    if n == 1:
        for old in pdir.glob(".voice-piece-*.upload.tmp"):
            old.unlink(missing_ok=True)
    voice_piece(pdir, n).write_bytes(data)
    return {"piece": n}


@router.post("/api/series/{slug}/parts/{part}/voice-merge", response_model=PartDetail)
def merge_voice(slug: str, part: str, count: int, replace: bool = False):
    """join staged pieces 1..count in order into voice.mp3 (re-encoded, so mixed bitrates and sample rates are fine)"""
    pdir = part_path(slug, part)
    check_free(slug, part)
    if (pdir / "voice.mp3").exists() and not replace:
        raise HTTPException(409, "voice.mp3 already exists; pass replace=true to overwrite it")
    pieces = [voice_piece(pdir, n) for n in range(1, count + 1)]
    try:
        if not 1 <= count <= MAX_VOICE_FILES or not all(f.is_file() for f in pieces):
            raise HTTPException(422, "upload every piece first (1 to count, in order)")
        tmp = pdir / ".voice.mp3.upload.tmp"
        ins = [a for f in pieces for a in ("-i", f)]
        graph = "".join(f"[{i}:a]" for i in range(count)) + f"concat=n={count}:v=0:a=1[o]"
        try:
            ff.run("ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", graph, "-map", "[o]", "-f", "mp3", *MP3_ARGS, tmp,
                   fail="ffmpeg could not join the files")
        except StageError as e:
            raise HTTPException(422, str(e))
        return install_voice(slug, part, pdir, tmp)
    finally:
        for f in pieces:
            f.unlink(missing_ok=True)


@router.post("/api/series/{slug}/parts/{part}/clean-frames", response_model=PartModel)
def clean_frames(slug: str, part: str):
    return part_action(slug, part, "clean-frames", slug, part)
