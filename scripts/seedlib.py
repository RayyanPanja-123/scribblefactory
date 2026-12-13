"""Pieces the seed scripts share: shape and layer builders for library items, the spoken text of a story, and the
cast + part + story setup of a seeded part. A seed script imports what it needs (`from seedlib import L, narration, seed_part`)."""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def L(shape, anchor, pts, fill="$color", width=8, behind=False, **kw):
    """one layer of a wardrobe item"""
    return {"shape": shape, "anchor": anchor, "pts": pts, "fill": fill, "width": width, "behind": behind} | kw


def sh(shape, pts, fill=None, width=8, when=None, **kw):
    """one shape of a prop or an object"""
    return {"shape": shape, "pts": pts, "fill": fill, "width": width, "when": when} | kw


def narration(story: str) -> str:
    """the spoken text on one line: every line that is not the title or a directive, with the !! marker dropped"""
    return " ".join(ln.removeprefix("!! ") for ln in story.splitlines() if ln.strip() and not ln.startswith(("#", "@"))) + "\n"


def seed_part(library, slug, part_id, title, story, upload, cast, engine=None) -> None:
    """add/replace the cast members, create the part when missing, write its story.md, upload.md and script-for-tts.txt
    (and set its engine). Existing cast and other parts are untouched; re-running rewrites only these ids and this story."""
    os.environ["SCRIBBLE_LIBRARY"] = str(library)
    from api.cast_routes import merge_cast
    from api.part_routes import put_story_md, put_upload_md, UploadText
    from pipeline.scribble import cli
    from pipeline.scribble.io import load_series, part_dir_of

    series_dir = cli.series_dir(argparse.Namespace(library=str(library), slug=slug))
    merge_cast(slug, cast)
    if part_id not in load_series(series_dir / "series.json").parts:
        cli.cmd_new_part(argparse.Namespace(library=str(library), slug=slug, title=title))
    put_story_md(slug, part_id, UploadText(text=story))
    put_upload_md(slug, part_id, UploadText(text=upload))
    (part_dir_of(series_dir, part_id) / "script-for-tts.txt").write_text(narration(story), encoding="utf-8", newline="\n")
    if engine:
        cli.cmd_set_engine(argparse.Namespace(library=str(library), slug=slug, part=part_id, engine=engine))
