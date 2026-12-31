"""Heron suit geometry: builds every part (high and low), skin weights and UV charts -> parts.npz.   python3 astronaut_build.py <workdir>"""
import sys, os, math, time, pickle
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import astronaut_sdf as S
from astronaut_cloth import *

W = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/s/263135059510/scratchpad/suit'
CACHE = os.path.join(W, 'cache'); os.makedirs(CACHE, exist_ok=True)
FAST = '--fast' in sys.argv
PARTS = []

def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def cached(key, src, fn):
    import hashlib; h = hashlib.md5((key + src).encode()).hexdigest()[:12]; p = f'{CACHE}/{key}_{h}.npy'
    if os.path.exists(p): return np.load(p)
    r = fn(); np.save(p, r); return r

# ------------------------------------------------------------------ part registration
def grid_quads(ns, nt, per):
    i = np.arange(ns * (nt + 1)).reshape(ns, nt + 1); return np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)

def add_grid(name, X, per, rows, cols, weights, atlas, dens=1., mat='cloth', side='', kind='grid', extra=None, lowX=None):
    """X (ns,nt,3) high surface. rows/cols: low-poly sample positions (float indices). weights: fn(P)->{bone: w}"""
    ns, nt = X.shape[:2]
    N = normals(X, per)
    c = X.reshape(-1, 3).mean(0)
    rows = np.asarray(rows, float); cols = np.asarray(cols, float)          # cols includes the closing column (== nt) when periodic
    ri = np.clip(np.round(rows).astype(int), 0, ns - 1); ci = np.round(cols).astype(int) % nt if per else np.clip(np.round(cols).astype(int), 0, nt - 1)
    if lowX is None and kind == 'grid':
        from scipy.ndimage import gaussian_filter1d
        src = gaussian_filter1d(X, max(ns / a_ * .30, .1) if (a_ := len(rows)) else 0, axis=0, mode='nearest'); src = gaussian_filter1d(src, nt / len(cols) * .30, axis=1, mode='wrap' if per else 'nearest')
        src[0], src[-1] = X[0], X[-1]
        if not per: src[:, 0], src[:, -1] = X[:, 0], X[:, -1]
    else: src = X if lowX is None else lowX
    P = src[ri][:, ci]; Nl = normals(P[:, :-1], True) if per else normals(P, False)
    if per: Nl = np.concatenate([Nl, Nl[:, :1]], 1)
    if kind == 'ring': Nl = normals(src, per)[ri][:, ci]
    if name == 'trousers':
        for j in (0, -1):
            m = np.abs(P[:, j, 0]) < 1e-3; Nl[m, j, 0] = 0
        lo = ~(np.abs(P[:, 0, 0]) < 1e-3); q = Nl[lo, 0] + Nl[lo, -1]; Nl[lo, 0] = q; Nl[lo, -1] = q; Nl /= np.maximum(np.linalg.norm(Nl, axis=2, keepdims=True), 1e-9)
    a, b = len(rows), len(cols); i = np.arange(a * b).reshape(a, b)
    q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    # triangulate along the shorter diagonal
    V = P.reshape(-1, 3); d1 = np.linalg.norm(V[q[:, 0]] - V[q[:, 2]], axis=1); d2 = np.linalg.norm(V[q[:, 1]] - V[q[:, 3]], axis=1)
    t = np.where((d1 < d2)[:, None], np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]], 1), np.concatenate([q[:, [0, 1, 3]], q[:, [1, 2, 3]]], 1)).reshape(-1, 3)
    # isometric-ish rectangle chart
    ds = np.linalg.norm(np.diff(X, axis=0), axis=2).mean(1); sl = np.concatenate([[0], np.cumsum(ds)])
    nx = np.roll(X, -1, 1) if per else np.concatenate([X[:, 1:], X[:, -1:]], 1); circ = np.linalg.norm(nx - X, axis=2).sum(1); cw = np.percentile(circ, 65)
    U = np.stack(np.meshgrid(np.interp(rows, np.arange(ns), sl), cols / nt * cw if per else cols / (nt - 1) * cw, indexing='ij'), -1).reshape(-1, 2)
    st = np.stack(np.meshgrid(rows, cols, indexing='ij'), -1).reshape(-1, 2)
    PARTS.append(dict(name=name + side, kind=kind, mat=mat, side=side, atlas=atlas, dens=dens, hi=X.astype('f4'), per=per, v=V.astype('f4'), n=Nl.reshape(-1, 3).astype('f4'),
                      t=t.astype('i4'), uv=U.astype('f4'), st=st.astype('f4'), w=weights(V), circ=circ.astype('f4'), sl=sl.astype('f4'), **(extra or {})))
    print(f'{name+side:14s} grid {ns}x{nt} low tris {len(t)}', flush=True)

