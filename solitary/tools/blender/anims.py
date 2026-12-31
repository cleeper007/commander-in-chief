"""Build assets/models/anims.glb.  python3 tools/blender/anims.py [clip ...]   (pure numpy; clips on the UAL rig, Quaternius CC0)"""
import sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from anims_ctl import *
from anims_export import write_glb
import importlib
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/models/anims.glb')

def sole(D, P, S):
    """world positions of heel / ball / tip sole points"""
    f, t = I['DEF-foot.'+S], I['DEF-toe.'+S]; m = (lambda v: v) if S == 'L' else mirv; pf, pt = rig.P0[f], rig.P0[t]
    return np.stack([P[:, f]+qrot(D[:, f], m(HEEL)-pf), P[:, f]+qrot(D[:, f], m(BALL)-pf), P[:, t]+qrot(D[:, t], m(TIP)-pt)], 1)

def seam(d, hip):
    """true pose gap between first and last frame, measured BEFORE the last frame is snapped onto the first"""
    return np.degrees(np.linalg.norm(qlog(qmul(qinv(d[0]), d[-1])), axis=-1)).max(), np.abs(hip[0]-hip[-1]).max()*1000

def check(name, d, hip, x, gap=None):
    D, P = rig.fk(d, hip); F = len(d); T = (F-1)/FPS; out = [name.ljust(13), f'{T:5.2f}s']
    if x.get('loop'): # pose gap across the seam
        out.append(f"seam {gap[0]:.2f}deg {gap[1]:.1f}mm")
        v0 = np.degrees(np.linalg.norm(qlog(qmul(qinv(d[-2]), d[-1]))-qlog(qmul(qinv(d[0]), d[1])), axis=-1)).max(); out.append(f'dv {v0:.1f}')
    slide = 0; pen = 9; wr = x.get('turn', 0); vd = np.array([x.get('dir', [0, 1])[0], 0, x.get('dir', [0, 1])[1]])*x.get('speed', 0)
    for S in 'LR':
        s = sole(D, P, S); pen = min(pen, s[..., 1].min()); w = s.copy(); t = np.arange(F)/FPS; w += vd*t[:, None, None]
        if wr: w = qrot(ry(np.degrees(wr*t))[:, None], s)
        for ct in x.get('contacts', []):
            if ct['foot'] != S: continue
            if ct['p1']-ct['p0'] >= 1: idx = np.arange(F)
            else: idx = np.array([i for i in range(F) if ct['p0'] <= i/(F-1) <= ct['p1'] or ct['p0'] <= i/(F-1)+1 <= ct['p1']])
            if len(idx) < 2: continue
            for a, b in zip(idx[:-1], idx[1:]):
                if b != a+1: continue
                j = np.argmin(s[a, :, 1]); slide = max(slide, np.linalg.norm((w[b, j]-w[a, j])[[0, 2]])*FPS*100)
    # largest joint speed (pops)
    dq = np.degrees(np.linalg.norm(qlog(qmul(qinv(d[:-1]), d[1:])), axis=-1)); k = np.unravel_index(dq.argmax(), dq.shape); out.append(f'plant slide {slide:.1f}cm/s  lowest {pen*100:.1f}cm  peak {dq.max()*FPS:.0f}deg/s {rig.names[k[1]]}@{k[0]/FPS:.2f}')
    return '  '.join(out)

def build(only=None, verbose=True):
    clips = []
    for m in ('anims_loco', 'anims_idle', 'anims_work', 'anims_acts'):
        try: mod = importlib.import_module(m)
        except ModuleNotFoundError as e:
            if e.name != m: raise
            continue
        for g in mod.ALL():
            if 'c' in g: d, hip = bake(g['c']); miss = g['c'].miss
            else: d, hip, miss = g['d'], g['hip'], -1
            x = g['x']
            gap = seam(d, hip)
            if g['x'].get('loop'): d[-1] = d[0]*np.sign(np.sum(d[0]*d[-1], -1, keepdims=True)) if x.get('snap', True) else d[-1]; hip[-1] = hip[0]
            if verbose and (not only or g['name'] in only): print(check(g['name'], d, hip, x, gap), f' overreach {miss*1000:.0f}mm' if miss > 0 else '')
            clips.append(dict(name=g['name'], d=d, hip=hip, extras=x))
    return clips
if __name__ == '__main__':
    only = sys.argv[1:]; clips = build(only); names = {c['name'] for c in clips}
    v0 = '/tmp/claude-0/s/263135059510/scratchpad/anim/v0clips.npz'
    if os.path.exists(v0): # stand-ins straight from UAL until every clip is authored
        import pickle
        for c in pickle.load(open(v0, 'rb')):
            if c['name'] not in names: clips.append(c); print('stand-in', c['name'])
    print(len(clips), 'clips', write_glb(rig, clips, OUT)//1024, 'KB')
