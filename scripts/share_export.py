"""Serve the Export folder on the LAN as a page: each video with Download and Copy-caption buttons.
Captions come from the part's upload.md, matched by the path the Export button writes (api/part_routes.export_final).
Run: npm run share:export"""
import json
import re
import sys
import urllib.parse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api.core import lib, safe_folder_name  # noqa: E402
from pipeline.scribble import settings  # noqa: E402
from pipeline.scribble.io import load_part, load_series, part_folders_of, series_dirs  # noqa: E402

PORT = 8000


def sections(md: str, mark: str) -> dict:
    out, key = {}, None
    for line in md.splitlines():
        m = re.match(rf"{mark} (.*)$", line)
        if m:
            key = m[1].strip().lower()
            out[key] = []
        elif key is not None:
            out[key].append(line)
    return {k: "\n".join(v).strip() for k, v in out.items()}


def parse_upload(md: str) -> dict:  # same shapes as web/src/lib/captionPrompt.ts parseUpload
    top = sections(md, "##")
    yt = top.get("youtube", "")
    if re.search(r"^### ", yt, re.M):
        s = sections(yt, "###")
        return {"title": s.get("title", ""), "description": s.get("description", ""), "pinned": s.get("pinned comment", ""), "instagram": top.get("instagram", "")}
    t = re.search(r"^Title:\s*(.*)$", yt, re.M)
    return {"title": t[1].strip() if t else "", "description": re.sub(r"^Title:.*$", "", yt, flags=re.M).strip(), "pinned": "", "instagram": top.get("instagram", "")}


def captions_by_file(root: Path) -> dict:
    found = {}
    for d in series_dirs(lib()):
        series = load_series(d / "series.json")
        for pid, folder in part_folders_of(d).items():
            part = load_part(d / folder / "part.json")
            dest = root / safe_folder_name(series.title, d.name) / f"Part {part.number:02d} - {safe_folder_name(part.title, pid)}.mp4"
            up = d / folder / "upload.md"
            if up.is_file():
                found[dest] = parse_upload(up.read_text(encoding="utf-8"))
    return found


def videos(root: Path) -> list:
    caps = captions_by_file(root)
    rows = []
    for f in sorted(root.rglob("*.mp4"), key=lambda p: p.stat().st_mtime, reverse=True):
        c = caps.get(f, {})
        yt = "\n\n".join(x for x in (c.get("title"), c.get("description")) if x)
        rel = f.relative_to(root)
        rows.append({"series": rel.parent.name, "name": f.stem, "url": urllib.parse.quote(rel.as_posix()), "mb": round(f.stat().st_size / 1e6, 1),
                     "instagram": c.get("instagram", ""), "youtube": yt})
    return rows


PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scribble Factory: Export</title><style>
:root{--paper:#f6f1e7;--ink:#1d1b17;--muted:#7a7467;--card:#fffdf8;--line:#e2dac8;--accent:#e8552d}
@media(prefers-color-scheme:dark){:root{--paper:#171613;--ink:#f0ebe0;--muted:#9a9384;--card:#1f1e1a;--line:#33312b}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:28px 16px 64px}
h1{font:800 28px/1.1 Georgia,serif;margin:0 0 4px}h1 b{color:var(--accent)}
.sub{color:var(--muted);margin:0 0 24px}
.series{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:28px 0 8px}
.card{background:var(--card);border:1.5px solid var(--ink);border-radius:14px;padding:14px 16px;margin-bottom:12px;box-shadow:3px 3px 0 var(--ink)}
.card h2{font-size:17px;margin:0 0 2px}.meta{color:var(--muted);font-size:13px;margin-bottom:12px}
.row{display:flex;flex-wrap:wrap;gap:8px}
.btn{font:600 14px system-ui;border:1.5px solid var(--ink);border-radius:999px;padding:8px 14px;background:transparent;color:var(--ink);cursor:pointer;text-decoration:none}
.btn.main{background:var(--accent);color:#fff;border-color:var(--ink)}
.btn:hover:not(:disabled){transform:translateY(-1px)}.btn:disabled{opacity:.4;cursor:not-allowed}.btn.ok{background:#2f9e5b;color:#fff}
.empty{color:var(--muted);text-align:center;padding:48px 0}
</style></head><body><main>
<h1>Scribble <b>Factory</b></h1><p class="sub" id="sub"></p><div id="list"></div></main>
<script type="application/json" id="data">__DATA__</script>
<script>
const rows=JSON.parse(document.getElementById('data').textContent),list=document.getElementById('list');
document.getElementById('sub').textContent=rows.length+' exported video'+(rows.length==1?'':'s');
if(!rows.length)list.innerHTML='<p class="empty">Nothing exported yet.</p>';
function copy(text){ // plain http on the LAN has no navigator.clipboard
  if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(text);
  const t=Object.assign(document.createElement('textarea'),{value:text});document.body.append(t);t.select();
  const ok=document.execCommand('copy');t.remove();return ok?Promise.resolve():Promise.reject()}
function el(tag,props,...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e}
function copyBtn(label,text){
  const b=el('button',{className:'btn',textContent:label,disabled:!text,title:text?'':'No caption saved for this part'});
  b.onclick=()=>copy(text).then(()=>{b.textContent='Copied';b.classList.add('ok');setTimeout(()=>{b.textContent=label;b.classList.remove('ok')},1500)},()=>alert('Copy failed'));
  return b}
let last=null;
for(const r of rows){
  if(r.series!==last){list.append(el('div',{className:'series',textContent:r.series}));last=r.series}
  list.append(el('div',{className:'card'},el('h2',{textContent:r.name}),el('div',{className:'meta',textContent:r.mb+' MB'}),
    el('div',{className:'row'},el('a',{className:'btn main',href:r.url,download:r.name+'.mp4',textContent:'Download'}),
      copyBtn('Copy Instagram caption',r.instagram),copyBtn('Copy YouTube title + description',r.youtube))))}
</script></body></html>"""


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if urllib.parse.urlparse(self.path).path not in ("/", "/index.html"):
            return super().do_GET()
        data = json.dumps(videos(Path(self.directory))).replace("</", "<\\/")
        body = PAGE.replace("__DATA__", data).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    root = Path(settings.load(lib())["export_directory"])
    print(f"Serving {root} on http://0.0.0.0:{PORT}/")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), partial(Handler, directory=str(root)))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()
