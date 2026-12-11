"""Sound design for 'What if you could control lightning'. Cue times follow shots.js (word boundaries of the narration).
python film/what-if/part-01/audio.py  ->  film/what-if/part-01/_work/mix.wav"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
import audio_lib as A
cfg = json.load(open(os.path.join(HERE, 'film.json'), encoding='utf8'))
os.makedirs(os.path.join(HERE, '_work'), exist_ok=True)
W = os.path.join(HERE, '_work'); TM = json.load(open(os.path.join(W, 'timemap.json')))   # python tools/retime.py first
tm = lambda t: float(np.interp(t, TM['old'], TM['new']) if t <= TM['old'][-1] else TM['new'][-1] + t - TM['old'][-1])
m = A.Mix(os.path.join(W, 'voice.wav'), TM['duration'], tm)

# storm bed under the first beats
m.loop('rain_thunder', 0.0, 8.4, .30, .3, .8)
for t, g in [(.88, .95), (2.27, .8), (3.95, .85), (5.2, .8), (7.7, 1.0)]: m.cue('thunder_strike', t, g, dur=2.6, fo=.8)   # each bolt of the first five shots
m.cue('magic_sparkle', 2.3, .6); m.cue('pop', 4.55, .5); m.cue('fire_whoosh', 5.2, .7); m.loop('fire_crackle', 5.3, 6.5, .35, .05, .3)
m.cue('bruh', 6.55, .75); m.cue('whoosh', 6.9, .5, rate=.8)
# the science
m.cue('impact_boom', 8.22, .9); m.loop('tension_drone', 8.3, 15.5, .30, .6, .8)
m.cue('whoosh', 10.15, .6); m.cue('riser_2', 10.7, .55, end=12.7, fo=.02); m.cue('vine_boom', 12.7, .5); m.cue('bass_drop', 12.7, .7)
m.cue('thunder_strike', 14.4, .8, dur=1.8, fo=.5); m.cue('glass_shatter', 14.95, .55, dur=1.2, fo=.3)
m.cue('reverse_cymbal', 14.1, .55, end=15.52, skip=1.6); m.cue('camera_shutter', 15.55, .8); m.cue('magic_sparkle', 15.6, .5)
m.cue('thunder_strike', 16.86, .9, dur=1.8, fo=.5); m.cue('glitch', 17.05, .5); m.cue('magic_sparkle', 17.3, .5); m.cue('pop', 18.0, .4)
m.cue('whoosh', 18.75, .6, rate=.8); m.loop('birds_day', 18.9, 20.7, .30, .3, .4); m.cue('magic_sparkle', 19.4, .4)
m.cue('thunder_strike', 20.76, .85, dur=1.8, fo=.5); m.loop('tension_drone', 21.3, 31.4, .35, .8, .3)
# escalation: the riser climbs while the thunder gets denser
m.cue('riser_2', 23.4, .75, end=27.4, fo=.02); m.cue('bass_impact', 24.34, .8); m.cue('thunder_strike', 24.44, .9, dur=1.2, fo=.4)
for t in (24.9, 25.2, 25.5, 25.75, 26.0, 26.2, 26.4, 26.6, 26.8, 27.0, 27.12, 27.25, 27.38, 27.5, 27.62, 27.75):
    m.cue('thunder_strike', t, .45 + .5 * (t - 24.9) / 3, dur=1.0, fo=.3)
# the end of the world
m.cue('impact_boom', 27.9, 1.0); m.cue('earthquake_2', 27.9, .85, dur=3.4, fo=.8); m.loop('fire_crackle', 27.95, 29.1, .5, .05, .2)
m.loop('sizzle_loop', 29.0, 29.9, .5, .05, .2); m.cue('whoosh', 29.7, .6)
m.loop('heartbeat', 29.8, 31.36, .8, .05, .1); m.cue('bass_drop', 29.82, .8); m.cue('suspense_sting', 30.3, .5)
m.cue('bass_drop', 31.36, 1.0, dur=2.6, fo=.6)
m.loop('peaceful_mood', 32.2, 34.3, .30, .6, .8)
m.cue('ding_notification', 33.78, .9, fo=.5)

# music: dark drone swelling to the billion, silence on 'dead', one hopeful note at the end
for i, t in enumerate((8.3, 11.0, 13.7, 16.4, 19.1)): [m.pad(n, t, 3.2, .12) for n in (38, 45, 50)]
for t in (21.4, 23.0, 24.6): [m.pad(n, t, 2.2, .15) for n in (36, 43, 48, 51)]
b = 60 / 138.0; t = 24.34
while t < 27.9: m.kick(t, .45 + .3 * (t - 24.34) / 3.5); t += b / (1 + (t - 24.34) / 3.4)
for n, t in zip((72, 76, 79, 84), (32.55, 32.95, 33.3, 33.78)): m.pluck(n, t, .22)
m.render(os.path.join(HERE, '_work', 'mix.wav'))
