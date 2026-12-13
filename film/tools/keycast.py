"""Approved cast frames (opaque cream background) -> transparent, cropped, 720 px high PNGs in <film>/_work/cast-keyed/<kind>/<pose>.png
plus meta.json {kind: {aspect}}. The film engine draws these instead of its paper-doll. usage: python tools/keycast.py what-if/part-01"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
d = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', sys.argv[1])); repo = os.path.abspath(os.path.join(d, '..', '..', '..'))
cast = os.path.join(repo, json.load(open(os.path.join(d, 'film.json'), encoding='utf8'))['cast_dir']); out = os.path.join(d, '_work', 'cast-keyed')
USE = {'idle', 'walk', 'talk', 'neutral', 'happy', 'cheer', 'angry', 'surprised', 'sad', 'cheeky', 'give', 'stagger'}
BG = np.array([244, 241, 234]); frames = {}
for kind in sorted(os.listdir(cast)):
    kd = os.path.join(cast, kind)
    if not os.path.isdir(kd): continue
    for f in glob.glob(os.path.join(kd, '*.png')):
        if os.path.splitext(os.path.basename(f))[0].replace(kind + '-', '', 1) not in USE: continue
        a = np.asarray(Image.open(f).convert('RGB')).astype(int); dist = np.abs(a - BG).max(2)
        lab, _ = ndimage.label(dist < 26)                      # background-like regions; only those touching the border are background
        border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        bg = np.isin(lab, list(border))
        alpha = np.where(bg, np.clip((dist - 28) / 40, 0, 1), 1.0)
        a = np.where((bg & (alpha < 1))[..., None], np.minimum(a, 40), a)   # a half-transparent fringe is outline ink, never cream
        frames[(kind, os.path.splitext(os.path.basename(f))[0].replace(kind + '-', '', 1).replace(' ', '_'))] = np.dstack([a, alpha * 255]).astype(np.uint8)
ys, xs = [], []
for im in frames.values(): m = im[..., 3] > 20; r, c = np.where(m); ys += [r.min(), r.max()]; xs += [c.min(), c.max()]
box = (max(0, min(xs) - 8), max(0, min(ys) - 8), min(1080, max(xs) + 8), min(1920, max(ys) + 8)); w, h = box[2] - box[0], box[3] - box[1]
os.makedirs(out, exist_ok=True); meta = {}
def face_box(kind):
    """where the expressions differ from the idle frame = the face (drawn over any body pose)"""
    base = frames[(kind, 'idle')][..., :3].astype(int); m = np.zeros(base.shape[:2], bool)
    for e in ('surprised', 'angry', 'sad', 'talk', 'happy', 'cheeky', 'neutral'):
        if (kind, e) in frames: m |= np.abs(frames[(kind, e)][..., :3].astype(int) - base).max(2) > 40
    m[int(box[1] + 335 * h / 720):] = False   # the head only
    r, c = np.where(m); return [(c.min() - 6 - box[0]) * 720 / h, (r.min() - 6 - box[1]) * 720 / h, (c.max() + 6 - box[0]) * 720 / h, (r.max() + 6 - box[1]) * 720 / h]
for (kind, pose), im in frames.items():
    os.makedirs(os.path.join(out, kind), exist_ok=True)
    Image.fromarray(im).crop(box).resize((round(w * 720 / h), 720), Image.LANCZOS).save(os.path.join(out, kind, pose + '.png')); meta[kind] = {'aspect': w / h, 'face': face_box(kind)}
json.dump({'meta': meta, 'poses': sorted({p for _, p in frames})}, open(os.path.join(out, 'meta.json'), 'w'))
print(len(frames), 'frames, crop', box, 'aspect %.3f' % (w / h))
# the live rig: the series' cast and the library's items for engine/page/stickman.js; film/lib/rig.js draws every humanoid cast member from them per frame
try:
    import sqlite3
    cfg = json.load(open(os.path.join(d, 'film.json'), encoding='utf8'))
    db = sqlite3.connect(os.path.join(repo, cfg['part_dir'], '..', '..', '..', 'scribble.db'))
    sid = db.execute('select id from series where slug=?', (cfg['series'],)).fetchone()[0]
    cast_rows = [json.loads(r[0]) for r in db.execute('select data from cast_member where series_id=? order by id', (sid,))]
    lib = {k: [json.loads(r[0]) for r in db.execute('select data from catalog_item where kind=? order by id', (k,))] for k in ('props', 'actions', 'wardrobe', 'creatures')}
    json.dump({'slug': cfg['series'], 'cast': cast_rows, 'library': lib}, open(os.path.join(out, 'rig.json'), 'w'))
    print('rig.json:', len(cast_rows), 'cast,', sum(len(v) for v in lib.values()), 'library items')
except Exception as e:
    print('no rig.json (paper-frame cast only):', e)
