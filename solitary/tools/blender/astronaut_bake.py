"""UV packing, texel rasteriser and Cycles vertex AO.  python3 astronaut_bake.py <workdir> [res]   -> bake_<atlas>.npz, packed.pkl"""
import sys, os, pickle, time, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import astronaut_sdf as S
from astronaut_cloth import normals
from numba import njit, prange
W = sys.argv[1]; RES = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
PAD = max(3, RES // 512)

def pack(parts, atlas):
    """xatlas packs whole charts at one texel density (times each part's own weight)."""
    import xatlas
    sel = [p for p in parts if p['atlas'] == atlas]; at = xatlas.Atlas()
    for p in sel: at.add_uv_mesh((p['uv'] * p['dens']).astype('f4'), p['t'].astype('u4'))
    lo, hi = 100., 4000.; best = None
    co = xatlas.ChartOptions(); co.use_input_mesh_uvs = True
    for _ in range(11):
        m = (lo + hi) / 2; a2 = xatlas.Atlas()
        for p in sel: a2.add_uv_mesh((p['uv'] * p['dens']).astype('f4'), p['t'].astype('u4'))
        po = xatlas.PackOptions(); po.texels_per_unit = m; po.padding = PAD; po.resolution = RES; po.bruteForce = False; po.rotate_charts_to_axis = False; po.rotate_charts = True
        a2.generate(co, po)
        if a2.atlas_count == 1 and a2.width <= RES and a2.height <= RES: lo = m; best = a2
        else: hi = m
    print(atlas, 'texels/m', round(lo), 'size', best.width, best.height, 'util', best.utilization, flush=True)
    for i, p in enumerate(sel):
        vm, idx, uv = best[i]; q = uv * [best.width, best.height] / RES
        for k in ('v', 'n', 'st'): p[k] = p[k][vm]
        p['w'] = {b: x[vm] for b, x in p['w'].items()}; p['uvm'] = p['uv'][vm]; p['uv'] = q.astype('f4'); p['t'] = idx.astype('i4')
    return lo

@njit(cache=True)
def raster(uv, tri, R, off, TI, BA):
    for f in range(len(tri)):
        a, b, c = tri[f]; x0, y0, x1, y1, x2, y2 = uv[a, 0] * R, uv[a, 1] * R, uv[b, 0] * R, uv[b, 1] * R, uv[c, 0] * R, uv[c, 1] * R
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-12: continue
        xa, xb = int(max(math.floor(min(x0, x1, x2) - 1), 0)), int(min(math.ceil(max(x0, x1, x2) + 1), R - 1)); ya, yb = int(max(math.floor(min(y0, y1, y2) - 1), 0)), int(min(math.ceil(max(y0, y1, y2) + 1), R - 1))
        for y in range(ya, yb + 1):
            for x in range(xa, xb + 1):
                px, py = x + .5, y + .5
                w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / d; w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / d; w0 = 1 - w1 - w2
                e = min(w0, min(w1, w2))
                if e >= -1e-7 or (TI[y, x] < 0 and e > -.0):
                    TI[y, x] = f + off; BA[y, x, 0] = w0; BA[y, x, 1] = w1; BA[y, x, 2] = w2

def bake_ao(parts, spp):
    """One joined high-poly object, AO baked to its vertices by Cycles."""
    import bpy, fast_simplification as fs
    bpy.ops.wm.read_factory_settings(use_empty=True); VV, FF, rng, o = [], [], [], 0
    for p in parts:
        if p['mat'] in ('visor',): continue
        if p['kind'] == 'sdf':
            v, f = p['hv'], p['hf']
            if len(f) > 260000: v, f = fs.simplify(v, f, target_count=220000, agg=1)
            v, f = np.asarray(v), np.asarray(f); n = S.grad(p['sdf'], v * ([-1, 1, 1] if p['side'] == '.R' else [1, 1, 1]), 1e-3)
        else:
            X = p['hi']; a, b = (2, 2) if p['kind'] == 'grid' else (3, 6)
            if p['per']: Y = X[::a, ::b]; i = np.arange(Y.shape[0] * Y.shape[1]).reshape(Y.shape[:2]); j = np.roll(i, -1, 1); q = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
            else: Y = X[::a, ::b]; i = np.arange(Y.shape[0] * Y.shape[1]).reshape(Y.shape[:2]); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
            v = Y.reshape(-1, 3); f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
            nn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); N = normals(X, p['per'])[::a, ::b].reshape(-1, 3)
            if (nn * N[f[:, 0]]).sum() < 0: f = f[:, ::-1]
        rng.append((p['name'], o, o + len(v))); VV.append(v); FF.append(f + o); o += len(v)
    v, f = np.concatenate(VV).astype('f4'), np.concatenate(FF).astype('i4'); print('ao mesh', len(v), len(f), flush=True)
    me = bpy.data.meshes.new('ao'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f))
    me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype='i4')); me.polygons.foreach_set('loop_total', np.full(len(f), 3, 'i4')); me.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); me.update()
    ob = bpy.data.objects.new('ao', me); bpy.context.collection.objects.link(ob); me.materials.append(bpy.data.materials.new('m')); ca = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = ca
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .22
    bpy.context.view_layer.objects.active = ob; ob.select_set(True); sc.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO')
    c = np.zeros(len(v) * 4, 'f4'); ca.data.foreach_get('color', c); ao = c.reshape(-1, 4)[:, 0]
    # one relaxation pass over the mesh to kill sampling noise
    for _ in range(2):
        s = ao.copy(); k = np.ones(len(v)); 
        for i, j in ((0, 1), (1, 2), (2, 0)): np.add.at(s, f[:, i], ao[f[:, j]]); np.add.at(k, f[:, i], 1)
        ao = s / k
    return {n: (v[a:b], ao[a:b]) for n, a, b in rng}

