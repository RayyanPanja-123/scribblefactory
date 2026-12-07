"""MCP server (stdio, stdlib only) for the running scribblefactory API, so Claude can look at the library, stories and jobs
without hand-writing curl. Two tools: list_endpoints (the live OpenAPI) and call_api (one request to /api/...).
Reads are always allowed. Anything that changes data (POST/PUT/PATCH/DELETE) is refused unless SCRIBBLE_MCP_WRITE=1,
so a stray call can never delete library data. SCRIBBLE_API sets the server (default http://127.0.0.1:8765)."""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("SCRIBBLE_API", "http://127.0.0.1:8765").rstrip("/")
WRITE = os.environ.get("SCRIBBLE_MCP_WRITE") == "1"
LIMIT = 20000  # characters returned per call; ask with a narrower path or query for more

TOOLS = [
    {"name": "list_endpoints", "description": "List the API's endpoints (METHOD path: summary) from the live OpenAPI. Optional filter: text the path must contain.",
     "inputSchema": {"type": "object", "properties": {"filter": {"type": "string"}}}},
    {"name": "call_api", "description": "One request to the scribblefactory API. path starts with /api/. GET is always allowed; other methods only when the server was started with SCRIBBLE_MCP_WRITE=1.",
     "inputSchema": {"type": "object", "required": ["path"], "properties": {
         "method": {"type": "string", "enum": ["GET", "POST", "PUT", "PATCH", "DELETE"]},
         "path": {"type": "string", "description": "e.g. /api/series or /api/jobs"},
         "query": {"type": "object", "description": "query string parameters"},
         "body": {"description": "JSON body for POST / PUT / PATCH"}}}},
]


def request(method, path, query=None, body=None):
    url = BASE + path + ("?" + urllib.parse.urlencode(query) if query else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def call(name, a):
    if name == "list_endpoints":
        spec = json.loads(request("GET", "/openapi.json")[1])
        f = a.get("filter", "")
        return "\n".join(f"{m.upper()} {p}: {op.get('summary', '')}" for p, v in sorted(spec["paths"].items()) if f in p for m, op in v.items())
    method, path = a.get("method", "GET").upper(), a["path"]
    if not path.startswith("/api/"):
        raise ValueError("path must start with /api/")
    if method != "GET" and not WRITE:
        raise ValueError(f"{method} refused: restart the server with SCRIBBLE_MCP_WRITE=1 to allow changes")
    status, text = request(method, path, a.get("query"), a.get("body"))
    return f"HTTP {status}\n" + (text if len(text) <= LIMIT else text[:LIMIT] + f"\n... cut at {LIMIT} of {len(text)} characters")


def handle(msg):
    method, id_ = msg.get("method"), msg.get("id")
    if id_ is None:
        return None  # a notification (initialized, cancelled): no reply
    if method == "initialize":
        result = {"protocolVersion": msg["params"].get("protocolVersion", "2024-11-05"), "capabilities": {"tools": {}},
                  "serverInfo": {"name": "scribble-api", "version": "1.0.0"}}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        try:
            result = {"content": [{"type": "text", "text": call(msg["params"]["name"], msg["params"].get("arguments") or {})}]}
        except Exception as e:  # a tool failure is a result the model reads, not a protocol error
            result = {"content": [{"type": "text", "text": f"error: {e}"}], "isError": True}
    elif method == "ping":
        result = {}
    else:
        return {"jsonrpc": "2.0", "id": id_, "error": {"code": -32601, "message": f"unknown method {method}"}}
    return {"jsonrpc": "2.0", "id": id_, "result": result}


if __name__ == "__main__":
    for line in sys.stdin:
        if line.strip() and (reply := handle(json.loads(line))):
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()