def lathe(name, prof, center, axis, wfn, atlas='hard', seg=48, side='', mat='ring', ell=(1, 1), up=None, hs=None, ht=720, dens=1., closed=True, low=None, chamfer=.0016):
    """profile [(h along axis, r)], corners rounded by chamfer."""
    a = np.asarray(axis, float); a /= np.linalg.norm(a); u = np.asarray(up if up is not None else ((0, 0, 1) if abs(a[2]) < .8 else (0, -1, 0)), float); u -= a * (u @ a); u /= np.linalg.norm(u); v = np.cross(a, u)
    p = np.asarray(prof, float); out = [p[0]]; lowidx = [0]
    for k in range(1, len(p) - 1):                 # round the corners
        e0, e1 = p[k - 1] - p[k], p[k + 1] - p[k]; l0, l1 = np.linalg.norm(e0), np.linalg.norm(e1); c = min(chamfer, l0 * .45, l1 * .45)
        A, B = p[k] + e0 / l0 * c, p[k] + e1 / l1 * c
        for tt in np.linspace(0, 1, 7): out.append((1 - tt)**2 * A + 2 * tt * (1 - tt) * p[k] + tt**2 * B)
    out.append(p[-1]); out = np.array(out); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    n = hs or max(int(d[-1] / .0007), 24); s = np.linspace(0, d[-1], n); H = np.interp(s, d, out[:, 0]); R = np.interp(s, d, out[:, 1])
    t = np.arange(ht) / ht * 2 * np.pi; cs, sn = np.cos(t) * ell[0], np.sin(t) * ell[1]
    X = np.asarray(center) + H[:, None, None] * a + R[:, None, None] * (cs[:, None] * u + sn[:, None] * v)
    N = normals(X, True)
    if ((X - np.asarray(center) - H[:, None, None] * a) * N).sum() < 0: X = X[:, ::-1]
    if name == 'liner' and normals(X, True)[..., 2].sum() < 0: X = X[:, ::-1]
    # low rows: greedy Douglas-Peucker on the profile
    keep = {0, n - 1}; pr = np.stack([H, R], 1)
    def dp(i, j, tol=.0007):
        if j - i < 2: return
        e = pr[j] - pr[i]; l = np.linalg.norm(e) + 1e-9; dd = np.abs(e[0] * (pr[i:j + 1, 1] - pr[i, 1]) - e[1] * (pr[i:j + 1, 0] - pr[i, 0])) / l; k = int(dd.argmax())
        if dd[k] > tol: keep.add(i + k); dp(i, i + k, tol); dp(i + k, j, tol)
    dp(0, n - 1, low or .0007)
    add_grid(name, X, True, sorted(keep), np.linspace(0, ht, seg + 1), wfn, atlas, dens, mat, side, 'ring')

def rigid(b): return lambda P: {b: np.ones(len(P))}

def blender_decimate(v, f, tris):
    import bpy
    me = bpy.data.meshes.new('d'); me.from_pydata(v.tolist(), [], f.tolist()); o = bpy.data.objects.new('d', me); bpy.context.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(f); m.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    nv = np.zeros(len(e.vertices) * 3, 'f4'); e.vertices.foreach_get('co', nv); nf = np.zeros(len(e.loop_triangles) * 3, 'i4'); e.loop_triangles.foreach_get('vertices', nf)
    bpy.data.objects.remove(o); return nv.reshape(-1, 3), nf.reshape(-1, 3)
