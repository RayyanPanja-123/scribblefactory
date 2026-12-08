"""stdio bridge to the scribblefactory story MCP (POST $SCRIBBLE_API/mcp, default http://127.0.0.1:8765).
Claude Desktop, Claude Code, Cursor and other stdio clients launch this; the tools live in api/mcp_http.py. Stdlib only."""
import json
import os
import sys
import urllib.error
import urllib.request

URL = os.environ.get("SCRIBBLE_API", "http://127.0.0.1:8765").rstrip("/") + "/mcp"


def forward(line: str):
    msg = json.loads(line)
    req = urllib.request.Request(URL, data=line.encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read()) if r.status == 200 else None  # 202: a notification, no reply
    except (urllib.error.URLError, OSError) as e:
        if "id" not in msg:
            return None
        return {"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32000, "message": f"scribblefactory API not reachable at {URL}: {e}"}}


if __name__ == "__main__":
    for line in sys.stdin:
        if line.strip() and (reply := forward(line)):
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()
