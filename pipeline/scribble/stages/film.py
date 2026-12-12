"""Stages of a part whose engine is "film": a bespoke Three.js film built by hand in film/<series>/<part>/ (docs/film-engine.md).

The film is code (shots.js + audio.py) or data (shots.json, docs/film-format.md: the stages write the shots.js stub, check the
file and mix its audio list), so nothing here plans it; the stages map onto the same names the stick engine
uses, so the CLI, the job steps and the Vue "Run next" chain stay the same:
  shots     retime the voice (slower, pauses), key the approved cast art, check shots.json; needs film/<series>/<part>/shots.js or shots.json
  validate  one smoke frame, no page errors
  render    frames at 1080x1920 (parallel node workers, resumable) -> film/<series>/<part>/_work/frames-1080
  audio     the part's audio.py (or the audio list of its shots.json) -> audio/mix.wav
  finish    captions + frames + mix -> final.mp4, qa.json
plus render-stills (a 1 fps contact sheet -> stills-sheet.png). The Python tools need numpy, scipy and Pillow: the
interpreter running this may not have them (the project venv has no scipy), so one that does is looked up (FILM_PYTHON
or python on PATH).
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

from .. import ff, settings
from ..io import library_of, load_part, load_series, part_id_of, replace_file, atomic_write_json
from . import finish, render
from .runner import StageError

REPO = Path(__file__).resolve().parents[3]
FILM = REPO / "film"
WIDTH, FPS = 1080, 30
TOOLS = ("film.mjs", "browser.mjs", "host.mjs", "keycast.py", "retime.py")
DEFAULT_RETIME = {"stretch": 1.18, "pause": 0.3}
STUB = ("// This film is data: see shots.json and docs/film-format.md. Written by the pipeline; nothing to edit here.\n"
        "import { loadFilm } from '/lib/compose.js';\nexport const { shots, DURATION, warp } = await loadFilm(import.meta.url);\n")
FONTS = "C:/Windows/Fonts"  # captions.py styles the film's captions in Arial Black


def film_id(pdir: Path) -> str:
    return f"{pdir.parent.name}/{part_id_of(pdir)}"


def film_dir(pdir: Path) -> Path:
    return FILM / film_id(pdir)


def work(pdir: Path) -> Path:
    return film_dir(pdir) / "_work"


def frames_dir(pdir: Path) -> Path:
    return work(pdir) / f"frames-{WIDTH}"


# ---------------- config and hashes ----------------

def _rel(p: Path) -> str:
    """repo-relative path as film.json wants it; absolute when the library is on another drive"""
    try:
        return Path(os.path.relpath(p.resolve(), REPO)).as_posix()
    except ValueError:
        return p.resolve().as_posix()


def sync_config(pdir: Path, require_film: bool = True) -> dict:
    """film.json: where this part's voice, words, cast frames and folder are (the film tools read them from there).
    Created when missing, rewritten only when a path changed. StageError when the film itself is not built yet
    (unless `require_film` is false: the Film tab checks a first draft before any shots.json exists)."""
    d = film_dir(pdir)
    if (d / "shots.json").is_file():   # a data film runs through the composer
        js = d / "shots.js"
        if js.is_file() and js.read_text(encoding="utf-8") != STUB:
            raise StageError(f"{_rel(d)} has both shots.json and a hand-written shots.js: keep one (delete shots.js to use the data film)")
        if not js.is_file():
            js.write_text(STUB, encoding="utf-8")
    if require_film and not (d / "shots.js").is_file():
        raise StageError(f"no film built for this part yet: write {_rel(d)}/shots.json (docs/film-format.md) or shots.js "
                         "(docs/film-engine.md), or switch the part back to the stick engine")
    d.mkdir(parents=True, exist_ok=True)
    f = d / "film.json"
    cfg = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    new = {**cfg, "series": pdir.parent.name, "part": part_id_of(pdir), "title": cfg.get("title") or load_part(pdir / "part.json").title,
           "voice": _rel(pdir / "voice-tight.wav"), "words": _rel(pdir / "phrases.json"), "part_dir": _rel(pdir),
           "cast_dir": _rel(pdir.parent / "cast-frames"), "retime": cfg.get("retime") or DEFAULT_RETIME}
    if new != cfg:
        f.write_text(json.dumps(new, indent=2) + "\n", encoding="utf-8")
    return new


def _hash(files) -> str:
    h = hashlib.sha256()
    for f in files:
        h.update(f.name.encode() + b"\0" + (f.read_bytes() if f.is_file() else b"<missing>") + b"\0")
    return h.hexdigest()


def render_hash(pdir: Path) -> str:
    """everything that changes a frame: the film, the shared film code, the voice it follows"""
    d = film_dir(pdir)
    return _hash([FILM / "stage.html", *sorted((FILM / "lib").glob("*.js")), *(FILM / "tools" / t for t in TOOLS),
                  FILM / "catalog" / "kits.json", d / "shots.js", d / "shots.json", d / "film.json", pdir / "voice-tight.wav", pdir / "phrases.json"])


def audio_hash(pdir: Path) -> str:
    d = film_dir(pdir)
    return _hash([FILM / "tools" / "audio_lib.py", FILM / "tools" / "audio_spec.py", FILM / "tools" / "retime.py", d / "audio.py", d / "shots.json", d / "film.json"])


def _plan_extra(pdir: Path) -> dict:
    if (film_dir(pdir) / "shots.js").is_file() or (film_dir(pdir) / "shots.json").is_file():
        sync_config(pdir)  # so the hash below is of the file the stages will see
    return {"film": render_hash(pdir)}


def _audio_extra(pdir: Path) -> dict:
    return {"film": audio_hash(pdir), "frames": render_hash(pdir)}


def _finish_extra(pdir: Path) -> dict:
    return {"captions": _hash([FILM / "tools" / "captions.py"]), "frames": render_hash(pdir)}


# ---------------- tools ----------------

_python: str | None = None


def python() -> str:
    """an interpreter with numpy, scipy and Pillow (the film's Python tools need them)"""
    global _python
    if _python is None:
        for c in [os.environ.get("FILM_PYTHON"), sys.executable, shutil.which("python")]:
            if c and subprocess.run([c, "-I", "-c", "import numpy, scipy, PIL"], capture_output=True).returncode == 0:
                _python = c
                break
        else:
            raise StageError("no Python with numpy, scipy and Pillow found for the film tools: install them, "
                             "or set FILM_PYTHON to an interpreter that has them")
    return _python


def node() -> str:
    if not (n := shutil.which("node")):
        raise StageError("node not found on PATH")
    return n


def step(name: str, cmd: list, tail: int = 400) -> str:
    """run a film tool (killed with its children if we are interrupted); its output is printed, StageError when it fails"""
    r = render.run_tree([str(c) for c in cmd])
    out = (r.stdout or "").strip()
    if out:
        print(out)
    if r.returncode != 0 or "PAGEERR" in out:
        raise StageError(f"{name} failed: {(r.stderr or out).strip()[-tail:]}")
    return out


def frame_count(pdir: Path) -> int:
    tm = work(pdir) / "timemap.json"
    if not tm.is_file():
        raise StageError("film plan not done: run --stage shots first (it retimes the voice)")
    return round(json.loads(tm.read_text(encoding="utf-8"))["duration"] * FPS)


# ---------------- gates ----------------

def check_cast(pdir: Path) -> None:
    """every cast member the film draws (the ones with frames in cast-frames/) is approved"""
    series = load_series(pdir.parent / "series.json")
    frames = pdir.parent / "cast-frames"
    used = {d.name for d in frames.iterdir() if d.is_dir()} if frames.is_dir() else set()
    waiting = [c.id for c in series.cast if c.id in used and not c.approved_at]
    if waiting:
        raise StageError(f"cast not approved: {', '.join(waiting)} (cast-sheet {pdir.parent.name}, then approve-cast)")
    if not used:
        raise StageError(f"no cast frames at {_rel(frames)}: render the cast sheet first (cast-sheet {pdir.parent.name})")


def check_gate(pdir: Path, needs: tuple[str, ...]) -> None:
    approvals = load_part(pdir / "part.json").approvals
    if missing := [n for n in needs if not getattr(approvals, n).approved_at]:
        raise StageError(f"not approved yet: {', '.join(missing)} (approve {pdir.parent.name} {part_id_of(pdir)} {missing[0]})")
    check_cast(pdir)


# ---------------- stages ----------------

def run_shots(pdir: Path) -> None:
    sync_config(pdir)
    for name in ("retime", "keycast"):
        step(name, [python(), "-I", FILM / "tools" / f"{name}.py", film_id(pdir)])
    if (film_dir(pdir) / "shots.json").is_file():   # a data film: reject a bad file now, not after a render
        step("shots.json check", [node(), FILM / "tools" / "spec.mjs", "check", film_id(pdir)], tail=3000)
    print(f"film plan: voice retimed ({frame_count(pdir)} frames), cast art keyed")


def run_validate(pdir: Path) -> None:
    out = work(pdir) / "smoke"
    step("smoke frame", [node(), FILM / "tools" / "film.mjs", "shoot", film_id(pdir), 270, "0.5", out])
    if not any(out.glob("*.png")):
        raise StageError("smoke frame: the film drew nothing")
    print("film smoke frame ok")


def run_render(pdir: Path, workers: int | None = None, swiftshader: bool = False, force: bool = False) -> None:
    check_gate(pdir, ("stills",))
    sync_config(pdir)
    total, fr, stamp, digest = frame_count(pdir), frames_dir(pdir), Path(f"{frames_dir(pdir)}.hash"), render_hash(pdir)
    n = workers or settings.render_workers(library_of(pdir))
    env = {**os.environ, **({"FILM_SOFTWARE": "1"} if swiftshader or settings.software_gl(library_of(pdir)) else {})}
    with render.render_lock(pdir):
        fr.mkdir(parents=True, exist_ok=True)
        old = list(fr.glob("[0-9]*.png"))
        if old and (force or not stamp.is_file() or stamp.read_text() != digest):  # the film changed: frames from it are stale
            print(f"render: {len(old)} frames from an earlier version of the film deleted")
            for f in old:
                f.unlink()
        print(f"render: {n} worker{'s' * (n > 1)}, {total} frames at {WIDTH}x{WIDTH * 16 // 9}")
        procs = []
        try:
            for k in range(n):
                log = open(work(pdir) / f"render{k}.log", "w", encoding="utf-8")
                procs.append((subprocess.Popen([node(), str(FILM / "tools" / "film.mjs"), "render", film_id(pdir), str(WIDTH), str(k), str(n)],
                                               stdout=log, stderr=subprocess.STDOUT, env=env, **render.GROUP), log))
            render.lock_add_workers(pdir, [p.pid for p, _ in procs])
            t0, shown = time.monotonic(), -1
            while any(p.poll() is None for p, _ in procs):
                time.sleep(2)
                done = len(list(fr.glob("[0-9]*.png")))
                if int(time.monotonic() - t0) // 30 != shown:
                    shown = int(time.monotonic() - t0) // 30
                    print(f"render: {done}/{total} frames")
        except BaseException:
            for p, _ in procs:
                render.kill_tree(p)
            raise
        finally:
            for _, log in procs:
                log.close()
        for k, (p, _) in enumerate(procs):
            if p.returncode != 0:
                tail = (work(pdir) / f"render{k}.log").read_text(encoding="utf-8", errors="replace").strip()[-300:]
                raise StageError(f"render worker {k} failed (exit {p.returncode}); run again to resume: {tail}")
    have = len(list(fr.glob("[0-9]*.png")))
    if have < total:
        raise StageError(f"{total - have} of {total} frames missing; run render again to resume")
    stamp.write_text(digest)
    (pdir / "frames" / ".film-render").write_text(digest)  # the stage's output: the frames themselves live in film/<series>/<part>/_work
    print(f"frames: {have} rendered")


def run_audio(pdir: Path) -> None:
    sync_config(pdir)
    data = (film_dir(pdir) / "shots.json").is_file()
    script = FILM / "tools" / "audio_spec.py" if data else film_dir(pdir) / "audio.py"
    if not script.is_file():
        raise StageError(f"{_rel(script)} not found: the film's sound design is written there")
    frame_count(pdir)  # needs the retimed voice
    step("audio", [python(), "-I", script, *([film_id(pdir)] if data else [])])
    out = pdir / "audio"
    out.mkdir(exist_ok=True)
    shutil.copyfile(work(pdir) / "mix.wav", out / "mix.wav")
    print("audio: mix.wav (voice, library sfx, music; ducked, -14 LUFS)")


def run_finish(pdir: Path) -> None:
    total, fr, mix = frame_count(pdir), frames_dir(pdir), pdir / "audio" / "mix.wav"
    if have := total - len(list(fr.glob("[0-9]*.png"))):
        raise StageError(f"{have} of {total} frames missing: run render")
    if not mix.is_file():
        raise StageError("audio/mix.wav not found: run --stage audio")
    step("captions", [python(), "-I", FILM / "tools" / "captions.py", film_id(pdir)])
    captions, out, tmp = work(pdir) / "captions.ass", pdir / "final.mp4", pdir / ".final.tmp.mp4"
    vf = f"subtitles=filename={finish._filter_path(captions)}:fontsdir={finish._filter_path(Path(FONTS))}"
    try:
        finish._ffmpeg("-v", "error", "-y", "-framerate", FPS, "-i", fr / "%05d.png", "-i", mix, "-vf", vf,
                       "-map", "0:v", "-map", "1:a", "-frames:v", total, "-t", f"{total / FPS:.3f}",
                       "-c:v", "libx264", "-profile:v", "high", "-preset", finish.PRESET, "-crf", finish.CRF, "-pix_fmt", "yuv420p",
                       "-r", FPS, "-c:a", "aac", "-b:a", finish.AUDIO_BITRATE, "-ar", finish.AUDIO_RATE,
                       "-movflags", "+faststart", tmp)
        replace_file(tmp, out)
    finally:
        tmp.unlink(missing_ok=True)
    report = qa(pdir, total)
    atomic_write_json(pdir / "qa.json", report)
    for name, c in report["checks"].items():
        print(f"  {'ok  ' if c['ok'] else 'FAIL'} {name}: {c['value']} (want {c['want']})")
    if not report["ok"]:
        print(f"warning: QA failed: {', '.join(n for n, c in report['checks'].items() if not c['ok'])} (see qa.json); "
              "final.mp4 kept, approve it if it looks good")
    finish.write_upload_md(pdir)
    print(f"final: {out}")


def qa(pdir: Path, total: int) -> dict:
    """finish.qa() for a film: the same checks on the muxed file and the frames, minus the story-engine ones (captions are the film's own)"""
    final = pdir / "final.mp4"
    p = finish.probe(final)
    num, den = (p.get("r_frame_rate") or "0/1").split("/")
    fps, duration = float(num) / float(den), float(p.get("duration", 0))
    frozen, black = finish.scan(frames_dir(pdir), total, "%05d.png")
    lufs, tp = finish.loudness(final)
    words = json.loads((work(pdir) / "words.json").read_text(encoding="utf-8"))["words"]
    want_s = total / FPS
    W, H = WIDTH, WIDTH * 16 // 9

    def check(ok, value, want):
        return {"ok": bool(ok), "value": value, "want": want}
    checks = {
        "resolution": check(p.get("width") == str(W) and p.get("height") == str(H), f"{p.get('width')}x{p.get('height')}", f"{W}x{H}"),
        "fps": check(abs(fps - FPS) < 0.01, round(fps, 3), FPS),
        "frame_count": check(p.get("nb_frames") == str(total), int(p.get("nb_frames", 0)), total),
        "duration": check(abs(duration - want_s) <= finish.QA_DURATION_TOL, round(duration, 3), f"{want_s:.3f} +/-{finish.QA_DURATION_TOL}"),
        "frozen": check(frozen <= finish.QA_FREEZE_S, frozen, f"<= {finish.QA_FREEZE_S} s"),
        "black": check(black <= finish.QA_BLACK_S, black, f"<= {finish.QA_BLACK_S} s"),
        "loudness": check(abs(lufs - finish.QA_LUFS) <= finish.QA_LUFS_TOL, lufs, f"{finish.QA_LUFS} +/-{finish.QA_LUFS_TOL} LUFS"),
        "true_peak": check(tp <= finish.QA_TRUE_PEAK, tp, f"<= {finish.QA_TRUE_PEAK} dBTP"),
    }
    return {"ok": all(c["ok"] for c in checks.values()), "checks": checks, **finish.runtime(duration, len(words), words[-1]["end"])}


def run_stills(pdir: Path) -> None:
    """a 1 fps contact sheet of the film -> stills-sheet.png (film.mjs copies it to the part: film.json part_dir)"""
    check_cast(pdir)
    sync_config(pdir)
    frame_count(pdir)
    step("stills", [node(), FILM / "tools" / "film.mjs", "sheet", film_id(pdir), 540, 1])
    if not (pdir / "stills-sheet.png").is_file():
        raise StageError("the stills sheet was not made")
    print(f"stills sheet: {pdir / 'stills-sheet.png'}")


# name -> same shape as a stick stage module: run(part_dir), INPUTS, OUTPUTS, extra_inputs
STAGES = {
    "shots": SimpleNamespace(run=run_shots, INPUTS=["voice-tight.wav", "phrases.json"], OUTPUTS=[], extra_inputs=_plan_extra),
    "validate": SimpleNamespace(run=run_validate, INPUTS=["voice-tight.wav"], OUTPUTS=[], extra_inputs=_plan_extra),
    "render": SimpleNamespace(run=run_render, INPUTS=["voice-tight.wav", "phrases.json"], OUTPUTS=["frames/.film-render"], extra_inputs=_plan_extra),
    "audio": SimpleNamespace(run=run_audio, INPUTS=["voice-tight.wav", "phrases.json", "../../sfx/sfx.json", "../../sfx"],
                             OUTPUTS=["audio/mix.wav"], extra_inputs=_audio_extra),
    "finish": SimpleNamespace(run=run_finish, INPUTS=["audio/mix.wav", "phrases.json"], OUTPUTS=["final.mp4", "qa.json"],
                              extra_inputs=_finish_extra),
}