CULL = {    # faces that can never be seen (sealed inside neighbouring parts)
    'hut': lambda c, n: ((c[:, 2] > 1.55) & (n[:, 2] > .8) & (np.hypot(c[:, 0], c[:, 1] + .016) < .140)) | ((c[:, 2] < 1.143) & (n[:, 2] < -.7)) | (np.hypot(np.abs(c[:, 0]) - S.SH[0], np.hypot(c[:, 1] - S.SH[1], c[:, 2] - S.SH[2])) < .1168) & (((np.abs(c[:, 0]) - S.SH[0]) * S.SCYE[0] + (c[:, 1] - S.SH[1]) * S.SCYE[1] + (c[:, 2] - S.SH[2]) * S.SCYE[2]) < -.012) & (np.abs(c[:, 0]) < .2),
    'pack': lambda c, n: (c[:, 1] < .142) & (n[:, 1] < -.7) & (np.abs(c[:, 0]) < .165),
    'boot': lambda c, n: (c[:, 2] > .2605) & (n[:, 2] > .8) & (np.hypot(c[:, 0] - .089, c[:, 1] - .027) < .060),
    'glove': lambda c, n: (c[:, 0] < .7115) & (n[:, 0] < -.7),
    'waistring': lambda c, n: S.hut_in(c) < -.008,
    'belt': lambda c, n: S.belt_in(c) < .0016,
    'helmet': lambda c, n: ((c[:, 2] < 1.594) & (n[:, 2] < -.8)) | (S.bubble_in(c) < .0034),
    'head': lambda c, n: (c[:, 2] < 1.585),
    'hliner': lambda c, n: S.bubble_in(c) > -.0032,
}
def add_sdf(name, tris, wfn, atlas, side='', mat=None, h=.0013, dens=1., err=None, smooth_e=1.2e-3, charts=2.5):
    import fast_simplification as fs, xatlas, trimesh
    key = f'{name}{tris}{h}{charts}{smooth_e}v4'; src = open(S.__file__).read(); pth = None
    import hashlib; hh = hashlib.md5((key + src).encode()).hexdigest()[:12]; pth = f'{CACHE}/sdf_{name}_{hh}.pkl'
    if os.path.exists(pth): r = pickle.load(open(pth, 'rb'))
    else:
        v, f = S.mesh(name, h); tm = trimesh.Trimesh(v, f, process=False)
        comp = trimesh.graph.connected_component_labels(tm.face_adjacency, node_count=len(f)); cnt = np.bincount(comp)
        # drop specks and fully enclosed voids (negative volume)
        ok = np.ones(len(f), bool)
        for c in range(len(cnt)):
            m = comp == c; tri = v[f[m]]; vol = np.einsum('ij,ij->i', tri[:, 0], np.cross(tri[:, 1], tri[:, 2])).sum() / 6
            if cnt[c] < 60 or vol < 0: ok[m] = False
        f = f[ok]; u, inv = np.unique(f, return_inverse=True); v = v[u]; f = inv.reshape(-1, 3)
        # pull marching-cubes vertices onto the exact surface
        for _ in range(2):
            g = S.grad(name, v, 3e-4); d = S.value(name, v); l2 = np.maximum((g * g).sum(1), .25); v = v - np.clip(d / l2, -h, h)[:, None] * g
        c = v[f].mean(1); nn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-14)
        if name in CULL: f = f[~CULL[name](c, nn)]; u, inv = np.unique(f, return_inverse=True); v = v[u]; f = inv.reshape(-1, 3)
        lv, lf = v.astype('f4'), f.astype('i4')
        if len(lf) > 260000: lv, lf = fs.simplify(lv, lf, target_count=200000, agg=1)
        lv, lf = blender_decimate(lv, lf, tris)
        tm = trimesh.Trimesh(lv, lf, process=True); tm.update_faces(tm.nondegenerate_faces()); lv, lf = np.asarray(tm.vertices), np.asarray(tm.faces)
        at = xatlas.Atlas(); at.add_mesh(lv.astype('f4'), lf.astype('u4')); co = xatlas.ChartOptions(); co.max_cost = charts; co.max_iterations = 3; po = xatlas.PackOptions(); po.padding = 2; po.resolution = 1024
        at.generate(co, po); vm, idx, uv = at[0]
        A3 = np.linalg.norm(np.cross(lv[lf[:, 1]] - lv[lf[:, 0]], lv[lf[:, 2]] - lv[lf[:, 0]]), axis=1).sum()
        q = uv[idx]; e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; A2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
        V = lv[vm]; g = S.grad(name, V, smooth_e); fn = np.zeros_like(lv); cr = np.cross(lv[lf[:, 1]] - lv[lf[:, 0]], lv[lf[:, 2]] - lv[lf[:, 0]])
        for k in range(3): np.add.at(fn, lf[:, k], cr)
        fn = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12); fn = fn[vm]; gn = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        n = np.where(((gn * fn).sum(1) > .55)[:, None], gn, fn)
        r = dict(v=V, n=n, t=idx.astype('i4'), uv=uv * math.sqrt(A3 / A2), hv=v.astype('f4'), hf=f.astype('i4')); pickle.dump(r, open(pth, 'wb'))
    r = {k: x.copy() for k, x in r.items()}
    w = wfn(r['v'])                                   # weights are evaluated on the left side, then renamed
    if side == '.R':
        for k in ('v', 'n', 'hv'): r[k][:, 0] *= -1
        r['t'] = r['t'][:, ::-1]; r['hf'] = r['hf'][:, ::-1]; w = {b.replace('.L', '.R'): x for b, x in w.items()}
    PARTS.append(dict(name=name + side, kind='sdf', sdf=name, mat=mat or name, side=side, atlas=atlas, dens=dens, per=False, v=r['v'].astype('f4'), n=r['n'].astype('f4'), t=r['t'], uv=r['uv'].astype('f4'),
                      hv=r['hv'], hf=r['hf'], st=np.zeros((len(r['v']), 2), 'f4'), w=w))
    print(f'{name+side:14s} sdf low tris {len(r["t"])} hi {len(r["hf"])}', flush=True)

# ------------------------------------------------------------------ soft goods
ELB = np.array([.466, .070, 1.441]); KNEE = np.array([.089, .001, .532]); HIP = np.array([.089, -.001, .932])
def w_elbow(x): return ss(.418, .514, x)
def w_knee(z): return ss(.605, .462, z)
def w_hip(P):
    ax = np.abs(P[..., 0]); d = -(P[..., 2] - .900) + .30 * (ax - .10) - .10 * np.clip(-P[..., 1], 0, .1); return ss(-.065, .075, d)
def caught(s, w, lo, hi): return lo + (hi - lo) * ss(0., w, np.minimum(s - s[0], s[-1] - s))[:, None]
def noise(shape, cells, rng): return smooth_noise(shape, cells, rng)
SRC = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'astronaut_cloth.py')).read()

