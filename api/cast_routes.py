"""A series' cast: add, import, edit, delete, approve."""

import re

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ValidationError

from api.actions import cli_call
from api.core import lib, parts_of, series_json, series_path, write_story
from api.events import publish
from api.jobs import check_free
from pipeline.scribble import package
from pipeline.scribble.io import (
    cast_body_problems,
    cast_files,
    load_series,
    part_dir_of,
    prop_kinds,
    replace_file,
    save_series,
    unknown_cast_props,
    write_series,
)
from pipeline.scribble.schemas import CastMember, SeriesModel

router = APIRouter()


class CastApproval(BaseModel):
    cast_id: str


@router.post("/api/series/{slug}/approve-cast", response_model=SeriesModel)
def approve_cast(slug: str, body: CastApproval):
    d = series_path(slug)
    check_free(slug)
    cli_call("approve-cast", slug, body.cast_id)  # refused until that member's render shows its current look
    publish("series-changed", {"slug": slug})
    return series_json(d)


def cast_member(i: int, c: dict) -> CastMember:
    """one imported cast entry -> CastMember, or a 409 naming the entry and the field"""
    c = package.cast_dict(c)
    try:
        return CastMember.model_validate(c)
    except ValidationError as e:
        err = e.errors()[0]
        where = ".".join(map(str, err["loc"])) or "entry"
        raise HTTPException(409, f"cast #{i + 1} ({c.get('id', 'no id')}): {where}: {err['msg']}")


class NewCast(BaseModel):
    cast: list[dict]  # same entries as NewSeries.cast


@router.post("/api/series/{slug}/cast", response_model=SeriesModel)
def add_cast(slug: str, body: NewCast):
    """append cast members to a series; never replaces one (an id already in the series is a 409)"""
    d = series_path(slug)
    check_free(slug)
    new = [cast_member(i, c) for i, c in enumerate(body.cast)]
    series = load_series(d / "series.json")
    ids = [c.id for c in series.cast + new]
    if dupes := sorted({i for i in ids if ids.count(i) > 1}):
        raise HTTPException(409, f"cast ids must be unique: {', '.join(dupes)}")
    if unknown := unknown_cast_props(new, lib()):
        raise HTTPException(409, f"unknown prop {unknown[0]} (props: {', '.join(prop_kinds(lib()))})")
    if problems := cast_body_problems(new, lib()):
        raise HTTPException(409, f"cast: {problems[0]}")
    series.cast = series.cast + new
    save_series(d / "series.json", series)
    publish("series-changed", {"slug": slug})
    return series_json(d)


def merge_cast(slug: str, entries: list[dict]) -> dict:
    """all or nothing: each entry replaces the member with its id (a new look clears that approval and makes its
    render stale until cast-sheet <slug> <id> runs again) or, a new id, is appended. Members not listed stay."""
    d = series_path(slug)
    check_free(slug)
    new = [cast_member(i, c) for i, c in enumerate(entries)]  # all checked before anything is written
    ids = [c.id for c in new]
    if dupes := sorted({i for i in ids if ids.count(i) > 1}):
        raise HTTPException(409, f"cast ids must be unique: {', '.join(dupes)}")
    if unknown := unknown_cast_props(new, lib()):
        raise HTTPException(409, f"unknown prop {unknown[0]} (props: {', '.join(prop_kinds(lib()))})")
    if problems := cast_body_problems(new, lib()):
        raise HTTPException(409, f"cast: {problems[0]}")
    series = load_series(d / "series.json")
    at = {c.id: i for i, c in enumerate(series.cast)}
    for c in new:
        if c.id in at:
            old = series.cast[at[c.id]]
            c.approved_at = old.approved_at if c.look() == old.look() else None
            if old.approved_at and not c.approved_at:  # said out loud: renders refuse until it is approved again
                print(f"cast {c.id}: look changed, approval cleared (cast-sheet {slug} {c.id}, then approve-cast {slug} {c.id})")
            series.cast[at[c.id]] = c
        else:
            series.cast.append(c)
    # written directly: save_series would restore a cleared approval (it only ever adds approvals)
    write_series(d / "series.json", series)
    publish("series-changed", {"slug": slug})
    return series_json(d)


