"""The film guides (docs/film-writer): served by topic, with the live kit catalog and sound list; their kit names are real."""

import json
import re

from api.core import ROOT
from api.tests.test_api import client, lib  # noqa: F401 (fixtures)

FILM_TOPICS = ["film", "film-shots", "film-kits", "film-sound", "film-review", "film-kit-dev"]


def test_every_film_guide_is_served(client, lib):  # noqa: F811
    for t in FILM_TOPICS:
        r = client.get("/api/ai/guide", params={"topic": t})
        assert r.status_code == 200 and len(r.text) > 1500, t
    assert "- waveRings [prop]" in client.get("/api/ai/guide", params={"topic": "film-kits"}).text   # the live catalog
    assert "ONE JSON object" in client.get("/api/ai/guide", params={"topic": "film-shots"}).text    # the rules the Draft prompt shares
    assert client.get("/api/ai/guide", params={"topic": "film-nope"}).status_code == 404


def test_the_sound_guide_has_its_live_section(client, lib):  # noqa: F811
    t = client.get("/api/ai/guide", params={"topic": "film-sound"}).text
    assert "## The sounds (live" in t


def test_kits_named_in_the_guides_exist():
    kits = json.loads((ROOT / "film" / "catalog" / "kits.json").read_text(encoding="utf-8"))["kits"]
    known = set(kits) | {a["name"] for k in kits.values() for a in (k.get("drive") or {}).get("args", [])} \
        | {a["name"] for k in kits.values() for a in (k.get("ctor") or {}).get("positional", [])} \
        | {n for k in kits.values() for n in (k.get("ctor") or {}).get("options", {})} | {a for k in kits.values() for a in k.get("attach", [])} \
        | {h for k in kits.values() for h in (k.get("handles") or {})}
    rows = (ROOT / "docs" / "film-writer" / "kits.md").read_text(encoding="utf-8").split("## Which kit for which need")[1].split("## Choosing well")[0]
    named = {n for line in rows.splitlines() if line.startswith("| ") for n in re.findall(r"`([A-Za-z]\w*)`", line.split("|")[2])}
    assert named and named <= known | {"ref", "opacity"}  # opacity: the generic driver of glow, sorted(named - known)
