"""CLI handlers for approvals, series settings (captions, CTA, aspect), posting, reopen and cleanup."""


import re
import shutil
from datetime import datetime, timezone
from pathlib import Path


from .io import (part_folders_of, series_dirs, load_part, save_part,
                 save_series)
from .schemas import Approvals, Post, Posted, Stages, utcnow
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .stages import render as render_stage
from .cli_common import UserError, library_root, load_existing_series, part_dir
from .cli_series import _date


def cmd_approve(args) -> int:
    pdir = part_dir(args)
    part = load_part(pdir / "part.json")
    a = getattr(part.approvals, args.what)
    if a.approved_at:
        print(f"{args.part} {args.what} already approved at {a.approved_at:%Y-%m-%d %H:%M} UTC (kept)")
        return 0
    a.approved_at = utcnow()
    save_part(pdir / "part.json", part)
    print(f"{args.part} {args.what} approved")
    if args.what == "final":
        cleanup(pdir)
    return 0


# Only there to make final.mp4: once it is approved they are dead weight (frames alone are 1-2 GB a part).
# Kept: story.md, voice.mp3, voice-tight.wav, script-for-tts.txt, phrases.json, story.json, part.json, final.mp4,
# qa.json, upload.md, stills-sheet.png. Changing an approved video afterwards means rendering it again.
DISPOSABLE = ["frames", "audio", "captions.ass", "end-card.png",
              "preview.mp4", "test-render.mp4", "thumbs"]  # the last three: left by removed features


def cleanup(pdir: Path) -> int | None:
    """Delete a part's DISPOSABLE assets once its final is approved and finished. Returns bytes freed, or None when
    refused (no approval, no finished final.mp4, or a render running; the reason is printed)."""
    part = load_part(pdir / "part.json")
    why = ("final not approved yet" if not part.approvals.final.approved_at
           else "no finished final.mp4" if part.stages.finish.status != "done" or not (pdir / "final.mp4").is_file()
           else "a render is running on it" if render_stage.lock_owner(pdir) else None)
    if why:
        print(f"cleanup skipped: {why}; nothing deleted")
        return None
    freed, gone = 0, []
    for name in DISPOSABLE:
        f = pdir / name
        if f.is_dir():
            freed += sum(x.stat().st_size for x in f.rglob("*") if x.is_file())
            shutil.rmtree(f)
        elif f.is_file():
            freed += f.stat().st_size
            f.unlink()
        else:
            continue
        gone.append(name)
    print(f"cleanup: deleted {', '.join(gone) or 'nothing (already clean)'} ({freed / 1e6:.1f} MB freed); "
          f"final.mp4, voice and story kept")
    return freed


def cmd_cleanup(args) -> int:
    return 1 if cleanup(part_dir(args)) is None else 0


def cmd_set_captions(args) -> int:
    f, series = load_existing_series(args)
    series.style.captions = args.state == "on"
    save_series(f, series)
    print(f"{args.slug} captions: {args.state} (re-run finish to apply)")
    return 0


def cmd_set_caption_words(args) -> int:
    f, series = load_existing_series(args)
    series.style.caption_words = args.words
    save_series(f, series)
    print(f"{args.slug} caption words: {args.words} (re-run finish to apply)")
    return 0


def cmd_set_cta(args) -> int:
    f, series = load_existing_series(args)
    series.style.cta = args.state == "on"
    save_series(f, series)
    print(f"{args.slug} like & subscribe CTA: {args.state} (re-run finish to apply)")
    return 0


def cmd_set_aspect(args) -> int:
    f, series = load_existing_series(args)
    series.style.aspect = args.aspect
    save_series(f, series)
    print(f"{args.slug} aspect: {args.aspect} (parts re-run from shots to apply)")
    return 0


