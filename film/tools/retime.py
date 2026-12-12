"""Slow a recorded voice and give each sentence a fixed pause, then write what the film needs to follow it:
  _work/voice.wav (new master), _work/words.json (word timing on the new timeline), _work/timemap.json ({old:[..], new:[..], duration}).
The film itself stays authored on the OLD (recorded) timeline: stage.html warps new->old time, audio.py maps old->new cue times.
film.json: "retime": {"stretch": 1.18, "pause": 0.3}.   usage: python tools/retime.py what-if/part-01"""
import json, os, re, subprocess, sys
import numpy as np
SR = 44100; FF = 'D:/services/ffmpeg/bin/ffmpeg.exe'
d = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', sys.argv[1])); repo = os.path.abspath(os.path.join(d, '..', '..', '..'))
cfg = json.load(open(os.path.join(d, 'film.json'), encoding='utf8')); S, P = cfg['retime']['stretch'], cfg['retime']['pause']
ph = json.load(open(os.path.join(repo, cfg['words']), encoding='utf8')); words = ph['words']
raw = subprocess.check_output([FF, '-v', 'error', '-i', os.path.join(repo, cfg['voice']), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'])
voice = np.frombuffer(raw, np.float32); total = len(voice) / SR
# sentences = runs of words ending in . ? !
sents, cur = [], []
for w in words:
    cur.append(w)
    if re.search(r'[.?!]["\')]*$', w['text']): sents.append(cur); cur = []
if cur: sents.append(cur)
def stretch(x):
    r = subprocess.run([FF, '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'atempo=%.5f' % (1 / S), '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'], input=x.tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32)
# cut each sentence where the voice really falls silent (the word timings alone clip consonants)
env = np.convolve(np.abs(voice), np.ones(int(.01 * SR)) / int(.01 * SR), 'same'); thr = .035 * np.percentile(env, 98); quiet = env < thr
def run_quiet(i, step, n=int(.04 * SR)):
    """first index from i, moving by step, that starts a quiet run of n samples"""
    while 0 < i < len(quiet) - n and not quiet[i:i + n].all(): i += step
    return i
bounds = []
for i, s in enumerate(sents):
    s0, e0 = s[0]['start'], s[-1]['end']
    pe = sents[i - 1][-1]['end'] if i else 0.0; ns = sents[i + 1][0]['start'] if i < len(sents) - 1 else total
    a = 0.0 if i == 0 else max(run_quiet(int((s0 + .03) * SR), -1) / SR - .02, (pe + s0) / 2)
    e = total if i == len(sents) - 1 else min(run_quiet(int((e0 - .05) * SR), 1) / SR + .03, (e0 + ns) / 2)
    bounds.append((a, e))
old, new, out, nw, t_new = [], [], [], [], 0.0
FADE = int(.006 * SR)
for i, s in enumerate(sents):
    a, e = bounds[i]
    cut = voice[int(a * SR):int(e * SR)].copy(); cut[:FADE] *= np.linspace(0, 1, FADE); cut[-FADE:] *= np.linspace(1, 0, FADE)
    seg = stretch(cut); L = len(seg) / SR
    old += [a, e]; new += [t_new, t_new + L]; out.append(seg)
    for w in s: nw.append({**w, 'start': round(t_new + (w['start'] - a) * L / (e - a), 3), 'end': round(t_new + (w['end'] - a) * L / (e - a), 3)})
    t_new += L
    if i < len(sents) - 1: out.append(np.zeros(int(P * SR), np.float32)); t_new += P
dur = len(np.concatenate(out)) / SR
old.append(total); new.append(dur) if old[-1] > old[-2] else None
# the closing breakpoint: old end maps to new end (last segment already ends there)
os.makedirs(os.path.join(d, '_work'), exist_ok=True)
open(os.path.join(d, '_work', 'voice.f32'), 'wb').write(np.concatenate(out).tobytes())
subprocess.check_call([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', os.path.join(d, '_work', 'voice.f32'), os.path.join(d, '_work', 'voice.wav')]); os.remove(os.path.join(d, '_work', 'voice.f32'))
# strictly increasing breakpoints (drop the duplicate closing pair)
pairs = []
for o, n in zip(old, new):
    if pairs and o <= pairs[-1][0] + 1e-9: o = pairs[-1][0] + 1e-6
    pairs.append((round(o, 6), round(n, 6)))
json.dump({'old': [p[0] for p in pairs], 'new': [p[1] for p in pairs], 'duration': round(dur, 3)}, open(os.path.join(d, '_work', 'timemap.json'), 'w'))
json.dump({'words': nw, 'duration': round(dur, 3)}, open(os.path.join(d, '_work', 'words.json'), 'w'))
# the voice's own timeline, for the film format's anchors (s3, w12, ...): see lib/spec.js
json.dump({'words': [[w['start'], w['end']] for w in words], 'sentences': [[s[0]['start'], s[-1]['end']] for s in sents], 'total': round(total, 3)}, open(os.path.join(d, '_work', 'anchors.json'), 'w'))
print('sentences %d, %.2f s -> %.2f s' % (len(sents), total, dur))
