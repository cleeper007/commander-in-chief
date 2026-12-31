"""Control rig on top of anims_rig: author with hips, spine, head, foot (sole pivot) and arm (FK or IK) channels, then bake to joints.

A Ctl holds one float array per channel (F frames). Units: metres and degrees. Conventions (model axes, +X left, +Z forward):
  hx hy hz            hips offset from the rest hips position (rest height 0.917)
  hyaw hpit hrol      hips rotation; +yaw = turn left, +pitch = lean forward, +roll = tilt toward the right (left hip up)
  syaw spit srol      spine relative to hips, spread over three bones
  nyaw npit nrol      neck+head: world-space aim relative to `headfollow` (0 = world stable, 1 = rides the chest)
  per side S in L,R (mirrored so the same numbers give the mirrored pose):
  fxS fyS fzS         ball of the foot: sideways (+ = outward), lift, forward
  fpS fwS frS         foot pitch (+ = heel up, pivots on ball then toe tip; - = toe up, pivots on heel), yaw (+ = toes out), roll
  ksS                 knee splay (deg outward)
  abS flS twS elS     upper arm abduction from hanging, flexion forward, inward twist; elbow flexion
  prS wfS wdS         forearm pronation, wrist flex (toward palm), wrist deviation
  seS spS             shoulder girdle elevation / protraction
  hwS                 weight of hand IK; hpx/hpy/hpz S hand target (model space, x NOT mirrored), haxS elbow swivel out(+)
  huS (F,2,3)         optional IK hand frame: finger dir, palm normal
  grS                 finger curl 0..1.  thS thumb
"""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import gaussian_filter1d
from anims_rig import *

rig = Rig(); I = rig.idx
A0 = rig.P0[I['DEF-foot.L']]; B0 = rig.P0[I['DEF-toe.L']]; H0 = rig.P0[I['DEF-thigh.L']]; K0 = rig.P0[I['DEF-shin.L']]
HEEL = np.array([B0[0], 0, -0.125]); TIP = np.array([B0[0], 0, 0.215]); BALL = np.array([B0[0], 0, B0[2]])
LT = np.linalg.norm(K0-H0); LS = np.linalg.norm(A0-K0)
UA0 = rig.P0[I['DEF-upper_arm.L']]; FA0 = rig.P0[I['DEF-forearm.L']]; HN0 = rig.P0[I['DEF-hand.L']]
LU = np.linalg.norm(FA0-UA0); LF = np.linalg.norm(HN0-FA0)
SIDE = dict(L=1.0, R=-1.0)
def mir(q): return q*np.array([1, -1, -1, 1.])
def mirv(v): return v*np.array([-1, 1, 1.])
def nrm(v): return v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

DEF = dict(abL=20, abR=20, elL=22, elR=22, flL=2, flR=2, twL=14, twR=14, fxL=.03, fxR=.03, fwL=7, fwR=7, grL=.35, grR=.35, headfollow=0.0, ksL=3, ksR=3, prL=12, prR=12)