def shoulder(side, seed):
    sg = 1 if side == '.L' else -1; ns, nt = 224, 432; b = S.SH
    al = np.radians(np.linspace(152, 52, 400)); prof = [(b[0] + .1085 * math.cos(a), .1085 * math.sin(a)) for a in al] + [(.290, .0815), (.315, .0800), (.332, .0795), (.348, .0785)]
    p = np.array(prof); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); s = np.linspace(0, d[-1], ns)
    x, r = np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1]); r = np.convolve(np.pad(r, 6, 'edge'), np.ones(13) / 13, 'valid')
    hoops = np.array([.082, .116, .150, .186, .214]); H = sum(bump(s, h, .0035) for h in hoops); scal = np.abs(np.sin(np.pi * np.interp(s, np.concatenate([[0], hoops, [s[-1]]]), np.arange(len(hoops) + 2))))
    r2 = r + .0052 * scal**.7 * ss(.05, .08, s) - .0015 * H
    t = -np.arange(nt) / nt * 2 * np.pi - np.pi / 2
    f = lambda R: np.stack([np.repeat(x[:, None], nt, 1), b[1] + R[:, None] * np.cos(t), b[2] + R[:, None] * np.sin(t)], -1)
    B = f(r2); rng = np.random.default_rng(seed)
    def go():
        exs = .075 * (1 + .6 * noise((ns, nt), (6, 6), rng)); ext = .075 * (1 + .5 * noise((ns, nt), (6, 6), rng)) * (1 - .8 * np.clip(H, 0, 1))[:, None]
        pin = np.zeros((ns, nt), bool)
        for h in hoops: pin[np.abs(s - h).argmin()] = True
        return garment(B, True, exs, ext, pin, .004, .011, press=1.6e-6, kb=(.03, .06, .12), seed=seed)
    X = cached('shoulder' + side, SRC + str((prof[::40], hoops, seed, 1)), go); L = f(r + .0035)
    X = X.copy(); fin(X, sg)
    rows = np.unique(np.concatenate([np.linspace(0, ns - 1, 17)])); L[..., 0] *= 1
    add_grid('shoulder', X[:, ::sg], True, rows, np.linspace(0, nt, 33), rigid('DEF-upper_arm' + side), 'soft', 1.15, 'cloth', side, extra=dict(garment='shoulder', s=s.astype('f4'), hoops=hoops))
def fin(X, sg): X[..., 0] *= sg

def sleeve(side, seed):
    sg = 1 if side == '.L' else -1; ns, nt = 296, 376; x = np.linspace(.347, .716, ns); t = -np.arange(nt) / nt * 2 * np.pi - np.pi / 2
    r = np.array([knots(float(v), np.array([.347, .38, .425, .466, .51, .57, .65, .716]), np.array([.0785, .0790, .0755, .0735, .0735, .0720, .0635, .0545])) for v in x])
    hoops = np.array([.409, .4325, .456, .479, .5025, .526]); edges = np.concatenate([[.347], hoops, [.716]])
    H = sum(bump(x, h, .0030) for h in hoops); inz = (x > hoops[0]) & (x < hoops[-1]); ph = np.interp(x, hoops, np.arange(len(hoops)))
    r2 = r + np.where(inz, .0058 * np.abs(np.sin(np.pi * ph))**.65, 0) - .0022 * H
    f = lambda R: np.stack([np.repeat(x[:, None], nt, 1), .066 + R[:, None] * np.cos(t), 1.441 + R[:, None] * np.sin(t) * .97], -1)
    B = f(r2); w = w_elbow(x)[:, None]; ang = -math.radians(38); posed = flex(B, w, ELB, (0, 0, 1), ang)
    def go():
        rng = np.random.default_rng(seed); soft = ss(.53, .57, x) * ss(.716, .66, x) + ss(.36, .375, x) * ss(.41, .39, x)
        exs = (.075 + .045 * soft)[:, None] * (1 + .7 * noise((ns, nt), (5, 4), rng)); ext = (.07 * (1 - .75 * np.clip(H, 0, 1)))[:, None] * (1 + .6 * noise((ns, nt), (5, 4), rng))
        pin = np.zeros((ns, nt), bool)
        return garment(B, True, exs, ext, pin, .0045, caught(x, .025, .0025, .0125) * np.ones((1, nt)), press=1.4e-6, kb=(.025, .06, .13), seed=seed, posed=posed, its=(600, 300, 130))
    X = flex(cached('sleeve' + side, SRC + str((r[::30].tolist(), hoops, seed, 3)), go), w, ELB, (0, 0, 1), ang, True)
    X = X.copy(); fin(X, sg)
    xs = np.concatenate([np.linspace(.347, .405, 5), np.linspace(.418, .518, 13), np.linspace(.534, .716, 10)]); rows = np.interp(xs, x, np.arange(ns))
    fa, up = 'DEF-forearm' + side, 'DEF-upper_arm' + side
    def wt(P): q = w_elbow(np.abs(P[:, 0])); return {up: 1 - q, fa: q}
    add_grid('sleeve', X[:, ::sg], True, rows, np.linspace(0, nt, 29), wt, 'soft', 1.1, 'cloth', side, extra=dict(garment='sleeve', s=x.astype('f4'), hoops=hoops))

