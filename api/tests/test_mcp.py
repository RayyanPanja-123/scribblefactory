import pytest
from fastapi.testclient import TestClient

import api.main as m
from pipeline.scribble.cli import main as cli

P = "/api/series/demo/parts/part-01"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("SCRIBBLE_LIBRARY", str(tmp_path))
    assert cli(["new-series", "demo", "--title", "Demo"]) == 0
    assert cli(["cast-add", "demo", "bob", "--name", "Bob", "--color", "#ff0000"]) == 0
    assert cli(["new-part", "demo", "--title", "Pilot"]) == 0
    return TestClient(m.app)


def rpc(client, method, params=None):
    return client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})


def call(client, name, **args):
    r = rpc(client, "tools/call", {"name": name, "arguments": args}).json()["result"]
    return r["content"][0]["text"], r.get("isError", False)


def test_handshake_and_tools(client):
    assert rpc(client, "initialize").json()["result"]["serverInfo"]["name"] == "scribblefactory"
    names = {t["name"] for t in rpc(client, "tools/list").json()["result"]["tools"]}
    assert names == {"get_story_guide", "get_library_list", "list_series", "get_series", "get_part", "check_part", "submit_part_draft", "list_endpoints", "call_api"}
    assert client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}).status_code == 202
    assert "error" in rpc(client, "nope").json()
    assert "Stage part part-01" in rpc(client, "prompts/get", {"name": "stage_part", "arguments": {"slug": "demo", "part": "part-01"}}).text


def test_reads(client):
    assert not call(client, "get_story_guide", topic="stage")[1]
    assert call(client, "get_story_guide", topic="package")[1]  # the retired paste flow is not offered
    lib_text, _ = call(client, "get_library_list")
    assert "# LIBRARY INVENTORY" in lib_text and "`bob` (Bob)" in lib_text and "office" in lib_text
    assert "demo: Demo" in call(client, "list_series")[0]
    assert "`bob` Bob" in call(client, "get_series", slug="demo")[0]
    assert "# Pilot" in call(client, "get_part", slug="demo", part="part-01")[0]


def test_draft_waits_for_the_writer(client, tmp_path):
    before = client.get(P).json()
    assert before["ai_draft"] is None
    text, err = call(client, "submit_part_draft", slug="demo", part="part-01", text="# Pilot\n\n@set office\nHello there.\n")
    assert not err and "nothing is saved" in text
    after = client.get(P).json()
    assert after["ai_draft"].startswith("# Pilot") and after["story_md"] == before["story_md"]  # story.md untouched
    assert call(client, "submit_part_draft", slug="demo", part="part-09", text="x")[1]  # unknown part
    assert call(client, "submit_part_draft", slug="demo", part="part-01", text="  ")[1]  # empty
    assert client.delete(f"{P}/ai-draft").json()["ai_draft"] is None


def test_write_tools_need_the_flag(client, monkeypatch):
    assert call(client, "create_part", slug="demo", title="X")[1]  # off: refused
    monkeypatch.setenv("SCRIBBLE_MCP_WRITE", "1")
    names = {t["name"] for t in rpc(client, "tools/list").json()["result"]["tools"]}
    assert {"create_part", "add_cast", "add_library_items", "save_part_story"} <= names
    assert "created part-02" in call(client, "create_part", slug="demo", title="Second")[0]
    assert not call(client, "add_cast", slug="demo", cast=[{"id": "amy", "name": "Amy", "color": "#00ff00"}])[1]
    assert call(client, "add_cast", slug="demo", cast=[{"id": "amy", "name": "Amy", "color": "#00ff00"}])[1]  # no replace
    prop = {"id": "test-box", "name": "Box", "use_for": "a box", "shapes": [{"shape": "rect", "pts": [[-10, -10], [10, 10]], "fill": "#aa8844", "width": 4}]}
    assert "added 1 props" in call(client, "add_library_items", kind="props", items=[prop])[0]
    assert call(client, "add_library_items", kind="props", items=[prop])[1]  # id taken: refused, nothing overwritten
    assert call(client, "add_library_items", kind="props", items=[{"id": "bad"}])[1]
    assert "test-box" in call(client, "get_library_list")[0]
    assert not call(client, "save_part_story", slug="demo", part="part-02", text="# Second\n\n@set room\nHello.\n")[1]


def test_call_api_covers_the_web_app_and_writes_need_the_flag(client, monkeypatch):
    monkeypatch.delenv("SCRIBBLE_MCP_WRITE", raising=False)
    text, err = call(client, "list_endpoints", filter="/api/series")
    assert not err and "POST /api/series:" in text and "DELETE /api/series/{slug}:" in text
    for method in ("POST", "DELETE"):
        text, err = call(client, "call_api", method=method, path="/api/series/demo")
        assert err and "SCRIBBLE_MCP_WRITE=1" in text
    assert call(client, "call_api", path="/etc/passwd")[1] and call(client, "call_api", path="/api/events")[1]
