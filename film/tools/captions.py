"""film.json words -> _work/captions.ass (<=2-word chunks, break at punctuation, pop-in). Text comes from the script's words, timing from phrases.json.
usage: python tools/captions.py what-if/part-01"""
import json, os, re, sys
d = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', sys.argv[1])); repo = os.path.abspath(os.path.join(d, '..', '..', '..'))
cfg = json.load(open(os.path.join(d, 'film.json'), encoding='utf8')); words = json.load(open(os.path.join(d, '_work', 'words.json'), encoding='utf8'))['words']   # retimed by tools/retime.py
chunks, cur = [], []
for w in words:
    cur.append(w)
    if len(cur) == 2 or re.search(r'[.,!?;:]$', w['text']): chunks.append(cur); cur = []
if cur: chunks.append(cur)
ts = lambda s: '%d:%02d:%05.2f' % (s // 3600, s % 3600 // 60, s % 60)
ev = []
for i, c in enumerate(chunks):
    a = c[0]['start']; b = chunks[i + 1][0]['start'] if i + 1 < len(chunks) and chunks[i + 1][0]['start'] - c[-1]['end'] < .3 else c[-1]['end'] + .12
    ev.append('Dialogue: 0,%s,%s,Cap,,0,0,0,,{\\fscx70\\fscy70\\t(0,90,\\fscx108\\fscy108)\\t(90,160,\\fscx100\\fscy100)}%s' % (ts(a), ts(b), ' '.join(w['text'] for w in c).upper()))
hdr = '''[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2

[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: Cap,Arial Black,108,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,11,2,2,60,60,520,1

[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
'''
out = os.path.join(d, '_work', 'captions.ass'); os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf8').write(hdr + '\n'.join(ev) + '\n'); print(len(ev), 'captions ->', out)
