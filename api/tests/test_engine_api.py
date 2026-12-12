"""A part's engine (stick | film): set through the API, kept out of part.json while it is the default, and the stages
the CLI runs follow it. Nothing here renders: the film stages that need a built film refuse with a clear message."""


import pytest

from api.tests.test_api import client, lib  # noqa: F401 (fixtures)
from pipeline.scribble.cli_pipeline import stage_of
from pipeline.scribble.io import load_part, part_dir_of, save_part
from pipeline.scribble.schemas import utcnow
from pipeline.scribble.stages import STAGES, film
from pipeline.scribble.stages.runner import StageError


def test_engine_defaults_to_stick_and_is_set_by_the_api(client, lib):  # noqa: F811
    pdir = part_dir_of(lib / "database" / "storage" / "demo", "part-01")
    assert client.get("/api/series/demo/parts/part-01").json()["part"].get("engine", "stick") == "stick"
    assert "engine" not in load_part(pdir / "part.json").model_dump(mode="json")
    assert client.put("/api/series/demo/parts/part-01/engine", json={"engine": "film"}).json()["engine"] == "film"
    assert load_part(pdir / "part.json").engine == "film"
    assert client.put("/api/series/demo/parts/part-01/engine", json={"engine": "x"}).status_code == 422
    client.put("/api/series/demo/parts/part-01/engine", json={"engine": "stick"})
    assert "engine" not in load_part(pdir / "part.json").model_dump(mode="json")


def test_stages_follow_the_engine(client, lib):  # noqa: F811
    pdir = part_dir_of(lib / "database" / "storage" / "demo", "part-01")
    assert stage_of(pdir, "render") is STAGES["render"]
    client.put("/api/series/demo/parts/part-01/engine", json={"engine": "film"})
    assert stage_of(pdir, "render") is film.STAGES["render"]
    assert stage_of(pdir, "prep") is STAGES["prep"]  # the voice stages are shared


def test_a_film_part_without_a_film_says_so(client, lib):  # noqa: F811
    pdir = part_dir_of(lib / "database" / "storage" / "demo", "part-01")
    client.put("/api/series/demo/parts/part-01/engine", json={"engine": "film"})
    with pytest.raises(StageError, match="shots.js"):
        film.run_shots(pdir)


def test_changing_engine_starts_the_render_stages_over(client, lib):  # noqa: F811
    pdir = part_dir_of(lib / "database" / "storage" / "demo", "part-01")
    m = load_part(pdir / "part.json")
    for name in ("shots", "render", "audio", "finish"):
        getattr(m.stages, name).status = "done"
    m.stages.timing.status = "done"
    m.approvals.voice.approved_at = m.approvals.stills.approved_at = utcnow()
    save_part(pdir / "part.json", m)
    client.put("/api/series/demo/parts/part-01/engine", json={"engine": "stick"})  # same engine: nothing changes
    assert load_part(pdir / "part.json").stages.render.status == "done"
    m = client.put("/api/series/demo/parts/part-01/engine", json={"engine": "film"}).json()
    assert m["stages"]["render"]["status"] == m["stages"]["finish"]["status"] == "pending"
    assert m["stages"]["timing"]["status"] == "done" and m["approvals"]["voice"]["approved_at"]  # the voice is shared
    assert m["approvals"]["stills"]["approved_at"] is None
    m = load_part(pdir / "part.json")
    m.approvals.final.approved_at = utcnow()
    save_part(pdir / "part.json", m)
    r = client.put("/api/series/demo/parts/part-01/engine", json={"engine": "stick"})
    assert r.status_code == 409 and "reopen" in r.json()["detail"]
