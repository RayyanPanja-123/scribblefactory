"""MCP server for story-writing AIs: POST /mcp, stateless JSON-RPC (MCP streamable HTTP, plain JSON replies).
Tools read the guide, library and a part, and hand a script to the user as a draft on the part page. Nothing here saves,
imports, deletes or renders: the user approves in the dashboard. Only with SCRIBBLE_MCP_WRITE=1 (set on the API process) do
the WRITE_TOOLS exist: create a part, add cast, add library items, save a story. Never delete, overwrite or render. tools/mcp/scribble_story.py bridges stdio clients to this route."""

import json
import os
import urllib.error
import urllib.parse
import urllib.request

from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool
from pydantic import ValidationError

from api import ai_routes
from api.cast_routes import NewCast, add_cast
from api.core import lib
from api.events import publish
from api.jobs import check_no_jobs
from api.overview_routes import series_list
from api.part_routes import NewPart, check_story, create_part, part_detail, put_ai_draft, put_story_md, UploadText
from api.series_routes import series_detail
from pipeline.scribble import db, package

router = APIRouter()

RO = {"readOnlyHint": True}
S = {"type": "string"}
TOPICS = ["stage", "tts", "script", "cast", "library", "film", "film-shots", "film-kits", "film-sound", "film-review", "film-kit-dev"]  # the per-part guides; "full" and "package" describe the retired Story Writer paste


def tool(name, description, props=None, required=(), annotations=RO):
    return {"name": name, "description": description, "annotations": annotations,
            "inputSchema": {"type": "object", "properties": props or {}, "required": list(required)}}


TOOLS = [
    tool("get_story_guide", "scribblefactory's rules for one step: 'stage' (narration -> staged story.md with directives), 'tts' (writing the narration), "
         "'script' (the full directive reference), 'cast', 'library'; for bespoke films: 'film' (start here), 'film-shots' (the shots.json format), 'film-kits' (kit catalog), 'film-sound', 'film-review', 'film-kit-dev'. Read the topic before writing.", {"topic": {"type": "string", "enum": TOPICS}}),
    tool("get_library_list", "The live library inventory: every set, prop, creature, action, wardrobe item, sound, world item, cast member and TTS "
         "voice by id. Read it before staging; never use an id that is not listed."),
    tool("list_series", "Existing series (slug, title, status, part count)."),
    tool("get_series", "One series: its cast (with looks) and parts.", {"slug": S}, ["slug"]),
    tool("get_part", "One part: its narration (what the voice reads) and its saved story.md, if any.", {"slug": S, "part": S}, ["slug", "part"]),
    tool("check_part", "The Story Validator on the part's SAVED story.md (not on a draft).", {"slug": S, "part": S}, ["slug", "part"]),
    tool("submit_part_draft", "Hand the user a script for a part (the whole story.md, or narration). It waits on the part page as 'From AI'; "
         "the user puts it in the story box, runs the Story Validator and saves. Nothing is saved or changed. The series and part must already exist: "
         "ask the user to create them in the dashboard first.", {"slug": S, "part": S, "text": S}, ["slug", "part", "text"],
         {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True}),
]

API = {"base": "http://127.0.0.1:8765"}  # set from the incoming request, so call_api reaches this same server
LIMIT = 20000  # characters returned per call_api


def api_request(method: str, path: str, query=None, body=None) -> str:
    """one request to this server's own /api (what the web app calls); runs in a worker thread, never on the event loop"""
    if not path.startswith("/api/") or ".." in path:
        raise ValueError("path must start with /api/")
    if path.startswith("/api/events"):
        raise ValueError("/api/events is a live stream; poll /api/jobs instead")
    if method != "GET":
        if not write_on():
            raise ValueError(f"{method} refused: write tools are off, start the API with SCRIBBLE_MCP_WRITE=1")
    url = API["base"] + path + ("?" + urllib.parse.urlencode(query) if query else "")
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            status, text = r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        status, text = e.code, e.read().decode("utf-8", "replace")
    return f"HTTP {status}\n" + (text if len(text) <= LIMIT else text[:LIMIT] + f"\n... cut at {LIMIT} of {len(text)} characters")


def endpoints(f: str = "") -> str:
    spec = API["app"].openapi()
    return "\n".join(f"{m.upper()} {p}: {op.get('summary', '')}" for p, v in sorted(spec["paths"].items()) if f in p for m, op in v.items() if m != "parameters")


