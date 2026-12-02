"""Camera metrics of a video: how much the camera really moves, measured from the pixels (optical flow), so a render
and a reference can be compared by numbers instead of by eye.

  .venv/Scripts/python tools/camera_metrics.py <video.mp4 | frames-dir> [--window 2.0] [--fps 30] [--json out.json]

Per frame pair the global motion is fitted as translation + zoom + roll (least squares over the flow field); a window
(default 2 s) is labelled by what dominates it: push-in / pull-out, pan or truck, tilt or crane, roll, or "static".
Prints a table and a summary: share of windows with a visible move, distinct move families, hard cuts, big beats.
Needs OpenCV (cv2) and numpy; ffmpeg on PATH when given a video.
"""

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

SIZE = (152, 270)   # flow is measured on a small frame: fast, and enough for global motion
VISIBLE = 0.8       # mean flow (px at SIZE) above which a window counts as a visible move
BIG_ZOOM, BIG_PAN = 20.0, 60.0  # a "big beat": a window's zoom (%) or pan (px at the flow size) adds up to this much


def frames_of(src: Path, fps: int, tmp: Path) -> list[Path]:
    if src.is_dir():
        return sorted(p for p in src.iterdir() if p.suffix.lower() in (".png", ".jpg", ".jpeg"))
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-vf", f"fps={fps},scale={SIZE[0] * 2}:{SIZE[1] * 2}",
                    "-q:v", "3", str(tmp / "f%05d.jpg")], check=True)
    return sorted(tmp.glob("f*.jpg"))


def measure(files: list[Path]) -> np.ndarray:
    """rows: [cut score, tx, ty, zoom %, roll %, mean flow] per frame pair"""
    rows, prev = [], None
    ys, xs = np.mgrid[0:SIZE[1], 0:SIZE[0]]
    cx, cy = (xs - SIZE[0] / 2).ravel()[::7], (ys - SIZE[1] / 2).ravel()[::7]
    for f in files:
        im = cv2.imread(str(f))
        g = cv2.cvtColor(cv2.resize(im, SIZE), cv2.COLOR_BGR2GRAY)
        h = cv2.calcHist([cv2.resize(im, (76, 135))], [0, 1, 2], None, [8, 8, 8], [0, 256] * 3).flatten()
        h /= h.sum()
        if prev is not None:
            fl = cv2.calcOpticalFlowFarneback(prev[0], g, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            u, v = fl[..., 0].ravel()[::7], fl[..., 1].ravel()[::7]
            one, zero = np.ones_like(u), np.zeros_like(u)
            # u = tx + z*x - r*y ; v = ty + z*y + r*x  ->  unknowns (tx, z, r, ty)
            a = np.r_[np.c_[one, cx, -cy, zero], np.c_[zero, cy, cx, one]]
            p = np.linalg.lstsq(a, np.r_[u, v], rcond=None)[0]
            rows.append([float(np.abs(h - prev[1]).sum()), p[0], p[3], p[1] * 100, p[2] * 100, float(np.hypot(fl[..., 0], fl[..., 1]).mean())])
        prev = (g, h)
    return np.array(rows)


def label(seg: np.ndarray) -> tuple[str, dict]:
    tx, ty, z, roll, mag = (float(np.median(seg[:, k])) for k in (1, 2, 3, 4, 5))
    kinds = []
    if abs(z) > 0.25:
        kinds.append("push-in" if z > 0 else "pull-out")
    if abs(tx) > 0.6:
        kinds.append("pan/truck " + ("right" if tx < 0 else "left"))
    if abs(ty) > 0.6:
        kinds.append("tilt/crane " + ("down" if ty < 0 else "up"))
    if abs(roll) > 0.08:
        kinds.append("roll")
    name = " + ".join(kinds) or ("static" if mag < 0.35 else "parallax")
    return name, {"mag": round(mag, 2), "zoom": round(z, 2), "tx": round(tx, 2), "ty": round(ty, 2)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source")
    ap.add_argument("--window", type=float, default=2.0)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--json")
    a = ap.parse_args(argv)
    with tempfile.TemporaryDirectory() as tmp:
        files = frames_of(Path(a.source), a.fps, Path(tmp))
        if len(files) < 3:
            print("need at least 3 frames", file=sys.stderr)
            return 1
        rows = measure(files)
    w = max(2, int(a.window * a.fps))
    table = []
    for i in range(0, len(rows), w):
        seg = rows[i:i + w]
        name, m = label(seg)
        table.append({"t": round(i / a.fps, 1), "label": name, **m, "big": abs(m["zoom"]) * w >= BIG_ZOOM or abs(m["tx"]) * w >= BIG_PAN})
    cuts = int((rows[:, 0] > 0.55).sum())
    moving = [r for r in table if r["mag"] >= VISIBLE]
    families = {k for r in moving for k in r["label"].replace("parallax", "").split(" + ") if k.strip()}
    secs = len(rows) / a.fps
    summary = {"seconds": round(secs, 1), "windows": len(table), "moving_share": round(len(moving) / len(table), 2),
               "families": sorted(families), "big_beats_per_10s": round(10 * sum(r["big"] for r in table) / max(secs, 1), 2),
               "hard_cuts": cuts}
    for r in table:
        print(f"{r['t']:6.1f}s  {r['label']:<34} mag {r['mag']:<5} zoom {r['zoom']:<5} tx {r['tx']:<5} ty {r['ty']}{'  BIG' if r['big'] else ''}")
    print(json.dumps(summary))
    if a.json:
        Path(a.json).write_text(json.dumps({"summary": summary, "windows": table}, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
