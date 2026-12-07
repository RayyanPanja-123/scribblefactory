"""Read endpoints: health, the overview and exposure sheet, series list, storage, notifications."""

from pathlib import Path

from fastapi import APIRouter

from api.core import (
    all_series,
    du,
    lib,
    parts_of,
    posted_counts,
    series_path,
    waiting_approvals,
)
from api.jobs import busy
from api.models import Health, Notification, Overview, SeriesCard, StoredFile
from pipeline.scribble import db, gallery, storycheck
from pipeline.scribble.io import (
    cast_render_current,
    load_series,
    part_dir_of,
    sync_files,
)
from pipeline.scribble.schemas import Stages, utcnow

router = APIRouter()


@router.get("/api/health", response_model=Health)
def health():
    return {"ok": True}


SHEET_STEPS = ["Story", "Voice", "Plan", "Stills", "Final", "Post"]


def sheet_cells(slug: str, pdir: Path, p) -> list[str]:
    st = {f.alias or n: s.status for n, f in Stages.model_fields.items() if (s := getattr(p.stages, n)) is not None}
    ok = lambda *xs: all(st.get(x) == "done" for x in xs)  # noqa: E731
    steps = [  # (done, stages that can fail it, ready for review)
        (ok("prep"), ["prep"], False),
        ((pdir / "voice.mp3").is_file() and ok("import_check", "timing"), ["import_check", "timing"], False),
        (ok("shots", "validate"), ["shots", "validate"], False),
        (bool(p.approvals.stills.approved_at), [], (pdir / "stills-sheet.png").is_file()),
        (bool(p.approvals.final.approved_at), ["render", "audio", "finish"], ok("render", "audio", "finish")),
        (bool(p.posted.youtube or p.posted.instagram), [], False),
    ]
    cur = next((i for i, (done, _, _) in enumerate(steps) if not done), len(steps))
    out = []
    for i, (done, stages, review) in enumerate(steps):
        if done:
            out.append("done")
        elif i != cur:
            out.append("todo")
        elif any(st.get(x) == "failed" for x in stages):
            out.append("failed")
        elif busy(slug, p.id):
            out.append("running")
        else:
            out.append("review" if review else "current")
    return out


@router.get("/api/overview", response_model=Overview)
def overview():
    now = utcnow()
    months = [f"{now.year - (now.month - 1 - i < 0)}-{(now.month - 1 - i) % 12 + 1:02d}" for i in range(11, -1, -1)]
    per_month = {m: {"youtube": 0, "instagram": 0} for m in months}
    in_progress, waiting, disk, sheet = 0, [], {}, []
    for d in all_series():
        s = load_series(d / "series.json")
        disk[d.name] = du(d)
        cast = [f"cast:{c.id}" for c in s.cast if not c.approved_at and cast_render_current(d, c)]
        if cast:
            waiting.append({"slug": d.name, "part": None, "waiting": cast})
        for pid, p in parts_of(d):
            if p is None:
                continue
            in_progress += p.stages.finish.status != "done"
            if w := waiting_approvals(part_dir_of(d, pid), p):
                waiting.append({"slug": d.name, "part": pid, "waiting": w})
            if not (p.posted.youtube or p.posted.instagram) and s.status != "archived":
                sheet.append({"slug": d.name, "series_title": s.title, "part": pid, "number": p.number,
                              "title": p.title, "cells": sheet_cells(d.name, part_dir_of(d, pid), p)})
            for platform in ("youtube", "instagram"):
                post = getattr(p.posted, platform)
                if post and (m := post.posted_at.strftime("%Y-%m")) in per_month:
                    per_month[m][platform] += 1
    for gp in (gp for e in gallery.entries(lib()) for gp in e.parts):  # posts of series moved to the gallery count too
        for platform in ("youtube", "instagram"):
            post = getattr(gp, platform)
            if post and (m := post.posted_at.strftime("%Y-%m")) in per_month:
                per_month[m][platform] += 1
    this = per_month[months[-1]]
    return {"kpi": {"series": len(disk), "parts_in_progress": in_progress, "waiting_for_approval": len(waiting),
                    "posted_this_month": this["youtube"] + this["instagram"]},
            "waiting": waiting,
            "sheet_steps": SHEET_STEPS,
            "sheet": sheet,
            "posts_per_month": [{"month": m, **per_month[m]} for m in months],
            "disk_usage": disk}


@router.get("/api/series", response_model=list[SeriesCard])
def series_list():
    cards = [{"slug": s.slug, "title": s.title, "created_at": s.created_at.isoformat(), "status": s.status,
              "part_count": len(s.parts),
              "disk_usage": du(d), "posted": posted_counts(d)}
             for d in all_series() for s in [load_series(d / "series.json")]]
    return sorted(cards, key=lambda card: card["created_at"], reverse=True)


@router.get("/api/storage", response_model=list[StoredFile])
def storage(slug: str | None = None):
    """every stored file of the library (or one series), frames aside, with size, type, duration and sha256;
    brought up to date first (only new or changed files are measured)"""
    for d in ([series_path(slug)] if slug else all_series()):
        sync_files(d)
    return db.get_files(lib(), slug)


@router.get("/api/notifications", response_model=list[Notification])
def notifications():
    """Library information that is useful to review but does not belong in a part's story warnings."""
    unused = storycheck.unused_custom_actions(lib())
    if not unused:
        return []
    return [Notification(
        id=f"unused-actions:{','.join(unused)}",
        title="Custom actions not used",
        message=f"{', '.join(unused[:8])}{'…' if len(unused) > 8 else ''} are in the shared library but no story uses them.",
        slug="",
        series_title="Shared library",
        href="/actions",
    )]