API_TOOLS = [
    tool("list_endpoints", "Every endpoint of the web app's API (METHOD path: summary), optionally filtered by text in the path. The web app can do "
         "nothing that these cannot: series, parts, cast, library items, sounds, voices, jobs (render), settings.", {"filter": S}),
    tool("call_api", "One request to the web app's API (path starts with /api/; JSON body). GET always works. POST/PUT/DELETE (create, edit, delete, "
         "render jobs, approve, export) only when the API runs with SCRIBBLE_MCP_WRITE=1. Binary uploads (audio, images) are not supported here.",
         {"method": {"type": "string", "enum": ["GET", "POST", "PUT", "DELETE"]}, "path": S, "query": {"type": "object"}, "body": {}}, ["path"],
         {"readOnlyHint": False, "destructiveHint": True, "idempotentHint": False}),
]

WRITE = {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False}
KINDS = ["props", "sets", "creatures", "actions", "wardrobe", "objects"]
WRITE_TOOLS = [
    tool("create_part", "Add a new, empty part to an existing series (never touches existing parts).", {"slug": S, "title": S}, ["slug"], WRITE),
    tool("add_cast", "Append new cast members to a series (same entries as the cast JSON in the cast guide). An id already in the series is refused; "
         "nothing is replaced. They still need their sheet rendered and approved in the dashboard.",
         {"slug": S, "cast": {"type": "array", "items": {"type": "object"}}}, ["slug", "cast"], WRITE),
    tool("add_library_items", "Add NEW library items of one kind (props, sets, creatures, actions, wardrobe or objects) in the shapes of the library guide. "
         "An id already in the library is refused; nothing is overwritten. Refused while a render job runs.",
         {"kind": {"type": "string", "enum": KINDS}, "items": {"type": "array", "items": {"type": "object"}}}, ["kind", "items"], WRITE),
    tool("save_part_story", "Save the part's story.md (replaces the current one and resets the steps after it). Run check_part afterwards.",
         {"slug": S, "part": S, "text": S}, ["slug", "part", "text"], {**WRITE, "idempotentHint": True}),
]


def write_on() -> bool:
    return os.environ.get("SCRIBBLE_MCP_WRITE") == "1"


def add_items(kind: str, items: list) -> str:
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {', '.join(KINDS)}")
    check_no_jobs()
    sec = kind.upper()
    model, load, field, _lib_model = package.ASSETS[sec]
    taken, new, seen = package.taken_ids(lib())[sec], [], set()
    for i, x in enumerate(items, 1):
        if not isinstance(x, dict) or not isinstance(x.get("id"), str):
            raise ValueError(f"#{i}: expected an object with an id")
        if x["id"] in taken or x["id"] in seen:
            raise ValueError(f"#{i}: id {x['id']!r} is already in the library (or listed twice); nothing was added")
        seen.add(x["id"])
        try:
            new.append(model.model_validate(x))
        except ValidationError as e:
            raise ValueError(f"#{i} ({x['id']}): {package._first_error(e)}; nothing was added")
    # ponytail: only the item's own shape is checked (not that a set's objects or an item's prop exist); the Story Validator catches misuse
    db.put_catalogs(lib(), {field: [*db.get_catalog(lib(), field), *(m.model_dump(mode="json") for m in new)]})
    publish(f"{field}-changed", {"id": None})
    return f"added {len(new)} {kind}: {', '.join(m.id for m in new)}"


def run_write(name: str, a: dict) -> str:
    try:
        if name == "create_part":
            d = create_part(a["slug"], NewPart(title=a.get("title")))
            return f"created {d['part']['id']}: {d['part']['title'] or ''}"
        if name == "add_cast":
            add_cast(a["slug"], NewCast(cast=a["cast"]))
            return f"added cast: {', '.join(c.get('id', '?') for c in a['cast'])}. Render and approve their sheets in the dashboard."
        if name == "add_library_items":
            return add_items(a["kind"], a["items"])
        if name == "save_part_story":
            put_story_md(a["slug"], a["part"], UploadText(text=a["text"]))
            return "saved story.md. Run check_part."
    except HTTPException as e:
        raise ValueError(e.detail)
    raise ValueError(f"unknown tool {name}")


PROMPTS = [{"name": "stage_part", "description": "Stage one part's narration into a story.md with directives.",
            "arguments": [{"name": "slug", "required": True}, {"name": "part", "required": True}]}]


def cast_line(c: dict) -> str:
    looks = ["default", *(f"{k} (holds {', '.join(p['kind'] for p in l['props'])})" if l.get("props") else k for k, l in (c.get("looks") or {}).items())]
    body = f" (body {c['body']}: no wardrobe, rideable with @ride)" if c.get("body") not in (None, "human") else ""
    return f"- `{c['id']}` {c['name']}{body}; looks: {', '.join(looks)}"


