"""Shared by the CLI handlers: the user-error type, where the library, a series and a part are, and the stage gate."""


import os
from pathlib import Path

from pydantic import TypeAdapter, ValidationError

from .io import (part_dir_of, part_exists, series_exists, storage_root, load_part, load_series)
from .schemas import PartId, SeriesModel, Slug
from .cli_parser import VOICE_TEST_TEXT, Parser  # noqa: F401 (re-exported)
from .stages import film as film_stage
from .stages import render as render_stage
from .stages.runner import StageError


class UserError(Exception):
    pass


def library_root(args) -> Path:
    return Path(args.library or os.environ.get("SCRIBBLE_LIBRARY") or "library")


def series_dir(args) -> Path:
    try:
        TypeAdapter(Slug).validate_python(args.slug)  # also blocks path tricks like ../x
    except ValidationError:
        raise UserError(f"invalid slug {args.slug!r}: use lowercase a-z, 0-9 and single dashes")
    return storage_root(library_root(args)) / args.slug


def load_existing_series(args) -> tuple[Path, SeriesModel]:
    f = series_dir(args) / "series.json"
    if not series_exists(f.parent):
        raise UserError(f"series {args.slug!r} not found at {f.parent}")
    return f, load_series(f)


def part_dir(args) -> Path:
    try:
        TypeAdapter(PartId).validate_python(args.part)
    except ValidationError:
        raise UserError(f"invalid part {args.part!r}: expected part-NN")
    pdir = part_dir_of(series_dir(args), args.part)
    if not part_exists(pdir):
        raise UserError(f"part {args.part!r} not found at {pdir}")
    return pdir


def gate(pdir: Path, needs: tuple[str, ...]) -> None:
    """Approvals and the render lock, checked before a render as user errors (the stage status stays untouched)."""
    pid = render_stage.lock_owner(pdir)
    if pid:
        raise UserError(f"another render is running on {pdir.parent.name} {pdir.name} (pid {pid}); wait for it or stop it")
    try:
        (film_stage if load_part(pdir / "part.json").engine == "film" else render_stage).check_gate(pdir, needs)
    except StageError as e:
        raise UserError(str(e))