def voxel_ao(parts, h=.0042):
    """fast alternative: distance field of every high surface, sampled outward along the normal."""
    from scipy.ndimage import distance_transform_edt
    pts = [(p['hv'] if p['kind'] == 'sdf' else p['hi'].reshape(-1, 3)) for p in parts if p['mat'] != 'visor']; lo = np.min([q.min(0) for q in pts], 0) - .10; hi = np.max([q.max(0) for q in pts], 0) + .10
    G = np.ones(np.ceil((hi - lo) / h).astype(int) + 1, bool)
    for q in pts: i = np.round((q - lo) / h).astype(int); G[i[:, 0], i[:, 1], i[:, 2]] = False
    D = (distance_transform_edt(G) * h).astype('f4'); print('voxel ao grid', D.shape, flush=True); return D, lo, h
def sample_ao(F, P, N):
    from scipy.ndimage import map_coordinates
    D, lo, h = F; o = np.zeros(len(P), 'f4'); W_ = 0.
    # several cone directions around the normal
    up = np.where(np.abs(N[:, 2:]) < .9, np.array([[0, 0, 1.]]), np.array([[1., 0, 0]])); U = np.cross(up, N); U /= np.linalg.norm(U, axis=1, keepdims=True); V = np.cross(N, U)
    for k in range(7):
        a = k * 2 * np.pi / 6; d = N if k == 6 else N * .62 + (U * math.cos(a) + V * math.sin(a)) * .785; w = 1.0 if k == 6 else .62; vis = np.ones(len(P), 'f4'); t = .007
        while t < .20:
            q = map_coordinates(D, ((P + d * t - lo) / h).T, order=1, mode='nearest'); vis = np.minimum(vis, np.clip(q / (t * .55) * 1.05, 0, 1) + max(0, (t - .07) / .13)**1.5 ); t *= 1.42
        o += w * vis; W_ += w
    return np.clip(o / W_, 0, 1)

