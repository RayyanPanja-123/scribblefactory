"""Machine-level options, the setting table of library/database/scribble.db (db.py; was library/settings.json). A missing file or key means its default; unknown keys are ignored.

render_workers: "auto" (recommended for this PC) or 1..MAX_WORKERS parallel Chromium processes per render.
force_software_gl: render with SwiftShader (software WebGL) instead of the GPU, for debugging.
socials: {youtube, instagram, facebook} handles shown on every part's closing "Follow for more" screen (finish);
  an empty one is left off the screen.
caption_model: the free Gemini model captions try first (FREE_GEMINI).
export_directory: folder where approved final videos are copied by the Export button.
audio_directory: root folder where a folder is created for each new series' audio files.
post_times: {sun..sat: "HH:MM"} recommended upload time per weekday, shown on the Overview; "" leaves a day without one.
gemini_key: the Gemini API key for captions; read only by gemini_key(), never by load(), so it never reaches the browser.
tts_url: the Kokoro TTS server (e.g. http://192.168.1.6:8765); empty: TTS off.
tts_voice: the default narrator voice (a series' voice.tts overrides it).
tts_voices: the server's voice ids (GET /v1/voices), refreshed whenever the tts stage or `tts-voices` reaches it.
tts_line_gap: seconds of silence between two script lines in a TTS voice.
tts_server_fp: the server's model and voices hashes (/health) last seen: part of every cached clip's key, so a new
  model makes new clips by itself, and kept so a fully cached script needs no server.
tts_model_tag: also part of every clip's key: change it to make every clip again by hand.
"""
import ctypes
import json
import os
import sys
from pathlib import Path

from . import db

SOCIALS = ("youtube", "instagram", "facebook")
# free-tier Gemini text models (Pro has no free quota), probed 2026-11-19. The chosen one goes first; when it is busy
# (503), out of quota (429) or gone (404) the captions fall through the rest in this order.
FREE_GEMINI = ("gemini-flash-latest", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash",
               "gemini-3-flash-preview", "gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
DAYS = ("sun", "mon", "tue", "wed", "thu", "fri", "sat")  # Date.getDay() order
# best upload time per weekday (24h "HH:MM", the creator's clock; "" = no recommendation), from the channel's YouTube analytics
POST_TIMES = {"sun": "18:00", "mon": "12:00", "tue": "12:00", "wed": "18:00", "thu": "12:00", "fri": "18:00", "sat": "18:00"}
DEFAULTS = {"render_workers": "auto", "force_software_gl": False, "socials": dict.fromkeys(SOCIALS, ""),
            "caption_model": FREE_GEMINI[0], "export_directory": r"D:\personal\short-animations\reels",
            "audio_directory": r"D:\personal\short-animations\audios", "post_times": POST_TIMES,
            # until the server is first reached: its 4 voices of 2026-11-24 (it lists 50 now, GET /v1/voices)
            "tts_url": "", "tts_voice": "am_michael", "tts_voices": ["am_adam", "am_fenrir", "am_michael", "am_puck"],
            "tts_line_gap": 0.3, "tts_model_tag": "kokoro-onnx", "tts_server_fp": ""}
MAX_WORKERS = 16
MAX_AUTO = 8
GB_PER_WORKER = 1.5  # one Chromium with its page and frames in flight, plus headroom
WEAK_GPU = ("intel(r) uhd", "intel(r) hd", "intel(r) iris", "swiftshader", "llvmpipe", "microsoft basic")
WEAK_GPU_WORKERS = 2  # an integrated or software GPU is the bottleneck: more browsers only queue on it


def load(library: Path) -> dict:
    s = db.get_settings(library)
    out = {k: s.get(k, v) for k, v in DEFAULTS.items()}
    so = out["socials"] if isinstance(out["socials"], dict) else {}
    out["socials"] = {k: str(so.get(k) or "").strip() for k in SOCIALS}
    pt = out["post_times"] if isinstance(out["post_times"], dict) else {}
    out["post_times"] = {d: str(pt.get(d, POST_TIMES[d]) or "").strip() for d in DAYS}
    out["export_directory"] = str(out["export_directory"] or DEFAULTS["export_directory"]).strip()
    out["audio_directory"] = str(out["audio_directory"] or DEFAULTS["audio_directory"]).strip()
    if out["caption_model"] not in FREE_GEMINI:
        out["caption_model"] = FREE_GEMINI[0]
    return out


def ram_gb() -> float | None:
    try:
        if sys.platform == "win32":
            class Mem(ctypes.Structure):  # MEMORYSTATUSEX
                _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + \
                           [(n, ctypes.c_ulonglong) for n in ("total", "avail", "tpage", "apage", "tvirt", "avirt", "aext")]
            m = Mem(length=ctypes.sizeof(Mem))
            if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):
                return None
            return m.total / 2**30
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
    except (AttributeError, OSError, ValueError):
        return None


def last_gpu(library: Path) -> str | None:
    """the GPU the newest rendered chunk used (render info written per chunk), or None before any render"""
    chunks = (Path(library) / "database" / "storage").glob("*/*/frames/chunks/c???.json")  # not cNNN.info.json
    for f in sorted(chunks, key=lambda f: f.stat().st_mtime, reverse=True):
        try:
            r = json.loads(f.read_text(encoding="utf-8")).get("renderer")
        except (OSError, ValueError, AttributeError):
            continue
        if not isinstance(r, dict):
            continue
        return "SwiftShader (software)" if r.get("renderer") == "swiftshader" else r.get("gpu_name")
    return None


def recommend(threads: int, ram: float | None, gpu: str | None) -> int:
    """half the CPU threads (about one per core), capped by RAM, by MAX_AUTO, and to 2 on an integrated GPU or before
    any render has shown which GPU this PC has (the first render reports it; Auto then raises on a strong one)"""
    n = min(MAX_AUTO, threads // 2)
    if ram:
        n = min(n, int(ram / GB_PER_WORKER))
    if not gpu or any(w in gpu.lower() for w in WEAK_GPU):
        n = min(n, WEAK_GPU_WORKERS)
    return max(1, n)


def machine(library: Path) -> dict:
    threads, ram, gpu = os.cpu_count() or 2, ram_gb(), last_gpu(library)
    return {"cpu_threads": threads, "ram_gb": round(ram, 1) if ram else None, "gpu": gpu,
            "recommended_workers": recommend(threads, ram, gpu)}


def render_workers(library: Path) -> int:
    w = load(library)["render_workers"]
    if type(w) is int and 1 <= w <= MAX_WORKERS:
        return w
    return recommend(os.cpu_count() or 2, ram_gb(), last_gpu(library))


def gemini_key(library: Path) -> str:
    return str(db.get_settings(library).get("gemini_key") or "").strip()


def software_gl(library: Path) -> bool:
    return load(library)["force_software_gl"] is True
