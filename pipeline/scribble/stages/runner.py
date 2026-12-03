"""Run one stage of a part, tracking status/timestamps/inputs hash in part.json."""

import hashlib
import json
import os
import traceback
from pathlib import Path

from ..io import LIBRARY_FILES, library_of, load_part, save_part, series_bytes, used_catalog_bytes
from ..schemas import Stage, utcnow


class StageError(Exception):
    """Expected stage failure; the message is stored in part.json."""


def inputs_hash(part_dir: Path, inputs, extra=None) -> str:
    """sha256 over the input files (a directory: the files directly inside it), plus extra(part_dir) as JSON:
    the few values a stage uses from a file it shouldn't hash whole"""
    h = hashlib.sha256()
    if (value := extra(part_dir) if extra else None) is not None:  # None: nothing to add (the hash as it was before)
        h.update(json.dumps(value, sort_keys=True).encode() + b"\0")
    for name in sorted(inputs):
        # ../../x: a library-level input (catalog, sfx), from the library above database/storage; the hash only ever
        # sees the name, so it is the same as when series folders sat in the library itself
        library_level = name.startswith("../../")
        f = library_of(part_dir) / name.removeprefix("../../") if library_level else part_dir / name
        if library_level and f.name == "worlds.json" and not used_catalog_bytes(f.parent, f.name, part_dir):
            continue  # no world touches this part: hashed as before worlds.json was an input (nothing re-renders)
        h.update(name.encode() + b"\0")
        if f.is_dir():  # a directory input: the names and bytes of the files directly inside it
            for x in sorted(x for x in f.iterdir() if x.is_file()):
                h.update(x.name.encode() + b"\0" + x.read_bytes() + b"\0")
        elif library_level and f.name in LIBRARY_FILES:  # a catalog: the rows this part uses, from the database
            h.update(used_catalog_bytes(f.parent, f.name, part_dir) or b"<missing>")
        elif name == "../series.json":  # the series: its old file's bytes, from the database
            h.update(series_bytes(part_dir.parent) or b"<missing>")
        else:
            h.update(f.read_bytes() if f.exists() else b"<missing>")
        h.update(b"\0")
    return h.hexdigest()


def _update(part_json: Path, name: str, **fields) -> None:
    part = load_part(part_json)
    field = "validate_" if name == "validate" else name
    if (stage := getattr(part.stages, field)) is None:  # an optional stage (tts) on its first run
        stage = Stage()
        setattr(part.stages, field, stage)
    for k, v in fields.items():
        setattr(stage, k, v)
    save_part(part_json, part)


def run_stage(part_dir, name, fn, force=False, inputs=(), outputs=(), extra=None) -> str:
    """Run fn(part_dir). Returns "done", "skipped" or "failed".

    Skips when the stage is done, its input files hash the same, its outputs exist and not force.
    """
    part_dir = Path(part_dir)
    part_json = part_dir / "part.json"
    stage = getattr(load_part(part_json).stages, "validate_" if name == "validate" else name) or Stage()
    digest = inputs_hash(part_dir, inputs, extra)
    if (not force and stage.status == "done" and stage.inputs_hash == digest
            and all((part_dir / o).exists() for o in outputs)):
        print(f"{name}: skipped (up to date)")
        return "skipped"

    print(f"{name}: running")
    _update(part_json, name, status="running", started_at=utcnow(), finished_at=None, error=None, inputs_hash=None,
            pid=os.getpid())
    try:
        fn(part_dir)
    except BaseException as e:
        msg = str(e) or type(e).__name__
        _update(part_json, name, status="failed", finished_at=utcnow(), error=msg, pid=None)
        if not isinstance(e, Exception):  # Ctrl+C etc: record, then let it propagate
            raise
        if not isinstance(e, StageError):
            traceback.print_exc()  # unexpected: keep the trace for debugging
        print(f"{name}: failed: {msg}")
        return "failed"
    _update(part_json, name, status="done", finished_at=utcnow(), inputs_hash=digest, pid=None)
    print(f"{name}: done")
    return "done"


def recover_stuck(part_dir) -> list[str]:
    """Stages left at "running" by a process that is gone (killed, crashed, machine restarted) -> failed
    "interrupted", so they can run again. A stage whose process still runs, or with a live render lock, is left alone.
    Returns the stage names changed."""
    from .render import RUNNER_PROCESS, lock_owner, pid_alive, process_name  # render imports this module
    part_json = Path(part_dir) / "part.json"
    part = load_part(part_json)
    stuck = []
    for field, info in type(part.stages).model_fields.items():
        stage = getattr(part.stages, field)
        if stage is None or stage.status != "running":
            continue
        live = stage.pid and pid_alive(stage.pid) and RUNNER_PROCESS.match(process_name(stage.pid) or "")
        if live or (field == "render" and lock_owner(Path(part_dir))):
            continue
        stuck.append(info.alias or field)
    for name in stuck:  # re-read per stage: _update is the one writer of stage fields
        _update(part_json, name, status="failed", finished_at=utcnow(), error="interrupted", pid=None)
    return stuck
