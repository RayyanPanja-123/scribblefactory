"""Audio helpers for film audio.py files: place library sounds (by id, from library/sfx/sfx.json) and synthesized music on a
timeline, duck them under the narration, and write _work/mix.wav (loudnorm -14 LUFS). Deterministic (seeded)."""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, lfilter

SR = 44100
FFMPEG = 'D:/services/ffmpeg/bin/ffmpeg.exe'
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
_files = {e['id']: e['file'] for e in json.load(open(os.path.join(REPO, 'library', 'sfx', 'sfx.json'), encoding='utf8'))['sfx']}
rng = np.random.default_rng(7)
SFX_GAIN = .4  # library sounds sit under the voice (they were far too loud at 1.0)


def decode(path, sr=SR):
    b = subprocess.check_output([FFMPEG, '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'])
    return np.frombuffer(b, dtype=np.float32).copy()


def lp(x, f, o=2): b, a = butter(o, f / (SR / 2), 'low'); return lfilter(b, a, x)
def hp(x, f, o=2): b, a = butter(o, f / (SR / 2), 'high'); return lfilter(b, a, x)


def open_mix(film_dir):
    """a film's Mix: its retimed voice (_work/voice.wav) with cue times given on the recorded (old) timeline.
    Returns (mix, timemap); run tools/retime.py first."""
    W = os.path.join(film_dir, '_work'); TM = json.load(open(os.path.join(W, 'timemap.json')))
    tm = lambda t: float(np.interp(t, TM['old'], TM['new']) if t <= TM['old'][-1] else TM['new'][-1] + t - TM['old'][-1])
    return Mix(os.path.join(W, 'voice.wav'), TM['duration'], tm), TM


class Mix:
    def __init__(self, voice, dur, tm=None):
        """tm: old->new time map; every cue time below is given on the recorded (old) timeline"""
        self.tm = tm or (lambda t: t)
        self.dur, self.N = dur, int(SR * dur)
        self.sfx = np.zeros(self.N, np.float32); self.mus = np.zeros(self.N, np.float32)
        v = decode(voice); self.voice = np.pad(v, (0, max(0, self.N - len(v))))[:self.N]
        self.missing = []

    def put(self, buf, x, t, g=1.0, fi=.01, fo=.05):
        i = int(t * SR)
        if i >= self.N: return
        if i < 0: x = x[-i:]; i = 0
        x = x[:self.N - i].copy(); n = len(x)
        if n == 0: return
        a, b = min(int(fi * SR), n // 2), min(int(fo * SR), n // 2)
        if a: x[:a] *= np.linspace(0, 1, a)
        if b: x[-b:] *= np.linspace(1, 0, b)
        buf[i:i + n] += x * g

    def load(self, sid):
        f = _files.get(sid)
        p = os.path.join(REPO, 'library', 'sfx', f) if f else None
        if not p or not os.path.isfile(p): self.missing.append(sid); return None
        return decode(p)

    def cue(self, sid, t, g=.6, dur=None, skip=0, fo=.05, fi=.01, rate=None, end=None):
        """one hit at t (or ending at `end`); skip/dur trim the clip, rate resamples (pitch+speed)"""
        x = self.load(sid)
        if x is None: return
        if skip: x = x[int(skip * SR):]
        if dur: x = x[:int(dur * SR)]
        if rate and rate != 1: x = np.interp(np.arange(0, len(x), rate), np.arange(len(x)), x).astype(np.float32)
        t = self.tm(end) - len(x) / SR if end is not None else self.tm(t)
        self.put(self.sfx, x, t, g, fi, fo)

    def loop(self, sid, t0, t1, g=.3, fi=.4, fo=.5, skip=0):
        x = self.load(sid)
        if x is None: return
        t0, t1 = self.tm(t0), self.tm(t1); x = x[int(skip * SR):]; need = int((t1 - t0) * SR); x = np.tile(x, need // len(x) + 1)[:need]; self.put(self.sfx, x, t0, g, fi, fo)

    # ---- synthesized music ----
    @staticmethod
    def midi(m): return 440 * 2 ** ((m - 69) / 12)
    def pad(self, m, t, dur, g=.15, fi=.8, fo=1.0):
        t = self.tm(t); n = int(dur * SR); tt = np.arange(n) / SR; f = self.midi(m)
        x = sum(np.sin(2 * np.pi * f * (1 + d) * tt + p) for d, p in ((0, 0), (.004, 1), (-.004, 2))) / 3
        self.put(self.mus, lp(x.astype(np.float32), 1800), t, g, fi, fo)
    def pluck(self, m, t, g=.2, dur=.9):
        t = self.tm(t); n = int(dur * SR); tt = np.arange(n) / SR; f = self.midi(m)
        x = sum(np.sin(2 * np.pi * f * k * tt) / k ** 1.5 for k in (1, 2, 3)) * np.minimum(1, tt / .004) * np.exp(-tt / .3)
        self.put(self.mus, x.astype(np.float32), t, g, .002, .2)
    def kick(self, t, g=.5):
        t = self.tm(t)
        n = int(.3 * SR); tt = np.arange(n) / SR; self.put(self.mus, (np.sin(2 * np.pi * (45 * tt + 70 * (1 - np.exp(-tt * 28)) / 28)) * np.exp(-tt * 11)).astype(np.float32), t, g, .001, .05)

    def render(self, out, fade=1.0):
        e = np.abs(self.voice); k = int(.09 * SR); e = np.convolve(e, np.ones(k) / k, 'same'); e = np.clip(e / (np.percentile(e, 95) + 1e-6), 0, 1)
        h = np.hanning(int(.25 * SR)); duck = 1 - .6 * np.convolve(e, h / h.sum(), 'same')
        f = np.ones(self.N, np.float32); f0 = int((self.dur - fade) * SR); f[f0:] = np.linspace(1, 0, self.N - f0)
        mix = self.voice * 1.0 + self.sfx * duck ** .6 * SFX_GAIN + hp(self.mus, 40) * duck * .4
        mix *= f; pk = float(np.abs(mix).max()); mix = mix / pk * .92 if pk > .92 else mix
        raw = out + '.f32'; open(raw, 'wb').write(np.stack([mix, mix], 1).astype(np.float32).tobytes())
        subprocess.check_call([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', raw, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9', '-ar', '44100', out])
        os.remove(raw)
        print('peak before norm %.2f, missing sounds: %s' % (pk, self.missing or 'none'))