def waist():
    ns, nt = 110, 900; z = np.linspace(1.128, 1.008, ns); t = np.arange(nt) / nt * 2 * np.pi + np.pi / 2
    q = ss(1.128, 1.008, z); a = .158 + (.176 - .158) * q; yf = .134 + .012 * q; yb = .118 + .020 * q
    c, s = np.cos(t), np.sin(t); n = 2.45; k = (np.abs(c)**n + np.abs(s)**n)**(-1 / n); X0 = np.zeros((ns, nt, 3))
    hoops = np.array([1.108, 1.083, 1.058, 1.033]); ph = np.interp(-z, np.concatenate([[-1.128], -hoops, [-1.008]]), np.arange(6)); sc = .010 * np.abs(np.sin(np.pi * ph))**.7 - .004
    X0[..., 0] = (a[:, None] + sc[:, None]) * c * k; X0[..., 1] = -.006 + np.where(s < 0, (yf[:, None] + sc[:, None]) * s * k, (yb[:, None] + sc[:, None]) * s * k); X0[..., 2] = z[:, None]
    X0 = X0[:, ::-1] if (normals(X0, True) * (X0 - [0, 0, 1.07])).sum() < 0 else X0
    def go():
        rng = np.random.default_rng(9); H = sum(bump(z, h, .003) for h in hoops); pin = np.zeros((ns, nt), bool)
        for h in hoops: pin[np.abs(z - h).argmin()] = True
        return garment(X0, True, .08 * (1 + .5 * noise((ns, nt), (3, 14), rng)), .07 * (1 - .8 * np.clip(H, 0, 1))[:, None] * (1 + .5 * noise((ns, nt), (3, 14), rng)), pin, .004, .011, press=1.4e-6, kb=(.03, .06, .13), seed=9, its=(400, 220, 110))
    X = cached('waist', SRC + str((hoops, 3, X0[::20, ::90].round(4).tolist())), go)
    def wt(P):
        h = ss(1.025, 1.125, P[:, 2]); top = ss(.62, 1., h); bot = ss(.38, 0., h); mid = 1 - top - bot; return {'DEF-hips': bot, 'DEF-spine.001': mid * .55, 'DEF-spine.002': mid * .45, 'DEF-spine.003': top}
    add_grid('waist', X, True, np.linspace(0, ns - 1, 13), np.linspace(0, nt, 45), wt, 'soft', 1., 'cloth', extra=dict(garment='waist', s=z.astype('f4'), hoops=hoops))

# trousers: pelvis + thigh implicit, sliced into rows
PZ = np.array([.80, .86, .90, .95, 1.00, 1.03]); PA = np.array([.150, .176, .186, .187, .181, .176]); PF = np.array([.105, .122, .130, .137, .142, .146]); PB = np.array([.120, .142, .152, .152, .146, .142])
@njit(fastmath=True, cache=True)
def trouser_f(x, y, z):
    a, f, b = knots(z, PZ, PA), knots(z, PZ, PF), knots(z, PZ, PB); y0 = -.004
    d = superell(x, y - y0, a, (f + y0) if y < y0 else (b - y0), 2.4) + max(.862 - z, 0.) * 1.1
    t = min(max((z - .70) / .2, 0.), 1.); ax = abs(x); cx = .0985 + .004 * t; hw = .0885 + .005 * t; hd = .0955 + .013 * t; cy = -.002 + .008 * t
    l = superell(ax - cx, y - cy, hw, hd, 2.15) + max(z - .94, 0.) * 1.5
    return smin(d, l, .055)
