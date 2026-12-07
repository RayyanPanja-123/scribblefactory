"""Where series folders live, and atomic file writes (temp file + replace, retried while a scanner holds the target)."""

import json
import os
import tempfile
import time
from pathlib import Path


# User-owned files a save must never write to.
PROTECTED = {"story.md", "voice.mp3"}


REPLACE_RETRIES = 5


def storage_root(library) -> Path:
    """where every series folder lives: library/database/storage/<slug>/<part>"""
    return Path(library) / "database" / "storage"


def library_of(path) -> Path:
    """the library a part folder (or a file in one) belongs to: the folder above database/storage. A part folder
    outside database/storage (a bare one in tests) has the library two levels up, the layout before storage."""
    p = Path(path)
    for q in (p, *p.parents):
        if q.name == "storage" and q.parent.name == "database":
            return q.parent.parent
    return p.parents[1] if p.is_dir() or p.name.startswith("part-") else p.parents[2]


def atomic_write_json(path, data) -> None:
    atomic_write_text(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def atomic_write_text(path, text: str) -> None:
    atomic_write_bytes(path, text.encode("utf-8"))


def atomic_write_bytes(path, data: bytes) -> None:
    """Write via temp file in the same dir + fsync + os.replace (atomic on Windows and POSIX)."""
    path = Path(path)
    if path.name in PROTECTED:
        raise ValueError(f"refusing to write protected file {path.name}")
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        replace_file(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def replace_file(tmp, path) -> None:
    """os.replace, retried: on Windows it fails with PermissionError while another process
    (editor, antivirus, indexer) has the target open."""
    if Path(path).name in PROTECTED:
        raise ValueError(f"refusing to write protected file {Path(path).name}")
    for attempt in range(REPLACE_RETRIES + 1):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == REPLACE_RETRIES:
                raise
            time.sleep(0.1)
