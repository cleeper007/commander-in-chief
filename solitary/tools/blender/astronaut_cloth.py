"""Pressure-garment cloth solver: position based, multiresolution, run on (rows, columns) grids so UVs come for free.
Fabric is cut longer and wider than the pressure bladder underneath, sewn to hoops, inflated, and left to buckle."""
import numpy as np
from numba import njit, prange
from astronaut_sdf import HZ, HA, HF, HB, SH, knots, superell, smin
import math

def smooth_noise(shape, cells, rng, periodic=True):
    from scipy.ndimage import zoom, map_coordinates
    a = rng.standard_normal((cells[0] + 3, cells[1]))
    s = np.linspace(0, cells[0], shape[0]) + 1; t = np.linspace(0, cells[1], shape[1], endpoint=False)
    A = np.concatenate([a, a[:, :4]], 1) if periodic else np.concatenate([a, a[:, -4:]], 1)
    S, T = np.meshgrid(s, t, indexing='ij'); return map_coordinates(A, [S, T + 0.0], order=3, mode='grid-wrap' if False else 'nearest')

def normals(X, per):
    if per: dt = np.roll(X, -1, 1) - np.roll(X, 1, 1)
    else: dt = np.gradient(X, axis=1)
    ds = np.gradient(X, axis=0); n = np.cross(ds, dt); return n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-12)

@njit(fastmath=True, cache=True)
def solve(X, B, N, Ls, Lt, Ld, per, pin, dmin, dmax, press, kb, ksh, it, damp, seed):
    ns, nt = X.shape[0], X.shape[1]; V = np.zeros_like(X); P = X.copy()
    def_c = 0
    for k in range(it):
        # pressure + inertia
        for i in range(ns):
            for j in range(nt):
                if pin[i, j]: continue
                jp = (j + 1) % nt if per else min(j + 1, nt - 1); jm = (j - 1) % nt if per else max(j - 1, 0)
                ip, im = min(i + 1, ns - 1), max(i - 1, 0)
                ax, ay, az = X[ip, j, 0] - X[im, j, 0], X[ip, j, 1] - X[im, j, 1], X[ip, j, 2] - X[im, j, 2]
                bx, by, bz = X[i, jp, 0] - X[i, jm, 0], X[i, jp, 1] - X[i, jm, 1], X[i, jp, 2] - X[i, jm, 2]
                nx, ny, nz = ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx
                l = (nx * nx + ny * ny + nz * nz)**.5 + 1e-12
                for c, q in ((0, nx), (1, ny), (2, nz)):
                    V[i, j, c] = (V[i, j, c]) * damp + press[i, j] * q / l
                    P[i, j, c] = X[i, j, c]; X[i, j, c] += V[i, j, c]
        # constraints (Gauss-Seidel, alternating sweep direction)
        for sweep in range(3):
            fw = (k + sweep) % 2 == 0
            for ii in range(ns):
                i = ii if fw else ns - 1 - ii
                for jj in range(nt):
                    j = jj if fw else nt - 1 - jj
                    for t in range(6):
                        if t == 0: a, b, w, L = i + 1, j, 1., Ls[i, j]
                        elif t == 1: a, b, w, L = i, j + 1, 1., Lt[i, j]
                        elif t == 2: a, b, w, L = i + 1, j + 1, ksh, Ld[i, j]
                        elif t == 3: a, b, w, L = i + 1, j - 1, ksh, Ld[i, j]
                        elif t == 4: a, b, w, L = i + 2, j, kb, 0.
                        else: a, b, w, L = i, j + 2, kb, 0.
                        if a >= ns: continue
                        if per: b %= nt
                        elif b >= nt or b < 0: continue
                        if t == 4: L = Ls[i, j] + Ls[i + 1, j]
                        if t == 5: L = Lt[i, j] + Lt[i, (j + 1) % nt]
                        wa = 0. if pin[i, j] else 1.; wb = 0. if pin[a, b] else 1.
                        if wa + wb == 0: continue
                        dx, dy, dz = X[a, b, 0] - X[i, j, 0], X[a, b, 1] - X[i, j, 1], X[a, b, 2] - X[i, j, 2]
                        l = (dx * dx + dy * dy + dz * dz)**.5 + 1e-12
                        s = w * (l - L) / l / (wa + wb)
                        X[i, j, 0] += wa * s * dx; X[i, j, 1] += wa * s * dy; X[i, j, 2] += wa * s * dz
                        X[a, b, 0] -= wb * s * dx; X[a, b, 1] -= wb * s * dy; X[a, b, 2] -= wb * s * dz
        # bladder underneath and cover-layer limit
        for i in range(ns):
            for j in range(nt):
                if pin[i, j]: continue
                dx, dy, dz = X[i, j, 0] - B[i, j, 0], X[i, j, 1] - B[i, j, 1], X[i, j, 2] - B[i, j, 2]
                h = dx * N[i, j, 0] + dy * N[i, j, 1] + dz * N[i, j, 2]
                e = 0.
                if h < -dmin[i, j]: e = -dmin[i, j] - h
                elif h > dmax[i, j]: e = (dmax[i, j] - h) * .5
                if e != 0.:
                    X[i, j, 0] += e * N[i, j, 0]; X[i, j, 1] += e * N[i, j, 1]; X[i, j, 2] += e * N[i, j, 2]
                for c in range(3): V[i, j, c] = X[i, j, c] - P[i, j, c]
    return X