RT = .17        # tilt of the thigh ring
def ring_z(z0, x, k): return z0 + k * RT * (np.abs(x) - .0985)
def trousers():
    ns, nt = 268, 420; zs = np.linspace(1.030, .700, ns); cx0 = .072; Xs = np.zeros((ns, nt, 3))
    ths = np.linspace(-np.pi, np.pi, 721)
    for i, z0 in enumerate(zs):
        k = ss(.86, .70, z0)
        def surf(phi):
            lo, hi = 0., .20; cp, sp = math.cos(phi), math.sin(phi)
            for _ in range(26):
                m = (lo + hi) / 2; x, y = cx0 + m * cp, m * sp; q = trouser_f(x, y, z0 + k * RT * (x - .0985)) if x > 0 else 1.
                if q < 0: lo = m
                else: hi = m
            return cx0 + lo * cp, lo * sp
        # front: phi from -pi (inner) counter-clockwise through -pi/2 (front, y<0), 0 (outside), pi/2 (back), pi (inner)
        P = np.array([surf(p) for p in ths]); on = P[:, 0] > 1e-4
        j = np.where(on)[0]; Q = P[j[0]:j[-1] + 1]
        def seam(sign):     # y of the surface on the x=0 plane
            if trouser_f(0., 0., z0) > 0: return None
            lo, hi = 0., .2
            for _ in range(26):
                m = (lo + hi) / 2
                if trouser_f(0., sign * m, z0) < 0: lo = m
                else: hi = m
            return lo * sign
        a, b = seam(-1), seam(1)
        if a is not None: Q = np.concatenate([[[0, a]], Q, [[0, b]]])
        else: m = (Q[0] + Q[-1]) / 2; Q = np.concatenate([[m], Q[1:-1], [m]])
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); u = np.linspace(0, d[-1], nt)
        Xs[i, :, 0] = np.interp(u, d, Q[:, 0]); Xs[i, :, 1] = np.interp(u, d, Q[:, 1]); Xs[i, :, 2] = z0 + k * RT * (Xs[i, :, 0] - .0985)
    from scipy.ndimage import gaussian_filter1d
    Xs = gaussian_filter1d(Xs, 2.5, axis=0, mode='nearest'); up = np.array([trouser_f(0., 0., z) < 0 for z in zs]); Xs[up][:, [0, -1], 0] = 0
    split = int(np.where(up)[0].max())
    # rows evenly spaced by mean arc length
    if (normals(Xs, False) * (Xs - [.07, 0, .87])).sum() < 0: Xs = Xs[:, ::-1]
    for side, seed in (('.L', 21), ('.R', 22)):
        sg = 1 if side == '.L' else -1; w = w_hip(Xs); ang = -math.radians(20)
        def go():
            rng = np.random.default_rng(seed); s = (1.03 - zs); lowr = ss(.12, .20, s)[:, None]
            exs = (.055 + .05 * lowr) * (1 + .7 * smooth_noise((ns, nt), (6, 5), rng, False)); ext = .055 * (1 + .6 * smooth_noise((ns, nt), (6, 5), rng, False))
            return garment(Xs, False, exs, ext, np.zeros((ns, nt), bool), .005, caught(1.03 - zs, .040, .0025, .015) * np.ones((1, nt)), press=1.4e-6, kb=(.025, .06, .12), seed=seed, posed=flex(Xs, w, HIP, (1, 0, 0), -ang), its=(600, 300, 130))
        X = flex(cached('trousers' + side, SRC + str((seed, 6, Xs[::40, ::60].round(4).tolist())), go), w, HIP, (1, 0, 0), -ang, True); X = X.copy(); fin(X, sg)
        o = '.R' if side == '.L' else '.L'
        def wt(P, side=side, o=o):
            q = w_hip(P); m = .5 + .5 * ss(0, .045, np.abs(P[:, 0])); m = np.where(P[:, 2] < .835, 1., m); return {'DEF-hips': 1 - q, 'DEF-thigh' + side: q * m, 'DEF-thigh' + o: q * (1 - m)}
        rows = np.unique(np.concatenate([np.linspace(0, split - 12, 12), np.linspace(split - 6, split + 6, 4), np.linspace(split + 14, ns - 1, 9)]).round())
        add_grid('trousers', X[:, ::sg], False, rows, np.linspace(0, nt - 1, 29), wt, 'soft', 1., 'cloth', side, extra=dict(garment='trousers', s=zs.astype('f4'), hoops=np.array([]), split=split))

def leg(side, seed):
    sg = 1 if side == '.L' else -1; ns, nt = 380, 440; z = np.linspace(.703, .235, ns); t = np.arange(nt) / nt * 2 * np.pi + np.pi     # seam on the inside
    Z = np.array([.235, .27, .35, .43, .49, .532, .58, .64, .703]); K = lambda v: np.array([knots(float(q), Z, np.array(v)) for q in z])
    hw, hd = K([.0660, .0680, .0745, .0800, .0800, .0805, .0820, .0850, .0885]), K([.0670, .0700, .0790, .0840, .0850, .0870, .0890, .0920, .0955])
    cx, cy = K([.0905, .0910, .0920, .0930, .0935, .0940, .0950, .0970, .0985]), K([.0270, .0240, .0170, .0110, .0050, .0010, .0000, -.0010, -.0020])
    hoops = np.array([.610, .583, .556, .529, .502, .475, .448]); inz = (z < hoops[0]) & (z > hoops[-1]); ph = np.interp(-z, -hoops, np.arange(len(hoops))); H = sum(bump(z, h, .0034) for h in hoops)
    dr = np.where(inz, .0068 * np.abs(np.sin(np.pi * ph))**.65, 0) - .0024 * H
    k = ss(.62, .703, z); c, s = np.cos(t), np.sin(t); B = np.zeros((ns, nt, 3))
    B[..., 0] = cx[:, None] + (hw + dr)[:, None] * c; B[..., 1] = cy[:, None] + (hd + dr)[:, None] * s; B[..., 2] = z[:, None] + (k[:, None]) * RT * (B[..., 0] - .0985)
    if (normals(B, True) * (B - np.stack([cx, cy, z], -1)[:, None])).sum() < 0: B = B[:, ::-1]
    w = w_knee(z)[:, None]; ang = math.radians(-34)
    def go():
        rng = np.random.default_rng(seed); low = (ss(.44, .40, z) * ss(.24, .29, z) + ss(.62, .64, z) * ss(.70, .68, z))[:, None]
        exs = (.075 + .085 * low) * (1 + .7 * noise((ns, nt), (6, 4), rng)); ext = (.065 * (1 - .75 * np.clip(H, 0, 1)))[:, None] * (1 + .6 * noise((ns, nt), (6, 4), rng))
        return garment(B, True, exs, ext, np.zeros((ns, nt), bool), .005, caught(-z, .030, .0025, .0145) * np.ones((1, nt)), press=1.5e-6, kb=(.025, .06, .13), seed=seed, posed=flex(B, w, KNEE, (1, 0, 0), ang), its=(600, 300, 130))
    X = flex(cached('leg' + side, SRC + str((seed, 7, B[::40, ::60].round(4).tolist())), go), w, KNEE, (1, 0, 0), ang, True).copy(); fin(X, sg)
    zz = np.concatenate([np.linspace(.703, .625, 6), np.linspace(.605, .455, 17), np.linspace(.435, .235, 11)]); rows = np.interp(-zz, -z, np.arange(ns))
    def wt(P): q = w_knee(P[:, 2]); return {'DEF-thigh' + side: 1 - q, 'DEF-shin' + side: q}
    add_grid('leg', X[:, ::sg], True, rows, np.linspace(0, nt, 31), wt, 'soft', 1., 'cloth', side, extra=dict(garment='leg', s=z.astype('f4'), hoops=hoops))