def main():
    T = time.time(); parts = pickle.load(open(f'{W}/parts.pkl', 'rb'))
    dens = {a: pack(parts, a) for a in ('soft', 'hard')}
    AO = voxel_ao(parts) if '--cycles' not in sys.argv else bake_ao(parts, 48)
    print('ao', round(time.time() - T), flush=True)
    from scipy.spatial import cKDTree
    for atlas in ('soft', 'hard'):
        sel = [p for p in parts if p['atlas'] == atlas]; TI = np.full((RES, RES), -1, 'i4'); BA = np.zeros((RES, RES, 3), 'f4'); off = 0
        for p in sel: p['toff'] = off; raster(p['uv'].astype('f8'), p['t'], RES, off, TI, BA); off += len(p['t'])
        yx = np.argwhere(TI >= 0); ti = TI[TI >= 0]; ba = BA[TI >= 0].astype('f4'); n = len(ti)
        P = np.zeros((n, 3), 'f4'); N = np.zeros((n, 3), 'f4'); ST = np.zeros((n, 2), 'f4'); PI = np.zeros(n, 'i2'); NH = np.zeros((n, 3), 'f4'); PH = np.zeros((n, 3), 'f4'); ao = np.ones(n, 'f4'); cv = np.zeros(n, 'f4')
        T1 = np.zeros((n, 3), 'f4'); B1 = np.zeros((n, 3), 'f4'); RU = np.zeros((n, 3), 'f4'); RV = np.zeros((n, 3), 'f4')
        for k, p in enumerate(sel):
            m = np.where((ti >= p['toff']) & (ti < p['toff'] + len(p['t'])))[0]; t = p['t'][ti[m] - p['toff']]; b = ba[m][..., None]; PI[m] = k
            P[m] = (p['v'][t] * b).sum(1); nn = (p['n'][t] * b).sum(1); nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); N[m] = nn; ST[m] = (p['st'][t] * b).sum(1)
            # tangent frame exactly as three.js derives it from derivatives
            tv, tu = p['v'][p['t']], p['uv'][p['t']] * np.array([1., 1.]); e1, e2 = tv[:, 1] - tv[:, 0], tv[:, 2] - tv[:, 0]; d1, d2 = tu[:, 1] - tu[:, 0], tu[:, 2] - tu[:, 0]
            i = ti[m] - p['toff']; E1, E2, D1, D2 = e1[i], e2[i], d1[i], d2[i]
            sg = np.sign(np.einsum('ij,ij->i', np.cross(E1, E2), nn))[:, None]                 # screen-space orientation
            q1p, q0p = np.cross(E2, nn) * sg, np.cross(nn, E1) * sg
            tt = q1p * D1[:, :1] + q0p * D2[:, :1]; bb = q1p * D1[:, 1:] + q0p * D2[:, 1:]
            sc = 1 / np.sqrt(np.maximum(np.maximum((tt * tt).sum(1), (bb * bb).sum(1)), 1e-30))[:, None]; T1[m] = tt * sc; B1[m] = bb * sc
            # reciprocal basis for height gradients (metres per texel)
            det = D1[:, 0] * D2[:, 1] - D2[:, 0] * D1[:, 1]; det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
            Pu = (E1 * D2[:, 1:] - E2 * D1[:, 1:]) / det / RES; Pv = (E2 * D1[:, :1] - E1 * D2[:, :1]) / det / RES
            c = np.cross(Pu, Pv); l2 = np.maximum((c * c).sum(1, keepdims=True), 1e-24); RU[m] = np.cross(Pv, c) / l2; RV[m] = np.cross(c, Pu) / l2
            if p['kind'] == 'sdf':
                fl = np.array([-1, 1, 1.]) if p['side'] == '.R' else np.ones(3); Q = P[m] * fl
                for _ in range(3): g = S.grad(p['sdf'], Q, 3e-4); d = S.value(p['sdf'], Q); l2 = np.maximum((g * g).sum(1), .3); Q = Q - np.clip(d / l2, -.002, .002)[:, None] * g
                g = S.grad(p['sdf'], Q, 3.5e-4); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9); bad = (g * (nn * fl)).sum(1) < .05; g[bad] = (nn * fl)[bad]
                NH[m] = g * fl; PH[m] = Q * fl; e = .0022; cc = np.zeros(len(m))
                for ax in range(3):
                    for s in (-e, e): dd = np.zeros(3); dd[ax] = s; cc += S.value(p['sdf'], Q + dd)
                cv[m] = cc / 6 / e
            else:
                from scipy.ndimage import map_coordinates
                X = p['hi']; HN = normals(X, p['per']); s, tq = ST[m, 0], ST[m, 1]; w = 6
                pad = (lambda A: np.concatenate([A[:, -w:], A, A[:, :w]], 1)) if p['per'] else (lambda A: np.pad(A, ((0, 0), (w, w)) + ((0, 0),) * (A.ndim - 2), 'edge'))
                if p['name'].startswith('trousers'):
                    lo = np.abs(X[:, 0, 0]) >= 1e-3; HN[~lo, 0, 0] = 0; HN[~lo, -1, 0] = 0; q = HN[lo, 0] + HN[lo, -1]; HN[lo, 0] = q; HN[lo, -1] = q
                f = lambda A: map_coordinates(pad(A), [s, tq + w], order=1, mode='nearest')
                for c in range(3): NH[m, c] = f(HN[..., c]); PH[m, c] = f(X[..., c])
                NH[m] /= np.linalg.norm(NH[m], axis=1, keepdims=True)
                L = np.zeros(X.shape[:2]); from scipy.ndimage import gaussian_filter
                q = X * 1.; blur = np.stack([gaussian_filter(q[..., c], 5, mode=('nearest', 'wrap' if p['per'] else 'nearest')) for c in range(3)], -1); cv[m] = f(((X - blur) * HN).sum(2)) / .002
            if isinstance(AO, tuple): ao[m] = sample_ao(AO, PH[m], NH[m])
            elif p['name'] in AO:
                kv, ka = AO[p['name']]; dd, ii = cKDTree(kv).query(PH[m], k=4, workers=2); w = 1 / (dd + 5e-4)**2; ao[m] = (ka[ii] * w).sum(1) / w.sum(1)
        np.savez(f'{W}/bake_{atlas}.npz', yx=yx.astype('i2'), P=P, N=N, NH=NH, PH=PH, ST=ST, PI=PI, ao=ao, cv=cv, T=T1, B=B1, RU=RU, RV=RV, names=np.array([p['name'] for p in sel]), res=RES, dens=dens[atlas])
        print(atlas, n, 'texels', round(n / RES**2, 3), round(time.time() - T), flush=True)
    for p in parts:
        for k in ('hv', 'hf'): p.pop(k, None)
    pickle.dump(parts, open(f'{W}/packed.pkl', 'wb'))
if __name__ == '__main__': main()
