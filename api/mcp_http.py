"""MCP server for story-writing AIs: POST /mcp, stateless JSON-RPC (MCP streamable HTTP, plain JSON replies).
Tools read the guide, library and a part, and hand a script to the user as a draft on the part page. Nothing here saves,
imports, deletes or renders: the user approves in the dashboard. tools/mcp/scribble_story.py bridges stdio clients to this route."""

from fastapi import APIRouter, Request, Response

from api import ai_routes
from api.overview_routes import series_list
from api.part_routes import check_story, part_detail, put_ai_draft, UploadText
from api.series_routes import series_detail

router = APIRouter()

RO = {"readOnlyHint": True}
S = {"type": "string"}
TOPICS = ["stage", "tts", "script", "cast", "library"]  # the per-part guides; "full" and "package" describe the retired Story Writer paste


def tool(name, description, props=None, required=(), annotations=RO):
    return {"name": name, "description": description, "annotations": annotations,
            "inputSchema": {"type": "object", "properties": props or {}, "required": list(required)}}


TOOLS = [
    tool("get_story_guide", "scribblefactory's rules for one step: 'stage' (narration -> staged story.md with directives), 'tts' (writing the narration), "
         "'script' (the full directive reference), 'cast', 'library'. Read the topic before writing.", {"topic": {"type": "string", "enum": TOPICS}}),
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
        return check_story(a["slug"], a["part"]).model_dump_json(indent=1)
    if name == "submit_part_draft":
        put_ai_draft(a["slug"], a["part"], UploadText(text=a["text"]))
        return "Handed over. The user finds it on the part page as 'From AI'; nothing is saved until they check and save it."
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
        result = {"tools": TOOLS}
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
    reply = handle(msg) if isinstance(msg, dict) else None
    return Response(status_code=202) if reply is None else reply