class Ctl:
    def __init__(s, T, fps=FPS, loop=False):
        s.F = int(round(T*fps))+1; s.T = (s.F-1)/fps; s.t = np.linspace(0, s.T, s.F); s.p = s.t/s.T; s.loop = loop; s.c = {k: np.full(s.F, float(v)) for k, v in DEF.items()}; s.hu = {}; s.space = {}
    def __getitem__(s, k): return s.c.get(k, np.zeros(s.F))
    def __setitem__(s, k, v): s.c[k] = np.broadcast_to(np.asarray(v, float), (s.F,)).copy()
    def key(s, ch, keys, kind='pchip', add=False, phase=False, smooth=0):
        """keys [(t, value)...]; 'pchip' = no overshoot, 'cub' = smooth cubic, loops wrap automatically"""
        for c in ch.split():
            k = sorted(keys); x = np.array([a for a, _ in k], float)*(s.T if phase else 1); y = np.array([b for _, b in k], float)
            if len(x) == 1: v = np.full(s.F, y[0])
            elif s.loop:
                x0 = x; y0 = y; x = np.concatenate([x0-s.T, x0, x0+s.T]); y = np.concatenate([y0, y0, y0]); u, i = np.unique(np.round(x, 6), return_index=True); x, y = x[i], y[i]
                v = (CubicSpline(x, y) if kind == 'cub' else PchipInterpolator(x, y))(s.t)
            else:
                f = CubicSpline(x, y, bc_type='clamped') if kind == 'cub' else PchipInterpolator(x, y); v = f(np.clip(s.t, x[0], x[-1]))
            if smooth: v = s.smooth(v, smooth)
            s.c[c] = s[c]+v if add else v
        return s
    def smooth(s, v, sig):
        if s.loop: return np.append(r := gaussian_filter1d(v[:-1], sig, axis=0, mode='wrap'), r[:1], 0)
        w = gaussian_filter1d(v, sig, axis=0, mode='nearest'); return w
    def ease(s, sig=1.2, only=None, skip=()):
        for k in list(s.c):
            if only and k not in only or k in skip: continue
            s.c[k] = s.smooth(s.c[k], sig)
        return s
    def sin(s, ch, amp, n=1, ph=0, off=0, add=True):
        for c in ch.split(): v = off+amp*np.sin(2*np.pi*(n*s.p+ph)); s.c[c] = s[c]+v if add else v
        return s
    def lag(s, ch, f, z=.6, amt=1.0):
        """second-order follow-through: channel chases itself like a sprung mass (f Hz, damping z)"""
        for c in ch.split(): s.c[c] = s[c]*(1-amt)+amt*spring(s[c], f, z, s.loop, s.T)
        return s
    def lr(s, base, vL, vR): s[base+'L'] = vL; s[base+'R'] = vR; return s

def spring(x, f, z, loop, T):
    F = len(x); dt = T/(F-1); w = 2*np.pi*f; n = max(2, int(np.ceil(dt*w*4))); h = dt/n; seq = np.concatenate([x[:-1]]*4+[x[-1:]]) if loop else x
    y = np.zeros(len(seq)); p = seq[0]; v = 0.0; y[0] = p
    for i in range(1, len(seq)):
        for j in range(n):
            tg = seq[i-1]+(seq[i]-seq[i-1])*(j+1)/n; v += (w*w*(tg-p)-2*z*w*v)*h; p += v*h
        y[i] = p
    if loop: r = y[3*(F-1):3*(F-1)+F].copy(); r[-1] = r[0] if abs(r[-1]-r[0]) < 1 else r[-1]; return r
    return y