def hose(side):
    from scipy.interpolate import CubicSpline
    sg = 1 if side == '.L' else -1; P = np.array([[.196, .196, 1.142], [.2125, .188, 1.136], [.2205, .150, 1.128], [.2160, .060, 1.150], [.2110, -.020, 1.175], [.198, -.095, 1.200], [.172, -.152, 1.217], [.143, -.182, 1.226], [.121, -.176, 1.2325]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); L = d[-1]; ns, nt = 900, 64; u = np.linspace(0, L, ns); C = CubicSpline(d, P)(u); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    U = np.zeros_like(C); a = np.array([0, 0, 1.])
    for i in range(ns): a = a - T[i] * (a @ T[i]); a /= np.linalg.norm(a); U[i] = a
    V = np.cross(T, U); t = -np.arange(nt) / nt * 2 * np.pi; r = .0122 + .0011 * np.abs(np.sin(np.pi * u / .0062))**.8; r[u < .018] = .0150; r[u > L - .020] = .0150
    X = C[:, None] + r[:, None, None] * (np.cos(t)[None, :, None] * U[:, None] + np.sin(t)[None, :, None] * V[:, None]); X[..., 0] *= sg
    if sg < 0: X = X[:, ::-1]
    N = normals(X, True); 
    if ((X - (C * [sg, 1, 1])[:, None]) * N).sum() < 0: X = X[:, ::-1]
    sm = C[:, None] + .0130 * (np.cos(t)[None, :, None] * U[:, None] + np.sin(t)[None, :, None] * V[:, None]); sm[..., 0] *= sg
    if ((sm - (C * [sg, 1, 1])[:, None]) * normals(sm, True)).sum() < 0: sm = sm[:, ::-1]
    add_grid('hose', X, True, np.linspace(0, ns - 1, 27), np.linspace(0, nt, 11), rigid('DEF-spine.003'), 'hard', .9, 'hose', side, 'ring', lowX=sm)

# ------------------------------------------------------------------ weights of sculpted soft parts
def w_boot(P):
    y, z = P[:, 1], P[:, 2]; sh = ss(.10, .205, z) * ss(-.10, -.02, y); toe = ss(-.075, -.150, y) * (1 - sh)
    return {'DEF-shin.L': sh, 'DEF-toe.L': toe, 'DEF-foot.L': 1 - sh - toe}
def w_glove(P):
    names = ['index', 'middle', 'ring', 'pinky']; n = len(P); W = {'DEF-hand.L': np.zeros(n)}
    best = np.full(n, 9.); own = np.full(n, -1)
    J = [np.array(S.F0[i]) for i in range(4)] + [np.array(S.TH)]
    for i, c in enumerate(J):
        for k in range(3):
            a, b = c[k], c[k + 1]; u = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); d = np.linalg.norm(P - a - u[:, None] * (b - a), axis=1); d = d + (0 if i < 4 else .004); m = d < best; best[m] = d[m]; own[m] = i
    # real joint positions (UAL rig, left hand)
    R = {'index': [.859, .900, .934], 'middle': [.861, .903, .937], 'ring': [.858, .897, .928], 'pinky': [.847, .887, .914]}
    for i, nm in enumerate(names):
        m = own == i; x = P[:, 0]; j = R[nm]; w1 = ss(j[0] - .013, j[0] + .009, x) * m; w2 = ss(j[1] - .009, j[1] + .009, x); w3 = ss(j[2] - .008, j[2] + .008, x)
        W[f'DEF-f_{nm}.01.L'] = w1 * (1 - w2); W[f'DEF-f_{nm}.02.L'] = w1 * w2 * (1 - w3); W[f'DEF-f_{nm}.03.L'] = w1 * w2 * w3
    a = np.array([.766, .032, 1.418]); ax = np.array([.034, -.018, -.019]); ax /= np.linalg.norm(ax); t = (P - a) @ ax; m = own == 4; L1, L2 = .043, .043 + .049
    w1 = ss(-.004, .030, t) * m; w2 = ss(L1 - .009, L1 + .009, t); w3 = ss(L2 - .009, L2 + .009, t)
    W['DEF-thumb.01.L'] = w1 * (1 - w2); W['DEF-thumb.02.L'] = w1 * w2 * (1 - w3); W['DEF-thumb.03.L'] = w1 * w2 * w3
    W['DEF-hand.L'] = 1 - sum(v for k, v in W.items() if k != 'DEF-hand.L')
    return W