def resample(X, ns, nt, per):
    from scipy.ndimage import map_coordinates
    s = np.linspace(0, X.shape[0] - 1, ns); t = np.arange(nt) * X.shape[1] / nt if per else np.linspace(0, X.shape[1] - 1, nt)
    if per: A = np.concatenate([X[:, -4:], X, X[:, :5]], 1); off = 4
    else: A = X; off = 0
    S, T = np.meshgrid(s, t + off, indexing='ij'); o = X.shape[2:] or (1,); A = A.reshape(A.shape[0], A.shape[1], -1)
    R = np.stack([map_coordinates(A[..., c], [S, T], order=1 if A.dtype == bool else 3, mode='nearest') for c in range(A.shape[2])], -1)
    return R.reshape((ns, nt) + X.shape[2:])

def garment(base, per, exs, ext, pin, dmin, dmax, press=2e-5, kb=(.10, .16, .22), its=(500, 260, 120), levels=3, seed=1, ksh=.25, jitter=.0025, twist=None, damp=.96, posed=None):
    """base: (ns,nt,3) taut shape. exs/ext: fractional extra cloth along rows/columns. All fields given at full resolution."""
    # posed: the bladder shape to simulate on (flexed joint); lengths always come from the straight pattern `base`
    ns, nt = base.shape[:2]; rng = np.random.default_rng(seed); X = None
    for lv in range(levels):
        q = 2**(levels - 1 - lv); a, b = (ns - 1) // q + 1, nt // q if per else (nt - 1) // q + 1
        f = lambda F: resample(np.asarray(F, float) * np.ones((ns, nt)), a, b, per)
        R = resample(base, a, b, per); B = R if posed is None else resample(posed, a, b, per); N = normals(B, per)
        nxt = np.roll(R, -1, 1) if per else np.concatenate([R[:, 1:], R[:, -1:]], 1)
        Ls = np.zeros((a, b)); Ls[:-1] = np.linalg.norm(R[1:] - R[:-1], axis=2); Ls[-1] = Ls[-2]; Lt = np.linalg.norm(nxt - R, axis=2)
        Ls *= 1 + f(exs); Lt *= 1 + f(ext); Ld = np.sqrt(Ls**2 + Lt**2)
        p = f(pin) > .5; p[0] = p[-1] = True
        if not per: p[:, 0] = p[:, -1] = True
        if X is None:
            X = B + N * (smooth_noise((a, b), (max(a // 9, 3), max(b // 9, 4)), rng, per)[..., None] * jitter)
        else: X = resample(X, a, b, per) + N * rng.standard_normal((a, b, 1)) * jitter * .12
        X = np.where(p[..., None], B, X)
        X = solve(X.copy(), B, N, Ls, Lt, Ld, per, p, f(dmin), f(dmax), f(press) * (1. / q if False else 1.), kb[lv], ksh, its[lv], damp, seed)
    return X

# ------------------------------------------------------------------ taut patterns
def tube(axis_pts, hw, hd, ns, nt, exn=2.0, frame='z', start=0.):
    """axis_pts (ns,3); hw,hd half sizes along frame x and y; columns start at the back/inside seam."""
    t = np.arange(nt) / nt * 2 * np.pi + start; c, s = np.cos(t), np.sin(t)
    k = (np.abs(c)**exn + np.abs(s)**exn)**(-1 / exn)
    return c * k, s * k

def flex(X, w, pivot, axis, ang, inv=False):
    """linear-blend rotate X about pivot by ang with per-row/vertex weight w; inv undoes it."""
    k = np.asarray(axis, float); c, s = np.cos(ang), np.sin(ang); K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    R = np.eye(3) * c + s * K + (1 - c) * np.outer(k, k); w = np.broadcast_to(np.asarray(w, float), X.shape[:2])[..., None, None]
    M = (1 - w) * np.eye(3) + w * R; Y = X - pivot
    return (np.linalg.solve(M, Y[..., None]) if inv else M @ Y[..., None])[..., 0] + pivot

def bump(x, c, w): return np.exp(-((x - c) / w)**2)
def box(x, a, b, e=.01): return np.clip((x - a) / e, 0, 1) * np.clip((b - x) / e, 0, 1)
