"""Record narration routes: take, judged, approve / reject, changed text, TTS parts refused, start over (no Whisper:
the speech model is stubbed, the audio is synthetic)."""

import numpy as np
import pytest
from fastapi.testclient import TestClient

import api.main as m
from api import record_routes
from pipeline.scribble import recording as rec
from pipeline.scribble.cli import main as cli
from pipeline.scribble.io import load_part, part_dir_of, save_part
from pipeline.tests.test_recording import STORY, SCRIPT, voice

P = "/api/series/demo/parts/part-01/recording"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("SCRIBBLE_LIBRARY", str(tmp_path))
    assert cli(["new-series", "demo", "--title", "Demo"]) == 0
    assert cli(["new-part", "demo", "--title", "Pilot"]) == 0
    d = part_dir_of(tmp_path / "database" / "storage" / "demo", "part-01")
    (d / "story.md").write_text(STORY, encoding="utf-8")
    (d / "script-for-tts.txt").write_text(SCRIPT, encoding="utf-8")
    monkeypatch.setattr(rec, "heard_words", lambda p: [("the", 0, 0.3), ("emperor", 0.3, 0.7), ("marched", 0.7, 1.0)])
    c = TestClient(m.app)
    c.part_dir = d
    return c


def wav(tmp_path):
    f = tmp_path / "t.wav"
    rec._wav(voice(1.5), f)
    return f.read_bytes()


def test_take_approve_reject_and_changed_text(client, tmp_path):
    got = client.get(P).json()
    assert [(r["line"], r["status"]) for r in got["lines"]] == [(2, "none"), (4, "none")]
    assert got["lines"][0]["text"] == "The emperor marched to the sea."
    r = client.put(f"{P}/lines/2/take", content=wav(tmp_path))
    assert r.status_code == 200
    rep = r.json()["report"]
    assert [w["state"] for w in rep["words"]][:3] == ["ok", "ok", "ok"] and "tip" in rep and len(rep["timings"]) == 6
    assert client.get(P).json()["lines"][0]["status"] == "taken"
    assert client.post(f"{P}/lines/2/approve").json()["lines"][0]["status"] == "approved"
    assert client.get(f"{P}/lines/2/take").status_code == 200
    # the story's words change after the take: it no longer counts
    (client.part_dir / "script-for-tts.txt").write_text("The emperor marched to the see.\n\nAnd the ocean did not notice.\n", encoding="utf-8")
    assert client.get(P).json()["lines"][0]["status"] == "changed"
    assert client.post(f"{P}/lines/2/approve").status_code == 409
    assert client.post(f"{P}/lines/2/reject").json()["lines"][0]["status"] == "none"
    assert client.get(f"{P}/lines/2/take").status_code == 404


def test_refusals(client, tmp_path):
    assert client.put(f"{P}/lines/3/take", content=wav(tmp_path)).status_code == 404  # a directive line
    assert client.put(f"{P}/lines/2/take", content=b"not audio at all").status_code == 415
    assert client.put(f"{P}/lines/2/take", content=b"").status_code == 422
    assert client.post(f"{P}/lines/4/approve").status_code == 404  # no take yet
    f = client.part_dir / "part.json"
    p = load_part(f)
    p.voice_source = "tts"
    save_part(f, p)
    assert client.get(P).status_code == 409


def test_start_over_keeps_the_voice(client, tmp_path):
    (client.part_dir / "voice.mp3").write_bytes(b"ID3x")
    client.put(f"{P}/lines/2/take", content=wav(tmp_path))
    assert client.put(f"{P}/settings", json={"steady": "strong"}).json()["steady"] == "strong"
    assert client.delete(P).json()["lines"][0]["status"] == "none"
    assert (client.part_dir / "voice.mp3").read_bytes() == b"ID3x" and not rec.folder(client.part_dir).exists()
