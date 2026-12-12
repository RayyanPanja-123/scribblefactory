"""The Film tab's API: read and save a data film's shots.json, the checker's answer, who may edit. Runs against a scratch copy of
the film tools (film.FILM is redirected), so nothing is written under the real film/ folder; no still is drawn."""

import json
import shutil

import pytest

from api.tests.test_api import client, lib  # noqa: F401 (fixtures)
from pipeline.scribble.io import load_part, part_dir_of, save_part
from pipeline.scribble.schemas import utcnow
from pipeline.scribble.stages import film

URL = "/api/series/demo/parts/part-01/film"
GOOD = {"format": 1, "cast": [], "shots": [{"id": "a", "from": 0, "stage": {"use": "studio"}, "camera": {"pos": [[0, 2, 9]], "look": [[0, 1, 0]]}}]}


@pytest.fixture
def scratch(tmp_path, monkeypatch, client, lib):  # noqa: F811
    root = tmp_path / "film"
    for sub in ("catalog", "lib", "tools"):
        (root / sub).mkdir(parents=True)
    shutil.copy(film.FILM / "catalog" / "kits.json", root / "catalog")
    shutil.copy(film.FILM / "lib" / "spec.js", root / "lib")
    shutil.copy(film.FILM / "tools" / "spec.mjs", root / "tools")
    (tmp_path / "library" / "sfx").mkdir(parents=True)
    (tmp_path / "library" / "sfx" / "sfx.json").write_text(json.dumps({"sfx": [{"id": "pop"}]}), encoding="utf-8")
    monkeypatch.setattr(film, "FILM", root)
    monkeypatch.setattr(film, "REPO", tmp_path)
    pdir = part_dir_of(lib / "database" / "storage" / "demo", "part-01")
    (pdir / "phrases.json").write_text(json.dumps({"words": [{"text": "Hello", "start": 0, "end": .5}, {"text": "there.", "start": .5, "end": 1}, {"text": "Bye.", "start": 1.5, "end": 2}]}), encoding="utf-8")
    client.put("/api/series/demo/parts/part-01/engine", json={"engine": "film"})
    return pdir


def test_a_stick_part_has_no_film_tab(client, lib):  # noqa: F811
    assert client.get(URL).status_code == 409


def test_empty_film_lists_sentences_and_kits(client, scratch):  # noqa: F811
    d = client.get(URL).json()
    assert d["spec"] is None and [s["text"] for s in d["sentences"]] == ["Hello there.", "Bye."]
    assert "studio" in d["kits"] and d["sfx"] == ["pop"] and d["stills_ready"] is False


def test_save_writes_the_file_and_reports_mistakes(client, scratch):  # noqa: F811
    r = client.put(URL, json={"spec": GOOD})
    assert r.status_code == 200, r.text
    assert r.json()["diagnostics"]["errors"] == []
    f = film.film_dir(scratch)
    assert json.loads((f / "shots.json").read_text(encoding="utf-8")) == GOOD and (f / "shots.js").read_text(encoding="utf-8") == film.STUB
    bad = {**GOOD, "shots": [{**GOOD["shots"][0], "stage": {"use": "moon"}}]}
    errs = client.put(URL, json={"spec": bad}).json()["diagnostics"]["errors"]
    assert any("moon" in e for e in errs)
    assert client.get(URL).json()["diagnostics"]["errors"] == errs  # the file keeps the mistake; the answer says so


def test_no_save_after_final_or_over_a_hand_written_film(client, scratch):  # noqa: F811
    f = film.film_dir(scratch)
    f.mkdir(parents=True)
    (f / "shots.js").write_text("export const shots = [];", encoding="utf-8")
    assert client.get(URL).json()["hand_written"] is True
    assert client.put(URL, json={"spec": GOOD}).status_code == 409
    (f / "shots.js").unlink()
    m = load_part(scratch / "part.json")
    m.approvals.final.approved_at = utcnow()
    save_part(scratch / "part.json", m)
    assert client.put(URL, json={"spec": GOOD}).status_code == 409


def test_a_still_needs_the_shots_step(client, scratch):  # noqa: F811
    client.put(URL, json={"spec": GOOD})
    r = client.post(URL + "/still", json={"shot": "a"})
    assert r.status_code == 409 and "Shots" in r.json()["detail"]
    assert client.get(URL + "/still.png").status_code == 404


def test_the_ai_prompt_has_the_script_the_kits_and_the_rules(client, scratch):  # noqa: F811
    t = client.get(URL + "/prompt").text
    assert "s1 (" in t and "Hello there." in t and "s2 (" in t       # the script, one line per sentence with its length
    assert "- studio [stage]" in t and "- waveRings [prop]" in t       # the kits
    assert "SOUNDS" in t and "pop" in t and "ONE JSON object" in t


def test_checking_a_draft_does_not_save_it(client, scratch):  # noqa: F811
    bad = {**GOOD, "shots": [{**GOOD["shots"][0], "stage": {"use": "moon"}}]}
    errs = client.post(URL + "/check", json={"spec": bad}).json()["errors"]
    assert any("moon" in e for e in errs)
    assert client.post(URL + "/check", json={"spec": GOOD}).json()["errors"] == []
    f = film.film_dir(scratch)
    assert not (f / "shots.json").exists() and not (f / "_work" / "draft-check.json").exists()
