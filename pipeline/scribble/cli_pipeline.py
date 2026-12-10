"""CLI handlers that run the pipeline: style, run a stage, check the story, render, cast sheet and stills."""


import functools
import shutil
import subprocess
from pathlib import Path


from . import sheet, storycheck
from .io import (atomic_write_json, cast_files, cast_key, load_part, save_series)
from .schemas import StoryModel
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .stages import STAGES
from .stages import render as render_stage
from .stages.runner import run_stage
from .cli_common import UserError, gate, load_existing_series, part_dir


RENDER = Path(__file__).resolve().parents[2] / "engine" / "render.mjs"


CAST_SHEET_COLS = 18   # one row per cast member: idle, walk, talk, 8 expressions, stagger, lie, eat, give, carried,


                       # cheer, angry mood (engine/render.mjs POSES)
STILLS_SHEET_COLS = 6


def cmd_set_style(args) -> int:
    f, series = load_existing_series(args)
    if series.style.locked:
        raise UserError(f"{args.slug} style is locked ({series.style.preset!r}), not changing it")
    series.style.preset = args.preset
    save_series(f, series)
    print(f"{args.slug} style: {args.preset}")
    return 0


def cmd_run(args) -> int:
    pdir = part_dir(args)
    stage = STAGES[args.stage]
    result = run_stage(pdir, args.stage, stage.run, force=args.force, inputs=stage.INPUTS, outputs=stage.OUTPUTS,
                       extra=getattr(stage, "extra_inputs", None))
    return 1 if result == "failed" else 0


def cmd_check_story(args) -> int:
    pdir = part_dir(args)
    result = storycheck.check_story_plain(pdir)
    print(storycheck.report(result))
    return 0 if result["ok"] else 1


def replan(pdir: Path, args) -> None:
    """A render starts from a fresh story.json: prep/tts/import_check/timing run again if they already ran and
    story.md changed since, then shots and validate (the planner may have changed since the last plan; approvals are
    not touched). --keep-plan renders the story.json as it is (hand edits)."""
    if getattr(args, "keep_plan", False):
        return
    for name in ("prep", "tts", "import_check", "timing"):  # a stage that ran and whose inputs changed (story.md edited) runs again
        part = load_part(pdir / "part.json")
        if getattr(part.stages, name) and getattr(part.stages, name).status == "done":
            stage = STAGES[name]
            if run_stage(pdir, name, stage.run, inputs=stage.INPUTS, outputs=stage.OUTPUTS,
                         extra=getattr(stage, "extra_inputs", None)) == "failed":
                raise UserError(f"{name} failed: fix story.md or the voice")
    for name in ("shots", "validate"):
        stage = STAGES[name]
        if run_stage(pdir, name, stage.run, force=True, inputs=stage.INPUTS, outputs=stage.OUTPUTS,
                     extra=getattr(stage, "extra_inputs", None)) == "failed":
            raise UserError(f"{name} failed: fix story.md (or render with --keep-plan to use the current story.json)")


def cmd_render(args) -> int:
    pdir = part_dir(args)
    gate(pdir, ("stills",))
    replan(pdir, args)
    fn = functools.partial(render_stage.run, workers=args.workers, swiftshader=args.swiftshader, force=args.force)
    result = run_stage(pdir, "render", fn, force=args.force, inputs=render_stage.INPUTS, outputs=render_stage.OUTPUTS)
    return 1 if result == "failed" else 0


def run_engine(*args) -> None:
    """node engine/render.mjs <args>; its output streams straight to the terminal."""
    node = shutil.which("node")
    if not node:
        raise UserError("node not found on PATH")
    r = subprocess.run([node, str(RENDER), *map(str, args)])
    if r.returncode != 0:
        raise UserError(f"render.mjs failed (exit {r.returncode})")


def cmd_cast_sheet(args) -> int:
    f, series = load_existing_series(args)
    if not series.cast:
        raise UserError(f"{args.slug} has no cast: add some with cast-add")
    known = {c.id: c for c in series.cast}
    if unknown := [i for i in args.ids if i not in known]:
        raise UserError(f"cast id {unknown[0]!r} not in {args.slug} (cast: {', '.join(known)})")
    todo = [known[i] for i in dict.fromkeys(args.ids)] or series.cast
    # the looks as the engine reads them now, not as they may be edited mid-render
    keys = {c.id: cast_key(c) for c in todo}
    frames, out = f.parent / "cast-frames", f.parent / "cast"
    frames.mkdir(exist_ok=True)
    out.mkdir(exist_ok=True)
    batch = frames / "batch.json"
    atomic_write_json(batch, [["--series", str(f.parent), "--cast-sheet", "--cast", c.id] for c in todo])
    try:
        run_engine("--batch", batch)  # one browser for all of them
    except UserError as e:
        failed = e
    else:
        failed = None
    done = []
    for c in todo:  # each member whose job finished has a manifest (the engine empties its folder first)
        d, files = frames / c.id, cast_files(f.parent, c.id)
        if not (d / "manifest.json").is_file():
            continue
        sheet.from_manifest(d, files["sheet"], cols=CAST_SHEET_COLS)
        shutil.copyfile(d / f"{c.id}-idle.png", files["idle"])
        files["key"].write_text(keys[c.id])
        done.append(c.id)
    print(f"cast rendered: {', '.join(done) or 'none'} -> {out}")
    if failed:
        raise failed
    return 0


def cmd_render_stills(args) -> int:
    pdir = part_dir(args)
    replan(pdir, args)
    if not (pdir / "story.json").exists():
        raise UserError(f"{pdir / 'story.json'} not found: run --stage shots first")
    story = StoryModel.model_validate_json((pdir / "story.json").read_bytes())
    _, series = load_existing_series(args)
    waiting = render_stage.unapproved_cast(story, series)
    if waiting:
        raise UserError(f"cast not approved: {', '.join(waiting)}. Check the cast sheet (cast-sheet {args.slug}), "
                        f"then approve-cast {args.slug} <id>.")
    run_engine("--part", pdir, "--stills")
    out = sheet.from_manifest(pdir / "frames" / "stills", pdir / "stills-sheet.png", cols=STILLS_SHEET_COLS)
    print(f"stills sheet: {out}")
    return 0