def w_antenna(P): return {'DEF-spine.003': np.ones(len(P))}

if __name__ == '__main__':
    T0 = time.time(); T3 = rigid('DEF-spine.003')
    for sd, k in (('.L', 0), ('.R', 1)): shoulder(sd, 11 + k); sleeve(sd, 5 + k); leg(sd, 31 + k)
    trousers(); waist()
    add_sdf('hut', 3600, T3, 'hard', dens=1.); add_sdf('pack', 7600, T3, 'hard', dens=1.35); add_sdf('antenna', 460, T3, 'hard'); add_sdf('helmet', 4600, T3, 'hard', dens=1.2)
    add_sdf('chest', 2600, T3, 'hard', dens=1.15); add_sdf('waistring', 900, T3, 'hard'); add_sdf('belt', 1500, rigid('DEF-hips'), 'hard'); add_sdf('pouch', 1500, rigid('DEF-hips'), 'soft', h=.0015)
    add_sdf('wrist', 1000, rigid('DEF-forearm.L'), 'hard', dens=1.2, side='.L'); add_sdf('head', 2200, rigid('DEF-head'), 'none', h=.0015); add_sdf('hliner', 500, T3, 'none')
    for sd in ('.L', '.R'):
        add_sdf('boot', 3400, w_boot, 'soft', sd, h=.0012); add_sdf('glove', 4600, w_glove, 'soft', sd, h=.0009, dens=1.35)
        add_sdf('knee', 420, lambda P: {'DEF-thigh.L': np.full(len(P), .5), 'DEF-shin.L': np.full(len(P), .5)}, 'hard', sd); add_sdf('shin', 380, rigid('DEF-shin.L'), 'hard', sd)
        g = 1 if sd == '.L' else -1; hose(sd)
        ua, fa, th = 'DEF-upper_arm' + sd, 'DEF-forearm' + sd, 'DEF-thigh' + sd
        ringp = lambda r, w, t: [(-w, r - .006), (-w, r + t * .55), (-w * .62, r + t * .60), (-w * .55, r + t), (-w * .10, r + t), (-w * .06, r + t * .72), (w * .06, r + t * .72), (w * .10, r + t), (w * .55, r + t), (w * .62, r + t * .60), (w, r + t * .55), (w, r - .006)]
        lathe('bicep', ringp(.0830, .0135, .0080), (g * .348, .066, 1.441), (g, 0, 0), rigid(ua), side=sd, seg=44)
        lathe('wristring', [(-.017, .048), (-.017, .0565), (-.013, .0600), (-.0035, .0600), (-.0025, .0575), (.0005, .0575), (.0015, .0610), (.0105, .0610), (.0125, .0590), (.0125, .046)], (g * .716, .066, 1.441), (g, 0, 0), rigid(fa), side=sd, seg=40)
        n = np.array([-RT * g, 0, 1]); lathe('thigh', ringp(.0965, .0130, .0085), (g * .0985, -.002, .700), n, rigid(th), side=sd, seg=48, ell=(1.05, .985), up=(0, -1, 0))
        a = np.array(S.SCYE) * [g, 1, 1]; c = np.array(S.SH) * [g, 1, 1] + a * S.SCYE_OFF
        lathe('scye', [(-.012, .1085), (-.004, .1060), (.001, .1055), (.006, .1075), (.0085, .1125), (.0085, .1205), (.005, .1245), (-.002, .1255), (-.009, .1250), (-.014, .1225)], c, a, T3, side=sd, seg=56)
    nk = np.array([0, -.13, 1.]); lathe('neck', [(-.016, .150), (-.016, .1615), (-.011, .1660), (-.004, .1665), (-.002, .1635), (.001, .1635), (.003, .1665), (.011, .1660), (.015, .1625), (.015, .1500), (.011, .1475)], (0, -.016, 1.584), nk, T3, seg=64)
    lathe('liner', [(.010, .150), (.004, .125), (-.006, .085), (-.010, .02)], (0, -.016, 1.584), nk, T3, 'none', mat='liner', seg=40)
    # glass
    z = np.concatenate([S.HC[2] + S.HR * np.sin(np.linspace(np.pi / 2 - .002, -.088, 60)), np.linspace(S.HC[2] - .02, 1.590, 24)]); R = np.array([S.bubble_r(float(q)) for q in z]); t = np.arange(360) / 360 * 2 * np.pi
    X = np.stack([R[:, None] * np.cos(t), S.HC[1] + R[:, None] * np.sin(t), np.repeat(z[:, None], 360, 1)], -1)
    if (normals(X, True)[5:] * (X[5:] - np.array(S.HC))).sum() < 0: X = X[:, ::-1]
    add_grid('visor', X, True, np.linspace(0, len(z) - 1, 22), np.linspace(0, 360, 41), T3, 'none', mat='visor', kind='ring')
    pickle.dump(PARTS, open(f'{W}/parts.pkl', 'wb'))
    print('low tris', sum(len(p['t']) for p in PARTS), 'time', round(time.time() - T0))