@router.put("/api/series/{slug}/cast", response_model=SeriesModel)
def import_cast(slug: str, body: NewCast):
    """mass edit (the cast panel's JSON import): update members by id, append new ids; see merge_cast"""
    return merge_cast(slug, body.cast)


@router.put("/api/series/{slug}/cast/{cast_id}", response_model=SeriesModel)
def edit_cast(slug: str, cast_id: str, body: dict):
    """replace one cast member (same entry shape as NewCast); see merge_cast. A different body["id"] renames the
    member: story.md lines (`<id>: line` and @directives) and its render files follow, its approval stays."""
    d = series_path(slug)
    series = load_series(d / "series.json")
    old = next((c for c in series.cast if c.id == cast_id), None)
    if old is None:
        raise HTTPException(404, f"cast id {cast_id!r} not in {slug}")
    new_id = body.get("id") or cast_id
    if new_id == cast_id:
        return merge_cast(slug, [{**body, "id": cast_id}])
    check_free(slug)
    if any(c.id == new_id for c in series.cast):
        raise HTTPException(409, f"cast id {new_id!r} exists already in {slug}")
    entry = cast_member(0, {**body, "id": new_id})  # a bad id is a 409 before anything moves
    entry.approved_at = old.approved_at if entry.look() == old.look() else None
    series.cast = [entry if c.id == cast_id else c for c in series.cast]
    if unknown := unknown_cast_props([entry], lib()):
        raise HTTPException(409, f"unknown prop {unknown[0]} (props: {', '.join(prop_kinds(lib()))})")
    if problems := cast_body_problems([entry], lib()):
        raise HTTPException(409, f"cast: {problems[0]}")
    word = rf"(?<![\w-]){re.escape(cast_id)}(?![\w-])"
    for pid, _ in parts_of(d):
        f = part_dir_of(d, pid) / "story.md"
        if f.is_file():
            lines = f.read_text(encoding="utf-8").splitlines(keepends=True)
            text = "".join(re.sub(word, new_id, l) if l.lstrip().startswith("@")
                           else re.sub(rf"^(\s*){re.escape(cast_id)}(?=\s*:)", rf"\g<1>{new_id}", l) for l in lines)
            if text != "".join(lines):
                write_story(part_dir_of(d, pid), text)  # marks prep pending so the part re-plans
    write_series(d / "series.json", series)
    for k, src in cast_files(d, cast_id).items():  # renders follow the id (a missing one is just not drawn yet)
        if src.is_file():
            replace_file(src, cast_files(d, new_id)[k])
    publish("series-changed", {"slug": slug})
    return series_json(d)


@router.delete("/api/series/{slug}/cast/{cast_id}", response_model=SeriesModel)
def delete_cast(slug: str, cast_id: str, force: bool = False):
    """remove one cast member. A 409 names the parts whose directives still use the id, unless force (their
    check-story then flags it). Its render files stay on disk."""
    d = series_path(slug)
    check_free(slug)
    series = load_series(d / "series.json")
    if not any(c.id == cast_id for c in series.cast):
        raise HTTPException(404, f"cast id {cast_id!r} not in {slug}")
    word = re.compile(rf"(?<![\w-]){re.escape(cast_id)}(?![\w-])")
    used = [pid for pid, _ in parts_of(d) if (f := part_dir_of(d, pid) / "story.md").is_file()
            and any(l.lstrip().startswith("@") and word.search(l) for l in f.read_text(encoding="utf-8").splitlines())]
    if used and not force:
        raise HTTPException(409, f"used in {', '.join(used)}")
    series.cast = [c for c in series.cast if c.id != cast_id]
    write_series(d / "series.json", series)
    publish("series-changed", {"slug": slug})
    return series_json(d)
