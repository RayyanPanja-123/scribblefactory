"""CLI handlers for series and parts: create, delete, export, gallery, status, and the part folder helpers."""


import os
import json
import re
import shutil
import time
from pathlib import Path


from . import backup, db, gallery
from .io import (series_where, part_dir_of, part_exists, part_folder_name, part_folders_of, series_exists, load_part, load_series, replace_file, save_part,
                 save_series)
from .schemas import PartModel, SeriesModel, Stages, Style, Voice, utcnow
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .stages import render as render_stage
from .stages.runner import recover_stuck
from .cli_common import UserError, library_root, load_existing_series, part_dir, series_dir


def cmd_new_series(args) -> int:
    d = series_dir(args)
    if series_exists(d):
        raise UserError(f"series {args.slug!r} already exists, not overwriting")
    # voice_name and style preset are placeholders: fill them with set-voice / set-style.
    series = SeriesModel(slug=args.slug, title=args.title, created_at=utcnow(),
                         voice=Voice(voice_name=""), style=Style(preset="default"))
    d.mkdir(parents=True, exist_ok=True)  # an interrupted earlier run may have left the folder
    save_series(d / "series.json", series)
    print(f"created series {args.slug} ({d})")
    return 0


PART_FOLDER = re.compile(r"(?:part-)?([0-9]{2})(?:-.+)?")  # 01-<title slug>, or part-01 from before titles


def part_folders(d: Path) -> list[str]:
    """Sorted part folder names on disk (01-<title slug>, or part-NN)."""
    return sorted(f.name for f in d.iterdir() if f.is_dir() and PART_FOLDER.fullmatch(f.name)) if d.is_dir() else []


def folder_number(name: str) -> int:
    return int(PART_FOLDER.fullmatch(name)[1])


def part_busy(pdir: Path) -> bool:
    """a render or a stage is running on this part folder"""
    if render_stage.lock_owner(pdir):
        return True
    f = pdir / "part.json"  # a part not imported yet
    stages = json.loads(f.read_bytes()).get("stages", {}) if f.is_file() else \
        load_part(f).stages.model_dump() if part_exists(pdir) else {}
    return any(s.get("status") == "running" for s in stages.values())


def retitle_folder(d: Path, pid: str, dry_run: bool = False) -> str | None:
    """rename a part's folder to 01-<title slug> when its title changed; refused (UserError) while it is busy.
    Returns "old -> new" when it was (or, dry run, would be) renamed, else None."""
    folder = part_folders_of(d)[pid]
    p = load_part(d / folder / "part.json")
    want = part_folder_name(p.number, p.title)
    if folder == want:
        return None
    if (d / want).exists():
        raise UserError(f"{d / want} exists already; move or delete it by hand")
    if dry_run:
        return f"{folder} -> {want}"
    if part_busy(d / folder):
        raise UserError(f"{d.name} {pid} is rendering or has a stage running; its folder is renamed once it is done")
    move_aside(d / folder, d / want)
    try:
        db.put_part(*series_where(d), want, p.model_dump(mode="json"))
    except BaseException:
        os.replace(d / want, d / folder)
        raise
    return f"{folder} -> {want}"


def cmd_new_part(args) -> int:
    d = series_dir(args)
    if not series_exists(d):
        raise UserError(f"series {args.slug!r} not found at {d}")
    series = load_series(d / "series.json")
    # Count folders too, so a part folder left by an interrupted run is never reused.
    number = max([int(p[5:]) for p in series.parts] + [folder_number(f) for f in part_folders(d)], default=0) + 1
    if number > 99:
        raise UserError("series already has part-99; parts are limited to 99")
    pid = f"part-{number:02d}"
    title = args.title or f"Part {number}"
    pdir = d / part_folder_name(number, title)
    pdir.mkdir()
    save_part(pdir / "part.json", PartModel(id=pid, number=number, title=title))
    try:
        with open(pdir / "story.md", "x", encoding="utf-8", newline="\n") as f:
            f.write(f"# {title}\n\n")
    except FileExistsError:
        pass
    series.parts.append(pid)
    save_series(d / "series.json", series)
    print(f"created {pdir}")
    return 0


FOLDER_MOVE_TRIES = 12  # x 0.5 s: antivirus and the search indexer hold files for seconds after they are read


                        # (to-gallery reads every file first); replace_file's own retries cover only ~0.5 s


def move_aside(src: Path, dst: Path) -> None:
    """rename a folder away (retried); on Windows it fails while any program has it or a file in it open"""
    for attempt in range(FOLDER_MOVE_TRIES):
        try:
            replace_file(src, dst)
            return
        except PermissionError:
            if attempt < FOLDER_MOVE_TRIES - 1:
                time.sleep(0.5)
    raise UserError(f"{src.name} is in use by another program (a File Explorer window open on it, a video "
                    "playing it, an editor?); close it and try again")


def cmd_delete_part(args) -> int:
    """Delete a part: its folder (story.md, voice.mp3, videos, frames: everything) and its entry in series.json.
    Dry run unless --yes. Other parts keep their numbers."""
    pdir = part_dir(args)
    if render_stage.lock_owner(pdir):
        raise UserError(f"a render is running on {args.slug} {args.part}; wait for it or stop it")
    f, series = load_existing_series(args)
    size = sum(x.stat().st_size for x in pdir.rglob("*") if x.is_file())
    files = sorted(x.name for x in pdir.iterdir())
    if not args.yes:
        print(f"would delete {pdir} ({size / 1e6:.1f} MB: {', '.join(files)}) and remove {args.part} from "
              f"series.json; add --yes to delete")
        return 0
    # rename aside first (atomic), then the database rows, then the files: never a listed part with half its files gone
    trash = pdir.with_name(f".deleted-{args.part}-{utcnow():%Y%m%d%H%M%S}")
    move_aside(pdir, trash)
    try:
        db.delete_part(library_root(args), args.slug, args.part)
        save_series(f, load_series(f))  # its status
    except BaseException:
        os.replace(trash, pdir)
        raise
    shutil.rmtree(trash, ignore_errors=True)
    if trash.exists():
        print(f"note: could not delete every file of {trash.name} (in use?); it is no longer a part, delete it later")
    print(f"deleted {args.slug} {args.part} ({size / 1e6:.1f} MB freed)")
    return 0


