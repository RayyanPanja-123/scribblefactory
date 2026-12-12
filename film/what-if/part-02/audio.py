"""Sound design for 'What if you could control radio waves'. Cue times follow shots.js (word boundaries of the narration).
python film/what-if/part-02/audio.py  ->  film/what-if/part-02/_work/mix.wav"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
import audio_lib as A
os.makedirs(os.path.join(HERE, '_work'), exist_ok=True)
W = os.path.join(HERE, '_work'); TM = json.load(open(os.path.join(W, 'timemap.json')))   # python tools/retime.py first
tm = lambda t: float(np.interp(t, TM['old'], TM['new']) if t <= TM['old'][-1] else TM['new'][-1] + t - TM['old'][-1])
m = A.Mix(os.path.join(W, 'voice.wav'), TM['duration'], tm)

# 1-3: a night hill, the first small tricks
m.loop('crickets_night', 0.0, 7.2, .25, .3, .6)
m.cue('magic_sparkle', .9, .6); m.cue('whoosh', 0.1, .35, rate=.8)
m.cue('click', 2.4, .6); m.cue('pop', 3.1, .5); m.cue('magic_sparkle', 3.3, .5)            # wifi: found, connected
m.cue('glitch', 4.75, .5); m.cue('pop', 4.95, .5); m.cue('magic_sparkle', 5.2, .4); m.cue('pop_2', 6.0, .4); m.cue('pop_2', 6.4, .4)   # the song starts in the car
for i, (n, t) in enumerate(zip((72, 76, 79, 76, 72, 79, 84, 79), (4.95, 5.2, 5.45, 5.7, 5.95, 6.2, 6.45, 6.7))): m.pluck(n, t, .2)
# 4: the surface of your power
m.cue('whoosh', 7.2, .6); m.cue('riser_2', 7.3, .6, end=9.45, fo=.02); m.loop('tension_drone', 7.5, 14.9, .28, .6, .8)
# 5-7: radio is light
m.cue('magic_sparkle', 9.6, .6); m.cue('whoosh', 11.2, .6, rate=.8); m.cue('reverse_cymbal', 11.6, .5, end=14.7, skip=1.2); m.cue('camera_shutter', 14.75, .6)
m.cue('magic_sparkle', 15.1, .6); m.cue('riser_2', 15.2, .6, end=16.6, fo=.02); m.cue('bass_impact', 16.6, .7)
# 8-9: satellites and the world's clocks
m.loop('clock_ticking_fast', 17.5, 22.9, .22, .2, .5)
for t in (19.82, 20.46, 20.95): m.cue('pop', t, .5)
m.cue('whoosh', 21.5, .5, rate=.8)
# 10: turn it off
m.cue('glitch', 23.2, .7); m.cue('bass_drop', 23.3, .8); m.cue('fail_trumpet', 25.0, .3, dur=1.2, fo=.4)
m.loop('engine_noise', 24.5, 25.95, .3, .2, .4); m.cue('wrong', 24.6, .4); m.cue('wrong', 24.95, .4); m.cue('record_scratch', 26.55, .7); m.cue('glitch', 26.5, .5)
# 11-12: the dish, the microwave
m.cue('impact_boom', 27.45, .8); m.loop('tension_drone', 27.5, 33.4, .30, .5, .6); m.cue('riser_2', 27.5, .55, end=28.75, fo=.02)
m.cue('click', 29.15, .7); [m.pad(35 + k, 29.3, 4.0, .10, .4, .8) for k in (0, 7)]
m.cue('pop', 31.0, .5); m.cue('magic_sparkle', 31.3, .5)
# 13-15: the sky aimed at the ground, one square metre, a thousand times more
m.cue('riser_2', 33.45, .8, end=35.2, fo=.02); m.cue('bass_impact', 35.25, .9); m.loop('peaceful_mood', 35.3, 37.9, .25, .4, .4)
m.cue('pop', 36.4, .5); m.cue('riser_2', 37.0, .8, end=38.05, fo=.02); m.cue('bass_drop', 38.05, .9); m.cue('impact_boom', 38.3, 1.0)
m.loop('fire_crackle', 38.3, 39.9, .4, .1, .3)
# 16-19: water heats, the oceans, the sea boils, the clouds cook
m.loop('sizzle_loop', 40.2, 42.0, .4, .2, .3); [m.cue('pop_2', 40.3 + .27 * k, .25) for k in range(7)]
m.loop('ocean_waves', 42.05, 43.75, .3, .3, .2)
m.cue('fire_whoosh', 43.8, .8); m.loop('sizzle_loop', 43.8, 46.0, .5, .05, .3); m.loop('fire_crackle', 44.8, 47.9, .45, .3, .1); m.cue('whoosh', 44.8, .6)
# 20-21: Earth in the microwave, the timer runs out, the planet is dead
m.loop('tension_drone', 45.97, 47.9, .3, .3, .1)
for k in range(5): m.cue('click', 46.0 + k * .38, .4)
m.cue('ding_notification', 47.9, 1.0, fo=.8)
m.cue('earthquake_2', 48.0, .8, dur=2.6, fo=.7); m.cue('bass_drop', 48.05, .8)
# 22: full signal
m.loop('peaceful_mood', 49.6, 51.7, .3, .5, .6)
for n, t in zip((72, 76, 79, 84, 88), (49.7, 49.85, 50.0, 50.15, 50.3)): m.pluck(n, t, .22)
m.cue('magic_sparkle', 50.35, .6); m.cue('ding_notification', 50.75, .8, fo=.6)

# music: low drone while it escalates, silence on 'dead', one bright chord at the end
for t in (7.3, 10.0, 12.7): [m.pad(n, t, 3.2, .12) for n in (38, 45, 50)]
for t in (27.5, 30.0, 32.4, 35.3, 38.0): [m.pad(n, t, 2.6, .13) for n in (36, 43, 48)]
for n, t in zip((72, 76, 79), (50.5, 50.7, 50.9)): m.pad(n, t, 1.5, .12, .1, 1.0)
m.render(os.path.join(HERE, '_work', 'mix.wav'))
