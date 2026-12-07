"""Load and save series.json and part.json (a save never drops an existing approval), part folders, series bytes, and which cast / stories use an item."""

import hashlib
import json
import re
from pathlib import Path
from . import db
from .directives import canon
from .schemas import (PartModel, SeriesModel)
from .io_files import (storage_root)


# A series and its parts are database rows (db.py). The code still names them by their old files, as keys:
# <series folder>/series.json is the series, <part folder>/part.json the part; an old file found there is imported
# (adopt) and kept as <name>.imported.
SERIES_FILE, PART_FILE = "series.json", "part.json"


def series_where(series_dir) -> tuple[Path, str]:
    """(library, slug) of a series folder: library/database/storage/<slug>, or <library>/<slug> (bare, in tests)"""
    d = Path(series_dir)
    inside = d.parent.name == "storage" and d.parent.parent.name == "database"
    return (d.parent.parent.parent if inside else d.parent), d.name


def adopt(series_dir) -> None:
    """import an old series.json, and every part.json beside it, of this series folder into the database; each
    file is kept as <name>.imported"""
    d = Path(series_dir)
    f = d / SERIES_FILE
    old_parts = sorted(d.glob(f"*/{PART_FILE}")) if d.is_dir() else []
    if not f.is_file() and not old_parts:
        return
    library, slug = series_where(d)
    if f.is_file():
        text = f.read_text(encoding="utf-8")
        s = SeriesModel.model_validate_json(text)
        db.put_series(library, {**s.model_dump(mode="json"), "slug": slug}, cast_uses(s), file_text=text)
        db.retire(f)
    if db.get_series(library, slug) is None:
        return  # parts without their series: left for when it is there
    for pf in old_parts:
        db.put_part(library, slug, pf.parent.name, PartModel.model_validate_json(pf.read_bytes()).model_dump(mode="json"))
        db.retire(pf)


def series_exists(series_dir) -> bool:
    adopt(series_dir)
    return db.get_series(*series_where(series_dir)) is not None


def series_dirs(library) -> list[Path]:
    """every series folder of the library, by slug"""
    root = storage_root(library)
    for d in (root.iterdir() if root.is_dir() else []):
        if (d / SERIES_FILE).is_file():
            adopt(d)
    return [root / slug for slug in db.series_slugs(library)]


def load_series(path) -> SeriesModel:
    """the series of this (former) series.json path; FileNotFoundError when there is none"""
    d = Path(path).parent
    adopt(d)
    data = db.get_series(*series_where(d))
    if data is None:
        raise FileNotFoundError(f"no series {d.name!r} in the database")
    return SeriesModel.model_validate(data)


# one cast member's render (cli cast-sheet <slug> [id]): <series>/cast/<id>.png (every pose in one row, plus a row
# per named look), <id>-idle.png (the card picture) and <id>.key (the look it was drawn from)
def cast_files(series_dir, cast_id: str) -> dict[str, Path]:
    d = Path(series_dir) / "cast"
    return {"sheet": d / f"{cast_id}.png", "idle": d / f"{cast_id}-idle.png", "key": d / f"{cast_id}.key"}


def cast_key(c) -> str:
    return hashlib.sha256(c.look().encode()).hexdigest()


def cast_render_current(series_dir, c) -> bool:
    """this member's render shows its look now. A look change, or a library drawing it uses changing
    (_clear_approvals drops the key), makes it stale: approving waits for a re-render."""
    f = cast_files(series_dir, c.id)
    return f["sheet"].is_file() and f["key"].is_file() and f["key"].read_text().strip() == cast_key(c)


def cast_uses(series: SeriesModel) -> dict[str, list[tuple[str, str]]]:
    """cast id -> the library items it uses: ("props", kind) held, ("wardrobe", id) worn in any look, ("creatures",
    body). Stored with the cast (db.cast_uses), so "who uses this item" is one query."""
    return {c.id: [*(("props", p.kind) for p in c.props), *(("wardrobe", wid) for _, wid in c.wardrobe()),
                   ("creatures", c.body)] for c in series.cast}


def _cast_using(library, kind: str, item_id: str) -> list[tuple[Path, str]]:
    """(series.json, cast id) for every cast member, in every series of the library, using this item"""
    dirs = series_dirs(library)  # also imports a series.json dropped into a series folder
    if db.uses_missing(library):  # a library from before cast_uses: filled once (not re-saved: hashes stay)
        for d in dirs:
            db.put_uses(library, d.name, cast_uses(load_series(d / SERIES_FILE)))
    return [(storage_root(library) / slug / SERIES_FILE, cid) for slug, cid in db.cast_users(library, kind, item_id)]


def _cast_names(pairs) -> list[str]:
    """(series.json, cast id) pairs as "<series folder>/<cast id>" """
    return [f"{f.parent.name}/{cid}" for f, cid in pairs]


def all_parts(library) -> list[tuple[str, Path]]:
    """("<slug>/<part id>", part folder) for every part of every series in the library"""
    return [(f"{d.name}/{pid}", d / folder) for d in series_dirs(library) for pid, folder in part_folders_of(d).items()]