def run_tool(name: str, a: dict) -> str:
    if name == "get_story_guide":
        if (t := a.get("topic") or "stage") not in TOPICS:
            raise ValueError(f"topic must be one of {', '.join(TOPICS)}")
        return ai_routes.guide_text(t)
    if name == "get_library_list":
        return ai_routes.library_list()
    if name == "list_series":
        return "\n".join(f"{s['slug']}: {s['title']} ({s['status']}, {s['part_count']} parts)" for s in series_list()) or "no series yet"
    if name == "get_series":
        d = series_detail(a["slug"])
        s = d["series"]
        return "\n".join([f"{s['title']} ({s['slug']})", "cast:", *([cast_line(c) for c in s["cast"]] or ["none yet"]),
                          "parts:", *[f"- {p['id']}: {p.get('title') or ''}" for p in d["parts"]]])
    if name == "get_part":
        d = part_detail(a["slug"], a["part"])
        return f"# {d['part']['title'] or a['part']}\n\n## narration\n{d['tts_script'] or '(none yet)'}\n\n## story.md\n{d['story_md'] or '(none yet)'}"
    if name == "check_part":
        return json.dumps(check_story(a["slug"], a["part"]), indent=1)
    if name == "submit_part_draft":
        put_ai_draft(a["slug"], a["part"], UploadText(text=a["text"]))
        return "Handed over. The user finds it on the part page as 'From AI'; nothing is saved until they check and save it."
    if name == "list_endpoints":
        return endpoints(a.get("filter", ""))
    if name == "call_api":
        return api_request(a.get("method", "GET").upper(), a["path"], a.get("query"), a.get("body"))
    if name in {w["name"] for w in WRITE_TOOLS}:
        if not write_on():
            raise ValueError("write tools are off: start the API with SCRIBBLE_MCP_WRITE=1")
        return run_write(name, a)
    raise ValueError(f"unknown tool {name}")


def prompt_text(slug: str, part: str) -> str:
    return (f"Stage part {part} of the scribblefactory series {slug}: turn its narration into a story.md with directives. Call get_series and get_part "
            "for the cast and narration, get_story_guide (topic 'stage') for the rules and get_library_list for the ids. Keep every narration line word "
            "for word and in order; only add @ lines. Use only listed ids. When done, call submit_part_draft with the whole story.md, then tell me it is waiting on the part page.")


def handle(msg: dict):
    method, id_, p = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if id_ is None:
        return None  # a notification: no reply
    if method == "initialize":
        result = {"protocolVersion": p.get("protocolVersion", "2025-03-26"), "capabilities": {"tools": {}, "prompts": {}},
                  "serverInfo": {"name": "scribblefactory", "version": "1.0.0"},
                  "instructions": "Stage scribblefactory parts. Read get_story_guide (topic 'stage'), get_library_list, get_series and get_part, then submit_part_draft. The user reviews every draft."}
    elif method == "tools/list":
        result = {"tools": TOOLS + API_TOOLS + (WRITE_TOOLS if write_on() else [])}
    elif method == "tools/call":
        try:
            result = {"content": [{"type": "text", "text": run_tool(p.get("name"), p.get("arguments") or {})}]}
        except Exception as e:  # a tool failure is a result the model reads, not a protocol error
            result = {"content": [{"type": "text", "text": f"error: {e}"}], "isError": True}
    elif method == "prompts/list":
        result = {"prompts": PROMPTS}
    elif method == "prompts/get" and p.get("name") == "stage_part":
        a = p.get("arguments") or {}
        result = {"messages": [{"role": "user", "content": {"type": "text", "text": prompt_text(a.get("slug", ""), a.get("part", ""))}}]}
    elif method == "ping":
        result = {}
    else:
        return {"jsonrpc": "2.0", "id": id_, "error": {"code": -32601, "message": f"unknown method {method}"}}
    return {"jsonrpc": "2.0", "id": id_, "result": result}


@router.post("/mcp", include_in_schema=False)
async def mcp(request: Request):
    # ponytail: no auth, localhost only (the API's rule). Remote needs a bearer token + Origin check first (plan phase 2).
    try:
        msg = await request.json()
    except ValueError:
        return Response(status_code=400)
    API["base"], API["app"] = str(request.base_url).rstrip("/"), request.app
    reply = await run_in_threadpool(handle, msg) if isinstance(msg, dict) else None
    return Response(status_code=202) if reply is None else reply
