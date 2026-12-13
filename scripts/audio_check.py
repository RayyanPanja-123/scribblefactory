"""Audio level check against the targets in pipeline/scribble/audio_levels.json ("targets").

python scripts/audio_check.py <video.mp4|mix.wav> [--stems <dir with voice.wav, music.wav, sfx.wav>] [--json]

The master is measured on the file itself (ffmpeg ebur128: integrated LUFS, LRA, true peak), so for an mp4 that is
after the AAC encode. Stems (what audio/stems/ holds: each layer at its level in the mix) are decoded and split by a
voice-activity mask built from the voice stem: music / sfx are measured separately under narration and without it.
RMS is taken over windows where the layer sounds, so silence between hits does not drag a level down.
Exit code 1 when any row FAILs. Rows with nothing to measure (no music in the part) are n/a, not PASS.
"""
import json, re, subprocess, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
T = json.loads((ROOT / "pipeline" / "scribble" / "audio_levels.json").read_text(encoding="utf8"))["targets"]
SR, WIN = 48000, 4800  # 100 ms windows
FFMPEG = "ffmpeg"


def master(path):
    err = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", str(path), "-vn", "-af", "ebur128=peak=true",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    s = err[err.rindex("Summary:"):]
    f = lambda pat: float(re.search(pat, s).group(1))
    return {"lufs": f(r"I:\s+(-?[\d.]+) LUFS"), "lra": f(r"LRA:\s+([\d.]+) LU"), "tp": f(r"Peak:\s+(-?[\d.]+) dBFS")}


def decode(path):
    b = subprocess.run([FFMPEG, "-v", "error", "-i", str(path), "-af", "pan=mono|c0=0.5*c0+0.5*c1",  # ffmpeg's own downmix is +3 dB
                        "-f", "f32le", "-ar", str(SR), "-"],
                       capture_output=True, check=True).stdout
    return np.frombuffer(b, dtype="<f4")


def db(x):
    return 20 * np.log10(max(float(x), 1e-9))


def windows(x):
    n = len(x) // WIN
    return x[:n * WIN].reshape(n, WIN)


def rms_over(x, sel):
    """power-mean RMS in dBFS of the windows in `sel` where x sounds (> -60 dBFS); None when there are none"""
    w = windows(x)[sel]
    p = np.mean(w ** 2, axis=1)
    p = p[p > 1e-6]
    return db(np.sqrt(p.mean())) if len(p) else None


def rows(m, stems):
    out = []  # (name, value or None, lo, hi)
    out += [("master LUFS", m["lufs"], *T["master_lufs"]), ("master true peak dBTP", m["tp"], -99, T["master_tp_max"]),
            ("master LRA LU", m["lra"], 0, T["master_lra_max"])]
    if not stems:
        return out
    v = stems["voice"]
    wr = np.sqrt(np.mean(windows(v) ** 2, axis=1))
    act = wr > wr.max() * 10 ** (-T["speech_gate_db"] / 20)
    out += [("narration peak dBFS", db(np.abs(v).max()), *T["narration_peak"]),
            ("narration speech RMS dBFS", rms_over(v, act), *T["narration_rms"])]
    for k in ("sfx", "music"):
        if k in stems:
            x = stems[k]
            out += [(f"{k} under narration RMS", rms_over(x, act), *T[f"{k}_under"]),
                    (f"{k} no narration RMS", rms_over(x, ~act), *T[f"{k}_free"])]
    if "sfx" in stems:
        out.append(("sfx peak dBFS", db(np.abs(stems["sfx"]).max()), -99, T["sfx_peak_max"]))
    return out


def main(argv):
    video, stems_dir = argv[0], None
    if "--stems" in argv:
        stems_dir = Path(argv[argv.index("--stems") + 1])
    stems = {p.stem: decode(p) for p in stems_dir.glob("*.wav")} if stems_dir else {}
    r = rows(master(video), stems)
    res = [(n, v, lo, hi, "n/a" if v is None else "PASS" if lo <= v <= hi else "FAIL") for n, v, lo, hi in r]
    if "--json" in argv:
        print(json.dumps([{"row": n, "value": v, "min": lo, "max": hi, "status": s} for n, v, lo, hi, s in res]))
    else:
        for n, v, lo, hi, s in res:
            band = f"<= {hi}" if lo <= -99 else f"{lo}..{hi}"
            print(f"{s:5} {n:30} {'--' if v is None else f'{v:7.1f}'}   want {band}")
    return int(any(s == "FAIL" for *_, s in res))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