def _stories_with(library, wants) -> list[str]:
    """"<slug>/<part id>" for every story.md in the library with a line (stripped) that wants(line)"""
    return [name for name, pdir in all_parts(library) if (f := pdir / "story.md").is_file()
            and any(wants(line.strip()) for line in canon(f.read_text(encoding="utf-8")).splitlines())]


def _clear_approvals(pairs) -> list[str]:
    """clear the cast approval of each (series.json, cast id); "<slug>/<cast id>" for each one cleared"""
    cleared = []
    for f, cid in pairs:
        cast_files(f.parent, cid)["key"].unlink(missing_ok=True)  # its render shows the old drawing
        series = load_series(f)
        c = next(c for c in series.cast if c.id == cid)
        if c.approved_at:
            c.approved_at = None
            # written directly: save_series would restore the approval (it only ever adds approvals)
            write_series(f, series)
            cleared.append(f"{series.slug}/{cid}")
    return cleared


def load_part(path) -> PartModel:
    """the part whose folder holds this (former) part.json path; FileNotFoundError when there is none"""
    pdir = Path(path).parent
    adopt(pdir.parent)
    library, slug = series_where(pdir.parent)
    data = db.get_part(library, slug, pdir.name)
    if data is None:
        raise FileNotFoundError(f"no part in {pdir}")
    return PartModel.model_validate(data)


def part_exists(part_dir) -> bool:
    part_dir = Path(part_dir)
    adopt(part_dir.parent)
    return db.get_part(*series_where(part_dir.parent), part_dir.name) is not None


def part_folders_of(series_dir) -> dict[str, str]:
    """part id -> its folder name, by number"""
    adopt(series_dir)
    return db.part_folders(*series_where(series_dir))


def part_dir_of(series_dir, part_id: str) -> Path:
    """the folder of this part (series_dir / its folder; series_dir / part_id when there is no such part)"""
    return Path(series_dir) / part_folders_of(series_dir).get(part_id, part_id)


def part_id_of(part_dir) -> str:
    """the part id (part-NN) of a part folder"""
    return load_part(Path(part_dir) / PART_FILE).id


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "new-story"


def part_folder_name(number: int, title: str) -> str:
    """a part's folder: 01-<title slug>, so folders sort in part order and never clash"""
    return f"{number:02d}-{slugify(title)}"


def _managed_series_status(series_dir: Path, model: SeriesModel) -> str:
    """Derive the workflow status while leaving archived as an explicit manual state."""
    if model.status == "archived":
        return "archived"
    folders = list(part_folders_of(series_dir).values())
    if not folders:
        return "draft"
    parts = [load_part(series_dir / f / PART_FILE) for f in folders]
    complete = all(p.stages.finish.status == "done"
                   and p.approvals.final.approved_at
                   and (p.posted.youtube or p.posted.instagram)
                   for p in parts)
    return "complete" if complete else "active"


def write_series(path, model: SeriesModel) -> None:
    """store the series as it is: approvals cleared on purpose stay cleared (save_series keeps every approval)"""
    d = Path(path).parent
    library, slug = series_where(d)
    db.put_series(library, {**model.model_dump(mode="json"), "slug": slug}, cast_uses(model))


def save_series(path, model: SeriesModel) -> None:
    """add or update the series of this (former) series.json path; never drops a cast approval. Its parts are
    their own rows (save_part): model.parts is not stored."""
    d = Path(path).parent
    if series_exists(d):
        on_disk = {c.id: c.approved_at for c in load_series(path).cast}
        for c in model.cast:
            if c.approved_at is None and on_disk.get(c.id):
                c.approved_at = on_disk[c.id]
        model.status = _managed_series_status(d, model)
    else:
        model.status = "draft" if model.status != "archived" else "archived"
    write_series(path, model)


def save_part(path, model: PartModel, *, drop_approvals: bool = False) -> None:
    """add or update the part in the folder of this (former) part.json path; never drops an approval unless
    drop_approvals (reopen: the part starts over)"""
    pdir = Path(path).parent
    library, slug = series_where(pdir.parent)
    if part_exists(pdir) and not drop_approvals:
        old = load_part(path).approvals
        for name in ("story", "voice", "plan", "stills", "final"):
            kept = getattr(old, name).approved_at
            if kept and getattr(model.approvals, name).approved_at is None:
                getattr(model.approvals, name).approved_at = kept
    db.put_part(library, slug, pdir.name, model.model_dump(mode="json"))
    series = load_series(pdir.parent / SERIES_FILE)
    updated = _managed_series_status(pdir.parent, series)
    if series.status != updated:
        series.status = updated
        write_series(pdir.parent / SERIES_FILE, series)


def series_bytes(series_dir) -> bytes | None:
    """the series as its old series.json held it, byte for byte (None: no such series), so stage and frame hashes
    over ../series.json stay what they were before the database"""
    if not series_exists(series_dir):
        return None
    if (text := db.series_file_text(*series_where(series_dir))) is not None:
        return text.encode()  # imported and not saved since: the file's own bytes
    d = load_series(Path(series_dir) / SERIES_FILE).model_dump(mode="json")
    d["voice"].pop("tts", None)  # the TTS voices (narrator, cast): hashed by the tts stage alone, so choosing one
    for c in d["cast"]:            # never re-plans or re-renders
        c.pop("voice", None)
    return (json.dumps(d, indent=2, ensure_ascii=False) + "\n").encode()