def cmd_mark_posted(args) -> int:
    pdir = part_dir(args)
    if not re.match(r"^https?://\S+$", args.url):
        raise UserError(f"invalid url {args.url!r}: expected http(s)://...")
    if args.date:
        try:
            when = datetime.strptime(args.date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            raise UserError(f"invalid date {args.date!r}: expected YYYY-MM-DD")
    else:
        when = utcnow()
    part = load_part(pdir / "part.json")
    old = getattr(part.posted, args.platform)
    if old and not args.force:
        raise UserError(f"{args.part} already marked posted on {args.platform} ({old.url}, {_date(old.posted_at)}); "
                        f"use --force to replace it")
    setattr(part.posted, args.platform, Post(url=args.url, posted_at=when))
    save_part(pdir / "part.json", part)
    print(f"{args.part} posted on {args.platform}: {args.url} ({_date(when)})")
    return 0


def cmd_reopen(args) -> int:
    """Start a part over (taken down, or redone): forget its posts, approvals and stage runs. Files stay; a new
    voice and story replace the old ones and Run next redoes every stage."""
    pdir = part_dir(args)
    if pid := render_stage.lock_owner(pdir):
        raise UserError(f"a render is running on {args.slug} {args.part} (pid {pid}); wait for it or stop it")
    part = load_part(pdir / "part.json")
    part.posted, part.approvals, part.stages = Posted(), Approvals(), Stages()
    save_part(pdir / "part.json", part, drop_approvals=True)
    print(f"{args.part} reopened: posts, approvals and stages cleared")
    return 0


def cmd_clean_frames(args) -> int:
    if args.posted:
        return clean_posted(args)
    if not (args.slug and args.part):
        raise UserError("clean-frames needs <slug> <part>, or --posted [<slug>]")
    if args.yes:
        raise UserError("--yes goes with --posted (one part is cleaned without asking)")
    pdir = part_dir(args)
    frames = pdir / "frames"
    if not (pdir / "final.mp4").exists() or load_part(pdir / "part.json").stages.finish.status != "done":
        raise UserError(f"{args.part} has no finished final.mp4 yet (run {args.slug} {args.part} --stage finish); "
                        f"frames kept")
    if render_stage.lock_owner(pdir):
        raise UserError("a render is running on this part; frames kept")
    if not frames.exists():
        print("no frames/ to clean")
        return 0
    size = sum(f.stat().st_size for f in frames.rglob("*") if f.is_file())
    shutil.rmtree(frames)
    print(f"deleted {frames} ({size / 1e6:.1f} MB freed)")
    return 0


def clean_posted(args) -> int:
    """frames/ of every part approved final AND posted on both platforms (one series, or the whole library).
    Dry run unless --yes."""
    if args.part:
        raise UserError("--posted cleans every posted part: give at most a <slug>")
    root = library_root(args)
    if args.slug:
        dirs = [load_existing_series(args)[0].parent]
    else:
        dirs = series_dirs(root)
    total = count = 0
    for d in dirs:
        for pid, folder in part_folders_of(d).items():
            pdir, frames = d / folder, d / folder / "frames"
            if not frames.exists():
                continue
            p = load_part(pdir / "part.json")
            if not (p.approvals.final.approved_at and p.posted.youtube and p.posted.instagram
                    and (pdir / "final.mp4").exists()):
                continue
            if render_stage.lock_owner(pdir):
                print(f"skipped {d.name} {pid}: a render is running")
                continue
            size = sum(f.stat().st_size for f in frames.rglob("*") if f.is_file())
            print(f"{'deleted' if args.yes else 'would delete'} {frames} ({size / 1e6:.1f} MB)")
            if args.yes:
                shutil.rmtree(frames)
            total, count = total + size, count + 1
    if args.yes:
        print(f"{total / 1e6:.1f} MB freed ({count} part(s))")
    else:
        print(f"dry run: {total / 1e6:.1f} MB would be freed ({count} part(s))" + "; add --yes to delete" * bool(count))
    return 0
