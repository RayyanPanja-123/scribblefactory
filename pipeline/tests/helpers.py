import shutil
import sqlite3
from pathlib import Path

from pipeline.scribble.io import cast_files, cast_key, load_series


def patch_shots(monkeypatch, name, value) -> None:
    """set a planner constant everywhere it is read: shots.py and each shot_* module keep their own binding of it"""
    import importlib
    import pkgutil

    from pipeline.scribble import stages
    for m in pkgutil.iter_modules(stages.__path__):
        if m.name.startswith("shot"):
            mod = importlib.import_module(f"{stages.__name__}.{m.name}")
            if hasattr(mod, name):
                monkeypatch.setattr(mod, name, value)


def rendered(series_dir) -> None:
    """what cast-sheet leaves behind, for every cast member's current look: approve-cast accepts them"""
    for c in load_series(Path(series_dir) / "series.json").cast:
        f = cast_files(series_dir, c.id)
        f["sheet"].parent.mkdir(exist_ok=True)
        f["sheet"].write_bytes(b"png")
        f["idle"].write_bytes(b"png")
        f["key"].write_text(cast_key(c))


def new_part(library, number: int = 1, title: str = "T", slug: str = "s") -> Path:
    """a part folder of a series (created when missing) in library's database/storage: what stage tests run on"""
    from datetime import datetime, timezone
    from pipeline.scribble.io import save_part, save_series, series_exists
    from pipeline.scribble.schemas import PartModel, SeriesModel, Style, Voice
    d = Path(library) / "database" / "storage" / slug
    if not series_exists(d):
        d.mkdir(parents=True, exist_ok=True)
        save_series(d / "series.json", SeriesModel(slug=slug, title=slug.title(), created_at=datetime.now(timezone.utc),
                                                   voice=Voice(voice_name=""), style=Style(preset="default")))
    p = d / f"part-{number:02d}"
    p.mkdir(exist_ok=True)
    save_part(p / "part.json", PartModel(id=f"part-{number:02d}", number=number, title=title))
    return p


REAL_LIBRARY = Path(__file__).resolve().parents[2] / "library"
COPY_SUFFIXES = {".md", ".json", ".txt", ".mp3", ".wav"}  # what stages read from a part folder (no frames or video)


def library_copy(tmp_path, src: Path = REAL_LIBRARY) -> Path:
    """a working copy of a library in tmp_path: its database (sqlite backup API, source opened read-only), its loose
    files (settings, sfx) and its part folders' story / timing / voice files, never frames or video. Tests that need
    real data use this, never the real library."""
    dst = Path(tmp_path) / "library"
    (dst / "database").mkdir(parents=True)
    source = sqlite3.connect(f"file:{(src / 'database' / 'scribble.db').as_posix()}?mode=ro", uri=True)
    copy = sqlite3.connect(dst / "database" / "scribble.db")
    try:
        source.backup(copy)
    finally:
        copy.close()
        source.close()
    for f in src.iterdir():
        if f.is_file():
            shutil.copy(f, dst / f.name)
    if (src / "sfx").is_dir():
        shutil.copytree(src / "sfx", dst / "sfx")
    for f in (src / "database" / "storage").rglob("*"):
        if f.is_file() and f.suffix in COPY_SUFFIXES and "frames" not in f.parts and f.name != "audio":
            out = dst / f.relative_to(src)
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(f, out)
    return dst


# the props the starter library holds (migration 0007): tests that plan or parse @do pass them as the library's kinds
STARTER_PROPS = ("clipboard", "stopwatch", "bottle", "syringe", "apple", "medal")