FING = ['f_index', 'f_middle', 'f_ring', 'f_pinky']
def bake(c):
    F = c.F; d = np.zeros((F, rig.n, 4)); d[..., 3] = 1; g = c.__getitem__
    hip = rig.P0[rig.hips]+np.stack([g('hx'), g('hy'), g('hz')], -1); Dh = euler(g('hyaw'), g('hpit'), g('hrol')); d[:, rig.hips] = Dh
    sw = [(.30, .34, .36), (.26, .36, .38), (.33, .33, .34)] # yaw, pitch, roll share per spine bone
    D = Dh
    for j, n in enumerate(['DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003']):
        q = euler(g('syaw')*sw[0][j], g('spit')*sw[1][j], g('srol')*sw[2][j]); d[:, I[n]] = q; D = qmul(D, q)
    chest = D
    # head: aim in world, partially riding the chest
    hf = g('headfollow'); base = slerp(np.broadcast_to([0, 0, 0, 1.], (F, 4)), chest, hf); want = qmul(base, euler(g('nyaw'), g('npit'), g('nrol'))); rel = qmul(qinv(chest), want); half = slerp(np.broadcast_to([0, 0, 0, 1.], (F, 4)), rel, np.full(F, .45)); d[:, I['DEF-neck']] = half; d[:, I['DEF-head']] = qmul(qinv(half), rel)
    for S in 'LR':
        m = (lambda q: q) if S == 'L' else mir; d[:, I['DEF-shoulder.'+S]] = m(qmul(rz(g('se'+S)), ry(-g('sp'+S))))
        up = qmul(qmul(rx(-g('fl'+S)), rz(-(90-g('ab'+S)))), rx(g('tw'+S))); d[:, I['DEF-upper_arm.'+S]] = m(up); d[:, I['DEF-forearm.'+S]] = m(qmul(ry(-g('el'+S)), rx(g('pr'+S)))); d[:, I['DEF-hand.'+S]] = m(qmul(rz(-g('wf'+S)), ry(g('wd'+S))))
        gr = np.clip(g('gr'+S), 0, 1.3)
        for i, f in enumerate(FING):
            for j, k in enumerate(['01', '02', '03']): d[:, I[f'DEF-{f}.{k}.{S}']] = m(qmul(ry((1.5-i)*-4*(1-gr) if j == 0 else 0*gr), rz(-gr*(68, 82, 55)[j]*(1+.05*i)-4)))
        th = g('th'+S) if 'th'+S in c.c else gr*.8
        d[:, I['DEF-thumb.01.'+S]] = m(qmul(ry(18*th), rx(28*th))); d[:, I['DEF-thumb.02.'+S]] = m(ry(26*th)); d[:, I['DEF-thumb.03.'+S]] = m(ry(34*th))
    DW, P = rig.fk(d, hip)
    # hand IK
    for S in 'LR':
        w = np.clip(g('hw'+S), 0, 1)
        if w.max() < 1e-4: continue
        sg = SIDE[S]; a, b, h, sh = (I[f'DEF-{n}.{S}'] for n in ('upper_arm', 'forearm', 'hand', 'shoulder')); tgt = np.stack([g('hpx'+S), g('hpy'+S), g('hpz'+S)], -1); So = P[:, a]
        if c.space.get(S) == 'chest': tgt = P[:, I['DEF-spine.003']]+qrot(chest, tgt-rig.P0[I['DEF-spine.003']])
        # blend in position space from FK hand to target; elbow pole from chest-down-out + swivel
        t = P[:, h]*(1-w[:, None])+tgt*w[:, None]; v = t-So; L = np.linalg.norm(v, axis=-1); Lc = np.clip(L, .16, (LU+LF)*.992); u = nrm(v)
        pole = qrot(DW[:, sh], np.stack([sg*(.75+0*w), -.85+0*w, -.45+0*w], -1)); fkp = P[:, b]-So; pole = nrm(pole)*w[:, None]+nrm(fkp)*(1-w[:, None])
        pole = qrot(qaxis(u, sg*g('hax'+S)), pole); pole = nrm(pole-np.sum(pole*u, -1, keepdims=True)*u)
        x = (LU**2-LF**2+Lc**2)/(2*Lc); y = np.sqrt(np.maximum(LU**2-x**2, 0)); E = So+u*x[:, None]+pole*y[:, None]; Hn = So+u*Lc[:, None]
        ex = nrm(E-So); ef = nrm(Hn-E); hg = np.cross(ex, ef); hg = nrm(np.where(np.linalg.norm(hg, axis=-1, keepdims=True) < 1e-4, np.cross(ex, -pole), hg)); 
        if S == 'L': X1, X2, Y = ex, ef, -hg
        else: X1, X2, Y = -ex, -ef, hg
        Ru = qfrombasis(X1, Y, np.cross(X1, Y)); Rf = qfrombasis(X2, Y, np.cross(X2, Y))
        if S in c.hu:
            fd, pn = nrm(c.hu[S][:, 0]), c.hu[S][:, 1]; fd, pn = (qrot(chest, fd), qrot(chest, pn)) if c.space.get(S) == 'chest' else (fd, pn); pn = nrm(pn-np.sum(pn*fd, -1, keepdims=True)*fd); Xh = fd*sg; Yh = -pn; Rh = qfrombasis(Xh, Yh, np.cross(Xh, Yh))
            # put most of the roll into the forearm, as a real arm does
            rl = qmul(qinv(Rf), Rh); tw = np.degrees(np.unwrap(((2*np.arctan2(rl[:, 0], rl[:, 3])+np.pi) % (2*np.pi))-np.pi)); tw = tw-360*np.round(np.median(tw)/360); Rf = qmul(Rf, rx(tw*.75))
        else: Rh = qmul(Rf, d[:, h])
        Rfk = [DW[:, a], DW[:, b], DW[:, h]]; hold = [slerp(Rfk[i], R, np.where(w > .999, 1, w) if i == 2 else np.ones(F)) for i, R in enumerate((Ru, Rf, Rh))]
        if w.min() < .999: # where IK is off keep the exact FK rotations
            k = np.clip(w/.7, 0, 1); k = k*k*(3-2*k); hold = [slerp(Rfk[i], hold[i], k) for i in range(3)]
        d[:, a] = qmul(qinv(DW[:, sh]), hold[0]); d[:, b] = qmul(qinv(hold[0]), hold[1]); d[:, h] = qmul(qinv(hold[1]), hold[2])
    # legs
    miss = 0
    for S in 'LR':
        sg = SIDE[S]; q3 = lambda v: v if S == 'L' else mirv(v)
        fp = g('fp'+S); yaw = g('fw'+S); X = np.stack([BALL[0]+g('fx'+S), g('fy'+S), g('fz'+S)+BALL[2]*0], -1) # left-side space, ball of foot on ground
        Ry = ry(yaw); heel = np.maximum(-fp, 0); toe = np.maximum(fp, 0); bend = np.minimum(toe, 24); tip = toe-bend; roll = rz(g('fr'+S))
        Rt = qmul(qmul(Ry, rx(tip-heel)), roll); Rf = qmul(qmul(Ry, rx(toe-heel)), roll)
        # origin = flat frame under the ball. pivots expressed relative to BALL
        piv_tip = TIP-BALL; piv_heel = HEEL-BALL; off = np.where((tip > 0)[:, None], qrot(Ry, piv_tip)-qrot(Rt, piv_tip), np.where((heel > 0)[:, None], qrot(Ry, piv_heel)-qrot(Rt, piv_heel), 0*X))
        ball = X+off+qrot(Rt, B0-BALL); ank = ball+qrot(Rf, A0-B0)
        ank, Rf, Rt = q3(ank), (Rf if S == 'L' else mir(Rf)), (Rt if S == 'L' else mir(Rt))
        th = I['DEF-thigh.'+S]; H = hip+qrot(Dh, rig.P0[th]-rig.P0[rig.hips]); v = ank-H; L = np.linalg.norm(v, axis=-1); miss = max(miss, (L-(LT+LS)*.998).max()); Lc = np.clip(L, .2, (LT+LS)*.998); u = nrm(v)
        lat = qrot(qmul(slerp(ry(sg*yaw), ry(g('hyaw')), np.full(F, .4)), ry(sg*g('ks'+S))), np.array([1., 0, 0])); lat = nrm(lat-np.sum(lat*u, -1, keepdims=True)*u); pole = np.cross(u, lat)
        x = (LT**2-LS**2+Lc**2)/(2*Lc); y = np.sqrt(np.maximum(LT**2-x**2, 0)); K = H+u*x[:, None]+pole*y[:, None]; An = H+u*Lc[:, None]
        k0, a0, h0 = q3(K0), q3(A0), q3(H0)
        def rot(dv, d0):
            y1 = nrm(dv); x1 = nrm(lat-np.sum(lat*y1, -1, keepdims=True)*y1); y0 = nrm(d0); x0 = nrm(np.array([1., 0, 0])-y0[0]*y0); return qmul(qfrombasis(x1, y1, np.cross(x1, y1)), qinv(qfrombasis(x0, y0, np.cross(x0, y0))))
        Dt, Ds = rot(K-H, k0-h0), rot(An-K, a0-k0); d[:, th] = qmul(qinv(Dh), Dt); d[:, I['DEF-shin.'+S]] = qmul(qinv(Dt), Ds); d[:, I['DEF-foot.'+S]] = qmul(qinv(Ds), Rf); d[:, I['DEF-toe.'+S]] = qmul(qinv(Rf), Rt)
    c.miss = miss
    return d, hip

def mirror_clip(d, hip):
    e = d.copy()
    for k, n in enumerate(rig.names):
        o = n[:-1]+{'L': 'R', 'R': 'L'}[n[-1]] if n[-2:] in ('.L', '.R') else n; e[:, I[o]] = mir(d[:, k])
    h = hip.copy(); h[:, 0] *= -1; return e, h

if __name__ == '__main__': # rest-pose sanity: controls at zero must reproduce the bind pose legs
    c = Ctl(.1); 
    for k in ('fxL', 'fxR', 'fwL', 'fwR', 'ksL', 'ksR'): c[k] = 0
    c['fzL'] = c['fzR'] = BALL[2]; d, h = bake(c); D, P = rig.fk(d, h)
    for n in ('shin.L', 'foot.L', 'toe.L', 'shin.R', 'foot.R', 'toe.R', 'forearm.L', 'hand.L', 'hand.R', 'head'): print(n, P[0, I['DEF-'+n]].round(3), rig.P0[I['DEF-'+n]].round(3))
    print('miss', c.miss)
