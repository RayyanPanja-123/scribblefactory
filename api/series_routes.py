"""Series: detail, create, delete, gallery."""

from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from api.actions import cli_call
from api.cast_routes import cast_member
from api.core import (
    lib,
    media_url,
    part_summary,
    parts_of,
    safe_folder_name,
    series_json,
    series_path,
)
from api.events import publish
from api.jobs import JOBS, check_free
from api.models import Health, SeriesDetail
from pipeline.scribble import gallery, settings
from pipeline.scribble.io import (
    cast_body_problems,
    cast_files,
    cast_render_current,
    load_series,
    part_dir_of,
    prop_kinds,
    save_series,
    unknown_cast_props,
)
from pipeline.scribble.schemas import SeriesModel

router = APIRouter()


@router.get("/api/series/{slug}", response_model=SeriesDetail)
def series_detail(slug: str):
    d = series_path(slug)
    s = load_series(d / "series.json")
    return {"series": s.model_dump(mode="json"), "parts": [part_summary(part_dir_of(d, pid), p) for pid, p in parts_of(d)],
            "cast": {c.id: cast_render(d, c) for c in s.cast}}


def cast_render(d: Path, c) -> dict:
    def url(f: Path):  # ?v: a re-render is a new url, not a cached old picture
        return f"{media_url(d.name, f.relative_to(d).as_posix())}?v={f.stat().st_mtime_ns}" if f.is_file() else None
    files = cast_files(d, c.id)
    return {"sheet": url(files["sheet"]), "idle": url(files["idle"]), "current": cast_render_current(d, c)}


class NewSeries(BaseModel):
    slug: str
    title: str
    # same shape as series.json "cast" (approved_at is dropped: an imported look still needs approval);
    # shorthand: {"id", "name", "color"} for a plain top. Reference: web/public/cast-reference.json
    cast: list[dict] = []
    aspect: Literal["9:16", "16:9"] = "9:16"  # the frame shape of every part


@router.post("/api/series", response_model=SeriesModel)
def create_series(body: NewSeries):
    cast = [cast_member(i, c) for i, c in enumerate(body.cast)]  # all checked before anything is written
    if dupes := sorted({c.id for c in cast if sum(d.id == c.id for d in cast) > 1}):
        raise HTTPException(409, f"cast ids must be unique: {', '.join(dupes)}")
    if unknown := unknown_cast_props(cast, lib()):
        raise HTTPException(409, f"unknown prop {unknown[0]} (props: {', '.join(prop_kinds(lib()))})")
    if problems := cast_body_problems(cast, lib()):
        raise HTTPException(409, f"cast: {problems[0]}")
    cli_call("new-series", body.slug, f"--title={body.title}")
    d = series_path(body.slug)
    Path(settings.load(lib())["audio_directory"]).joinpath(safe_folder_name(body.title, body.slug)).mkdir(parents=True, exist_ok=True)
    if cast or body.aspect != "9:16":
        series = load_series(d / "series.json")
        series.cast, series.style.aspect = cast, body.aspect
        save_series(d / "series.json", series)
    publish("series-changed", {"slug": body.slug})
    return series_json(d)


@router.delete("/api/series/{slug}", response_model=Health)
def delete_series(slug: str):
    """the whole series folder; refused while a job is queued or running on any of its parts, or a render runs"""
    series_path(slug)
    check_free(slug)
    if any(j["status"] == "queued" and j["slug"] == slug for j in list(JOBS)):
        raise HTTPException(409, f"a job is queued on {slug}; cancel it first")
    cli_call("delete-series", slug, "--yes")
    publish("series-changed", {"slug": slug})
    return {"ok": True}


@router.post("/api/series/{slug}/gallery", response_model=gallery.GalleryEntry)
def move_to_gallery(slug: str):
    """keep the titles and links of a series posted everywhere, delete its folder (cli to-gallery)"""
    series_path(slug)
    check_free(slug)
    if any(j["status"] == "queued" and j["slug"] == slug for j in list(JOBS)):
        raise HTTPException(409, f"a job is queued on {slug}; cancel it first")
    before = {e.slug for e in gallery.entries(lib())}
    cli_call("to-gallery", slug, "--yes")
    publish("series-changed", {"slug": slug})
    return next(e for e in gallery.entries(lib()) if e.slug not in before)


@router.get("/api/gallery", response_model=list[gallery.GalleryEntry])
def gallery_list():
    return gallery.entries(lib())
