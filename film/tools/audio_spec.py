"""Builds a film's mix from its shots.json (the `audio` list plus each shot's `sfx`): the same Mix operations a hand-written audio.py calls.
python film/tools/audio_spec.py <series>/<part> [out.wav]   ->  film/<series>/<part>/_work/mix.wav   (run tools/retime.py first)
Times are numbers or anchors (s3, s3.end, s3.start, s3.last, w12, w12.end, end, each +-seconds; "+0.5" in a shot's sfx = after the shot starts), see docs/film-format.md."""
import json, os, re, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import audio_lib as A

def anchors(a):
    n = len(a['sentences'])
    gap = lambda i: 0.0 if i <= 0 else a['total'] if i >= n else (a['sentences'][i - 1][1] + a['sentences'][i][0]) / 2
    def at(x, rel=None):
        if isinstance(x, (int, float)): return float(x)
        if x == 'end': return a['total']
        m = re.fullmatch(r'\+(\d*\.?\d+)', x)
        if m:
            if rel is None: raise ValueError('"%s" is relative to a shot start; only sfx may use it' % x)
            return rel + float(m.group(1))
        m = re.fullmatch(r'([sw])(\d+)(?:\.(start|end|last))?([+-]\d*\.?\d+)?', x)
        if not m: raise ValueError('cannot read the time "%s"' % x)
        kind, i, suf, off = m.group(1), int(m.group(2)), m.group(3), m.group(4)
        if kind == 's':
            if not 1 <= i <= n: raise ValueError('sentence %d does not exist (the voice has %d)' % (i, n))
            t = gap(i - 1) if not suf else gap(i) if suf == 'end' else a['sentences'][i - 1][0] if suf == 'start' else a['sentences'][i - 1][1]
        else:
            if not 1 <= i <= len(a['words']): raise ValueError('word %d does not exist' % i)
            t = a['words'][i - 1][1 if suf == 'end' else 0]
        return t + (float(off) if off else 0)
    return at

def build(spec, at, m):
    """applies every audio op and shot sfx to the Mix `m`"""
    one = lambda v: v if isinstance(v, list) else [v]
    for i, s in enumerate(spec['shots']):
        t0 = at(s['from'])
        for x in s.get('sfx', []):
            m.cue(x['id'], at(x['at'], t0), x.get('gain', .6), x.get('dur'), x.get('skip', 0), x.get('fo', .05), x.get('fi', .01), x.get('rate'))
    for a in spec.get('audio', []):
        op, g = a['op'], a.get('gain')
        if op == 'cue':
            end = at(a['until']) if 'until' in a else None
            for t in ([None] if end is not None else [at(x) for x in one(a['at'])]):
                m.cue(a['id'], t, g if g is not None else .6, a.get('dur'), a.get('skip', 0), a.get('fo', .05), a.get('fi', .01), a.get('rate'), end)
        elif op == 'loop': m.loop(a['id'], at(a['from']), at(a['until']), g if g is not None else .3, a.get('fi', .4), a.get('fo', .5), a.get('skip', 0))
        elif op == 'pad':
            for n in a['notes']: m.pad(n, at(a['at']), a['dur'], g if g is not None else .15, a.get('fi', .8), a.get('fo', 1.0))
        elif op == 'pluck':
            for n, t in zip(one(a['note']), one(a['at'])): m.pluck(n, at(t), g if g is not None else .2, a.get('dur', .9))
        elif op == 'kick':
            for t in one(a['at']): m.kick(at(t), g if g is not None else .5)
        else: raise ValueError('unknown audio op "%s"' % op)

if __name__ == '__main__':
    d = os.path.abspath(os.path.join(HERE, '..', sys.argv[1])); W = os.path.join(d, '_work')
    spec = json.load(open(os.path.join(d, 'shots.json'), encoding='utf8'))
    at = anchors(json.load(open(os.path.join(W, 'anchors.json')))); TM = json.load(open(os.path.join(W, 'timemap.json')))
    tm = lambda t: float(np.interp(t, TM['old'], TM['new']) if t <= TM['old'][-1] else TM['new'][-1] + t - TM['old'][-1])
    m = A.Mix(os.path.join(W, 'voice.wav'), TM['duration'], tm)
    build(spec, at, m)
    m.render(sys.argv[2] if len(sys.argv) > 2 else os.path.join(W, 'mix.wav'))