def cmd_delete_series(args) -> int:
    """Delete a series: its whole folder (every part, story, voice, video, the cast sheet). Dry run unless --yes.
    Custom props live in library/props.json and are kept."""
    f, series = load_existing_series(args)
    d = f.parent
    running = [p for p in part_folders(d) if render_stage.lock_owner(d / p)]
    if running:
        raise UserError(f"a render is running on {args.slug} {running[0]}; wait for it or stop it")
    size = sum(x.stat().st_size for x in d.rglob("*") if x.is_file())
    if not args.yes:
        print(f"would delete {d} ({size / 1e6:.1f} MB: {len(series.parts)} part(s), cast of {len(series.cast)}); "
              f"add --yes to delete")
        return 0
    remove_series_folder(d, args.slug)
    print(f"deleted series {args.slug} ({size / 1e6:.1f} MB freed)")
    return 0


def remove_series_folder(d: Path, slug: str) -> None:
    trash = d.with_name(f".deleted-{slug}-{utcnow():%Y%m%d%H%M%S}")
    move_aside(d, trash)  # one atomic step: from here the series is gone from the library
    db.delete_series(*series_where(d))
    shutil.rmtree(trash, ignore_errors=True)
    if trash.exists():
        print(f"note: could not delete every file of {trash.name} (in use?); delete it later")


def cmd_export(args) -> int:
    """the database as JSON files (backup.export): settings without the Gemini key, catalogs, series and parts"""
    library = library_root(args)
    out = Path(args.out) if args.out else library / "export"
    n = backup.export(library, out)
    print(f"exported {n['series']} series, {n['parts']} parts, {n['catalogs']} catalogs and the settings to {out}")
    return 0


def cmd_to_gallery(args) -> int:
    """Move a series posted everywhere to the gallery: keep the series title and each part's title, YouTube and
    Instagram links; delete its folder. Dry run unless --yes."""
    f, series = load_existing_series(args)
    d = f.parent
    if why := gallery.not_posted(d):
        raise UserError(f"{args.slug} can't move to the gallery yet: {'; '.join(why)}")
    running = [p for p in part_folders(d) if render_stage.lock_owner(d / p)]
    if running:
        raise UserError(f"a render is running on {args.slug} {running[0]}; wait for it or stop it")
    if not args.yes:
        print(f"would move {args.slug} to the gallery, freeing about {gallery.size(d) / 1e6:.1f} MB; add --yes to do it")
        return 0
    kept = gallery.build(d, library_root(args))
    try:
        remove_series_folder(d, args.slug)
    except UserError:
        shutil.rmtree(kept, ignore_errors=True)  # the series is still there: no half-moved duplicate on a retry
        raise
    entry = gallery.GalleryEntry.model_validate_json((kept / "gallery.json").read_bytes())
    print(f"moved {args.slug} to the gallery ({entry.freed_bytes / 1e6:.1f} MB freed)")
    return 0


def _date(dt) -> str:
    return dt.strftime("%Y-%m-%d") if dt else "-"


def cmd_status(args) -> int:
    d = series_dir(args)
    if not series_exists(d):
        raise UserError(f"series {args.slug!r} not found at {d}")
    s = load_series(d / "series.json")
    folders = part_folders_of(d)
    for pid, folder in folders.items():
        for name in recover_stuck(d / folder):
            print(f"note: {pid} {name} was left running by a process that is gone: marked failed (interrupted)")
    print(f"{s.title} ({s.slug})  status: {s.status}  parts: {len(s.parts)}")
    print(f"voice: {s.voice.voice_name or '-'}  style: {s.style.preset} ({'locked' if s.style.locked else 'unlocked'})")
    cast = [f"{c.id} ({c.top.color}, {c.eyes}, "
            + (f"approved {_date(c.approved_at)})" if c.approved_at else "-)") for c in s.cast]
    print(f"cast: {', '.join(cast) or '-'}")
    if s.parts:
        _print_table(d, s.parts)
    for name in part_folders(d):
        if name not in folders.values():
            print(f"warning: orphan folder {name} (no part of the series)")
    return 0


def _print_table(d: Path, parts: list[str]) -> None:
    stages = list(Stages.model_fields)
    header = ["part", "title"] + [Stages.model_fields[n].alias or n for n in stages] \
        + ["stills", "final", "youtube", "instagram"]
    rows = [header]
    for pid in parts:
        f = part_dir_of(d, pid) / "part.json"
        if not part_exists(f.parent):
            rows.append([pid, "(part missing)"] + [""] * (len(header) - 2))
            continue
        p = load_part(f)
        rows.append([p.id, p.title]
                    + [getattr(getattr(p.stages, n), "status", "-") for n in stages]
                    + [_date(getattr(p.approvals, n).approved_at) for n in ("stills", "final")]
                    + [_date(post.posted_at if post else None) for post in (p.posted.youtube, p.posted.instagram)])
    widths = [max(len(r[i]) for r in rows) for i in range(len(header))]
    for r in rows:
        print("  ".join(c.ljust(w) for c, w in zip(r, widths)).rstrip())
