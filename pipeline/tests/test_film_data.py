"""A film part may be data (film/<series>/<part>/shots.json): the film stages write the shots.js stub, refuse a hand-written
shots.js next to it, and the render/audio hashes follow shots.json."""
import json

import pytest

from pipeline.scribble.stages import film
from pipeline.scribble.stages.runner import StageError


@pytest.fixture
def part(tmp_path, monkeypatch):
    root = tmp_path / "film"
    (root / "catalog").mkdir(parents=True)
    monkeypatch.setattr(film, "FILM", root)
    monkeypatch.setattr(film, "part_id_of", lambda p: p.name)   # the id lookup needs a real library
    pdir = tmp_path / "lib" / "ser" / "01-part"
    pdir.mkdir(parents=True)
    d = film.film_dir(pdir)
    d.mkdir(parents=True)
    (d / "film.json").write_text(json.dumps({"title": "T"}), encoding="utf-8")
    return pdir, d


def test_shots_json_writes_the_stub(part):
    pdir, d = part
    (d / "shots.json").write_text("{}", encoding="utf-8")
    film.sync_config(pdir)
    assert (d / "shots.js").read_text(encoding="utf-8") == film.STUB
    film.sync_config(pdir)  # the stub itself is fine the second time


def test_both_films_is_an_error(part):
    pdir, d = part
    (d / "shots.json").write_text("{}", encoding="utf-8")
    (d / "shots.js").write_text("export const shots = [];", encoding="utf-8")
    with pytest.raises(StageError, match="both"):
        film.sync_config(pdir)


def test_no_film_is_an_error(part):
    with pytest.raises(StageError, match="shots.json"):
        film.sync_config(part[0])


def test_hashes_follow_shots_json(part):
    pdir, d = part
    (d / "shots.json").write_text("{}", encoding="utf-8")
    a, b = film.render_hash(pdir), film.audio_hash(pdir)
    (d / "shots.json").write_text('{"x": 1}', encoding="utf-8")
    assert film.render_hash(pdir) != a and film.audio_hash(pdir) != b
