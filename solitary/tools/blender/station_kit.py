"""Mesh kit for Cairn Station. Works natively in game space (metres, Y up, +X east, +Z south).
Every primitive has exact analytic "weighted" normals and flags its bevels so the shader can wear real edges.
Attributes per vertex: P, N, UV0 (atlas or metres), UV1 (lightmap chart), C (sRGB rgb, edge), M (rough, metal, pattern, dustable)."""
import math, json, struct, zlib
import numpy as np
import bpy  # provides mathutils
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

TAU = math.tau
def hexc(h):
    if not isinstance(h, str): return np.array(h, float)
    h = h.lstrip('#'); h = ''.join(c*2 for c in h) if len(h) == 3 else h; return np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)])
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

# ---------- transforms ----------
def T(x=0, y=0, z=0): m = np.eye(4); m[:3, 3] = (x, y, z); return m
def S(x, y=None, z=None): m = np.eye(4); m[0, 0] = x; m[1, 1] = x if y is None else y; m[2, 2] = x if z is None else z; return m
def R(ax, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a); m = np.eye(4)
    i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[ax]; m[i, i] = c; m[j, j] = c; m[i, j] = -s; m[j, i] = s; return m
def frame(o, x, y, z): m = np.eye(4); m[:3, 0] = x; m[:3, 1] = y; m[:3, 2] = z; m[:3, 3] = o; return m
def azi(a_deg, r, y=0):
    """frame at azimuth a (0=+Z south, 90=+X east) radius r, local +Z pointing outward, +X to the right seen from outside"""
    a = math.radians(a_deg); out = np.array([math.sin(a), 0, math.cos(a)]); up = np.array([0, 1., 0])
    return frame(out * r + up * y, np.cross(up, out), up, out)

class Part:
    __slots__ = ('P', 'N', 'F', 'E', 'UV', 'L', 'wh')
    def __init__(s, P, N, F, E=None, UV=None, L=None, wh=None):
        s.P = np.asarray(P, float).reshape(-1, 3); s.N = unit(np.asarray(N, float).reshape(-1, 3)); s.F = np.asarray(F, int).reshape(-1, 3)
        n = len(s.P); s.E = np.zeros(n) if E is None else np.asarray(E, float)
        s.UV = np.zeros((n, 2)) if UV is None else np.asarray(UV, float); s.L = L; s.wh = wh
    def x(s, *ms):
        """transform by matrices, applied right to left"""
        M = np.eye(4)
        for m in ms: M = M @ m
        p = Part.__new__(Part); p.P = s.P @ M[:3, :3].T + M[:3, 3]; A = np.linalg.inv(M[:3, :3]).T; p.N = unit(s.N @ A.T)
        p.F, p.E, p.UV, p.L, p.wh = s.F, s.E, s.UV, s.L, s.wh; return p
def join(parts):
    P, N, F, E, UV, o = [], [], [], [], [], 0
    for p in parts: P.append(p.P); N.append(p.N); F.append(p.F + o); E.append(p.E); UV.append(p.UV); o += len(p.P)
    return Part(np.vstack(P), np.vstack(N), np.vstack(F), np.hstack(E), np.vstack(UV))

# ---------- primitives ----------
def box(sx, sy, sz, b=0.01, center=True, open=''):
    """bevelled box. open: string of faces to omit among x X y Y z Z (lowercase = negative side)"""
    h = np.array([sx, sy, sz]) / 2; b = min(b, h.min() * 0.95)
    P, N, F, E, UV = [], [], [], [], []
    def quad(ps, ns, e, uvs=None):
        o = len(P); P.extend(ps); N.extend(ns); E.extend([e] * len(ps)); UV.extend(uvs if uvs is not None else [(0, 0)] * len(ps))
        F.append((o, o+1, o+2)); 
        if len(ps) == 4: F.append((o, o+2, o+3))
    ax = np.eye(3)
    for i in range(3):
        j, k = (i+1) % 3, (i+2) % 3
        for sg in (1, -1):
            if 'xyz'[i] == ('xyz' if sg < 0 else 'XYZ')[i] and 'xyz'[i] in open or ('XYZ'[i] in open and sg > 0): 
                if (sg < 0 and 'xyz'[i] in open) or (sg > 0 and 'XYZ'[i] in open): continue
            n = ax[i] * sg; ps = []; uv = []
            for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                q = np.zeros(3); q[i] = sg * h[i]; q[j] = a * (h[j]-b); q[k] = c * (h[k]-b); ps.append(q); uv.append((q[j], q[k]))
            quad(ps, [n]*4, 0, uv)
    if b > 0:
        for i in range(3):  # edges parallel to axis i
            j, k = (i+1) % 3, (i+2) % 3
            for a in (-1, 1):
                for c in (-1, 1):
                    n1, n2 = ax[j]*a, ax[k]*c; ps = []; ns = []
                    for e, w in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                        q = np.zeros(3); q[i] = e*(h[i]-b)
                        if w == 0: q[j] = a*h[j]; q[k] = c*(h[k]-b); ns.append(n1)
                        else: q[j] = a*(h[j]-b); q[k] = c*h[k]; ns.append(n2)
                        ps.append(q)
                    quad(ps, ns, 1)
        for a in (-1, 1):
            for c in (-1, 1):
                for d in (-1, 1):
                    s = np.array([a, c, d]); ps = []
                    for i in range(3): q = s*(h-b); q[i] = s[i]*h[i]; ps.append(q)
                    quad(ps, [ax[0]*a, ax[1]*c, ax[2]*d], 1)
    p = Part(P, N, F, E, UV)
    if not center: p.P[:, 1] += h[1]
    return p

def lathe(prof, seg=24, a0=0, a1=360, crease=40, edge=None):
    """prof: list of (r, y) going bottom -> top on the outside. creases split by angle. edge: set of segment indices flagged as wear"""
    prof = [tuple(map(float, p)) for p in prof]; full = abs(a1-a0-360) < 1e-6; n = seg+1
    ang = np.radians(np.linspace(a0, a1, n)); sa, ca = np.sin(ang), np.cos(ang)
    segn = []
    for (r0, y0), (r1, y1) in zip(prof[:-1], prof[1:]): d = unit(np.array([r1-r0, y1-y0])); segn.append(np.array([d[1], -d[0]]))
    P, N, F, E, UV = [], [], [], [], []; cs = math.cos(math.radians(crease)); ln = 0
    for i in range(len(segn)):
        (r0, y0), (r1, y1) = prof[i], prof[i+1]; ll = math.hypot(r1-r0, y1-y0)
        if ll < 1e-9: continue
        def nn(j): 
            if j < 0 or j >= len(segn) or np.dot(segn[i], segn[j]) < cs: return segn[i]
            return unit(segn[i] + segn[j])
        n0, n1 = nn(i-1), nn(i+1); o = len(P); e = 1.0 if edge and i in edge else 0.0
        for r, y, nm, v in ((r0, y0, n0, ln), (r1, y1, n1, ln+ll)):
            for k in range(n): P.append((r*sa[k], y, r*ca[k])); N.append((nm[0]*sa[k], nm[1], nm[0]*ca[k])); E.append(e); UV.append((ang[k]*max(r0, r1), v))
        for k in range(seg):
            a, b, c, d = o+k, o+k+1, o+n+k+1, o+n+k
            if r0 > 1e-9: F.append((a, b, c))
            if r1 > 1e-9: F.append((a, c, d))
        ln += ll
    return Part(P, N, F, E, UV)

def cyl(r, h, seg=20, b=0.006, r2=None, caps='both', center=False):
    r2 = r if r2 is None else r2; b = min(b, r*0.5, r2*0.5, h*0.45); pr, ed = [], []
    def add(p, e): 
        pr.append(p)
        if e: ed.append(len(pr)-2)
    if caps in ('both', 'bot'): add((0, 0), 0); add((r-b, 0), 0); add((r, b), 1) if b > 0 else None
    else: add((r, 0), 0)
    if caps in ('both', 'top'):
        add((r2, h-b), 0); add((r2-b, h), 1) if b > 0 else None; add((0, h), 0)
    else: add((r2, h), 0)
    p = lathe(pr, seg, edge=set(ed), crease=50)
    if center: p.P[:, 1] -= h/2
    return p

def smooth_path(pts, step=0.08, closed=False):
    """catmull-rom through points, resampled"""
    p = np.asarray(pts, float)
    if len(p) == 2: return p
    ext = np.vstack([p[-1:], p, p[:2]]) if closed else np.vstack([2*p[0]-p[1], p, 2*p[-1]-p[-2]]); out = []
    for i in range(1, len(ext)-2):
        a, b, c, d = ext[i-1:i+3]; n = max(2, int(np.linalg.norm(c-b)/step))
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    out = np.vstack(out + ([] if closed else [p[-1:]])); return out

def round_path(pts, rad=0.08, n=4):
    """polyline with filleted corners (pipes)"""
    p = np.asarray(pts, float); out = [p[0]]
    for i in range(1, len(p)-1):
        a, b, c = p[i-1], p[i], p[i+1]; d0, d1 = unit(a-b), unit(c-b); r = min(rad, np.linalg.norm(a-b)*.49, np.linalg.norm(c-b)*.49)
        s, e = b+d0*r, b+d1*r
        for t in np.linspace(0, 1, n+1): out.append((1-t)**2*s + 2*t*(1-t)*b + t*t*e)
    out.append(p[-1]); return np.array(out)

def tube(path, r=0.02, seg=8, closed=False, caps=True, section=None):
    """sweep circle (or section Nx2 with normals) along path, parallel transport"""
    p = np.asarray(path, float); n = len(p)
    t = np.gradient(p, axis=0) if not closed else np.roll(p, -1, 0)-np.roll(p, 1, 0); t = unit(t)
    up = np.array([0, 1., 0]) if abs(t[0][1]) < .9 else np.array([1., 0, 0]); u = unit(np.cross(up, t[0])); 
    if section is None:
        a = np.linspace(0, TAU, seg+1); sec = np.c_[np.cos(a), np.sin(a)]*r; sn = np.c_[np.cos(a), np.sin(a)]; per = TAU*r
    else: sec, sn = section; seg = len(sec)-1; per = np.linalg.norm(np.diff(sec, axis=0), axis=1).sum()
    P, N, UV, F = [], [], [], []; L = 0; rr = r if np.ndim(r) else None
    for i in range(n):
        if i: 
            u = unit(u - t[i]*np.dot(u, t[i])); L += np.linalg.norm(p[i]-p[i-1])
        v = np.cross(t[i], u)
        P.append(p[i] + sec[:, :1]*u + sec[:, 1:]*v); N.append(sn[:, :1]*u + sn[:, 1:]*v); UV.append(np.c_[np.linspace(0, per, seg+1), np.full(seg+1, L)])
    P, N, UV = np.vstack(P), np.vstack(N), np.vstack(UV); m = seg+1
    for i in range(n-1 + (1 if closed else 0)):
        j = (i+1) % n
        for k in range(seg): a, b, c, d = i*m+k, i*m+k+1, j*m+k+1, j*m+k; F += [(a, b, c), (a, c, d)]
    part = Part(P, N, F, None, UV)
    if caps and not closed and section is None:
        for e, s in ((0, -1), (n-1, 1)):
            o = len(part.P); ring = part.P[e*m:e*m+seg]
            part.P = np.vstack([part.P, ring]); part.N = np.vstack([part.N, np.tile(t[e]*s, (seg, 1))]); part.UV = np.vstack([part.UV, ring[:, :2]]); part.E = np.hstack([part.E, np.zeros(seg)])
            part.F = np.vstack([part.F, [(o, o+k, o+k+1) for k in range(1, seg-1)]])
    return part

def cable(a, b, sag=.15, r=.008, seg=6, n=10, side=(0, 0, 0)):
    a, b, side = np.array(a, float), np.array(b, float), np.array(side, float); t = np.linspace(0, 1, n)[:, None]
    return tube(a*(1-t)+b*t + 4*t*(1-t)*(np.array([0, -sag, 0.])+side), r, seg)

def rrect(w, h, r=0.05, cx=0, cy=0, n=5):
    r = max(min(r, w/2-1e-4, h/2-1e-4), 0)
    if r < 1e-6: return np.array([(cx-w/2, cy-h/2), (cx+w/2, cy-h/2), (cx+w/2, cy+h/2), (cx-w/2, cy+h/2)])
    pts = []
    for x, y, a in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for t in np.radians(np.linspace(a, a+90, n+1)): pts.append((cx+x*(w/2-r)+r*math.cos(t), cy+y*(h/2-r)+r*math.sin(t)))
    return np.array(pts)
def circle2(r, n=24, cx=0, cy=0): a = np.linspace(0, TAU, n, endpoint=False); return np.c_[cx+r*np.cos(a), cy+r*np.sin(a)]
def offset(loop, d):
    """inset (d>0) a CCW loop with mitred corners"""
    p = np.asarray(loop); a = unit(p-np.roll(p, 1, 0)); b = unit(np.roll(p, -1, 0)-p); na = np.c_[-a[:, 1], a[:, 0]]; nb = np.c_[-b[:, 1], b[:, 0]]
    m = unit(na+nb); k = d/np.maximum((m*na).sum(1), .3); return p+m*k[:, None]
def subdiv(loop, step):
    out = []
    for a, b in zip(loop, np.roll(loop, -1, 0)):
        n = max(1, int(math.ceil(np.linalg.norm(b-a)/step-1e-6)))
        for i in range(n): out.append(a+(b-a)*i/n)
    return np.array(out)

FLAT = lambda x, y, d: np.c_[x, y, d]
def cylmap(R0, a0_deg=0, y0=0, inward=False):
    """x = arc metres at radius R0 around azimuth a0, y up, depth outward (or inward)"""
    s = -1 if inward else 1; a0 = math.radians(a0_deg)
    def f(x, y, d): a = a0 + s*x/R0; r = R0 + s*d; return np.c_[r*np.sin(a), y0+y, r*np.cos(a)]
    return f
def matmap(M): return lambda x, y, d: np.c_[x, y, d] @ M[:3, :3].T + M[:3, 3]

def plate(outer, depth=0.03, bevel=0.006, holes=(), step=None, fmap=FLAT, uvrect=None, bounds=None, back=False, sides=True):
    """2D polygon (CCW) with holes, extruded towards +depth with a bevelled rim, mapped by fmap(x,y,d).
    UV0 = normalised bounds -> uvrect; L = normalised bounds for the lightmap chart."""
    outer = np.asarray(outer, float); holes = [np.asarray(h, float) for h in holes]
    if step: outer = subdiv(outer, step); holes = [subdiv(h, step) for h in holes]
    inner = offset(outer, bevel) if bevel else outer; hin = [offset(h, -bevel) if bevel else h for h in holes]
    loops = [inner]+hin; vs = np.vstack(loops); edges = []; o = 0; faces = []
    for l in loops: n = len(l); edges += [(o+i, o+(i+1) % n) for i in range(n)]; faces.append(list(range(o, o+n))); o += n
    lo, hi = inner.min(0), inner.max(0)
    extra = []
    if step:
        gx = np.arange(lo[0]+step, hi[0]-step*.4, step); gy = np.arange(lo[1]+step*1.5, hi[1]-step*.8, step*1.5) if holes else [(lo[1]+hi[1])/2]
        for x in gx:
            for y in gy:
                if holes and any((abs(x-h[:, 0].mean()) < np.ptp(h[:, 0])/2+step*.3) and (abs(y-h[:, 1].mean()) < np.ptp(h[:, 1])/2+step*.3) for h in holes): continue
                if len(outer) > 4 or True:
                    if not _inside(inner, x, y): continue
                extra.append((x, y))
    allv = [Vector(v) for v in vs]+[Vector(v) for v in extra]
    v2, _, f2, *_ = delaunay_2d_cdt(allv, edges, [], 1 if not holes else 3, 1e-6)
    V = np.array([tuple(v) for v in v2]); tris = [t for f in f2 for t in ([(f[0], f[i], f[i+1]) for i in range(1, len(f)-1)])]
    if holes:  # drop triangles inside holes
        c = V[np.array(tris)].mean(1); keep = [not any(_inside(h, *q) for h in hin) and _inside(inner, *q) for q in c]; tris = [t for t, k in zip(tris, keep) if k]
    else:
        c = V[np.array(tris)].mean(1); tris = [t for t, q in zip(tris, c) if _inside(inner, *q)]
    P, N, E, U, F = [], [], [], [], []
    def nrm(xy, z): return unit(fmap(xy[:, 0], xy[:, 1], np.full(len(xy), z+.01))-fmap(xy[:, 0], xy[:, 1], np.full(len(xy), z)))
    def put(xy, z, n, e): o = sum(map(len, P)); P.append(fmap(xy[:, 0], xy[:, 1], np.full(len(xy), z))); N.append(n); E.append(np.full(len(xy), e)); U.append(xy); return o
    o = put(V, depth, nrm(V, depth), 0); F += [(a+o, b+o, c+o) for a, b, c in tris]
    if back: o = put(V, 0., -nrm(V, 0.), 0); F += [(a+o, c+o, b+o) for a, b, c in tris]
    for l0, l1, sgn in [(outer, inner, 1)]+[(h, i, 1) for h, i in zip(holes, hin)]:
        n = len(l0); q = np.r_[np.arange(n), 0]; nf = nrm(l0, depth)
        t = unit(np.roll(l0, -1, 0)-np.roll(l0, 1, 0)); out2 = np.c_[t[:, 1], -t[:, 0]]*(1 if l0 is outer or sgn == 0 else -1)
        if l0 is not outer: out2 = -np.c_[t[:, 1], -t[:, 0]]*1.0
        eps = 1e-3; ns = unit(fmap(l0[:, 0]+out2[:, 0]*eps, l0[:, 1]+out2[:, 1]*eps, np.full(n, depth))-fmap(l0[:, 0], l0[:, 1], np.full(n, depth)))
        if bevel:
            a = put(l1[q], depth, nf[q], 1.); b = put(l0[q], depth-bevel, unit(nf*.35+ns)[q], 1.)
            for i in range(n): F += [(a+i, a+i+1, b+i+1), (a+i, b+i+1, b+i)]
        if sides:
            a = put(l0[q], depth-bevel, ns[q], 0); b = put(l0[q], 0., ns[q], 0)
            for i in range(n): F += [(a+i, a+i+1, b+i+1), (a+i, b+i+1, b+i)]
    P, N, E, U = np.vstack(P), np.vstack(N), np.hstack(E), np.vstack(U)
    lo, hi = (outer.min(0), outer.max(0)) if bounds is None else (np.array(bounds[:2]), np.array(bounds[2:])); L = np.clip((U-lo)/(hi-lo), 0, 1)
    uv = U if uvrect is None else np.c_[uvrect[0]+L[:, 0]*(uvrect[2]-uvrect[0]), uvrect[1]+L[:, 1]*(uvrect[3]-uvrect[1])]
    return Part(P, N, F, E, uv, L, tuple(hi-lo))
def _inside(poly, x, y):
    p = poly; q = np.roll(p, -1, 0); c = ((p[:, 1] > y) != (q[:, 1] > y)); 
    with np.errstate(divide='ignore', invalid='ignore'): xi = (q[:, 0]-p[:, 0])*(y-p[:, 1])/(q[:, 1]-p[:, 1])+p[:, 0]
    return (np.sum(c & (x < xi)) % 2) == 1

def ring(loop, prof, fmap=FLAT, crease=40):
    """sweep profile [(offset_outward, depth)] around a CCW 2D loop: window frames, gaskets, door frames"""
    loop = np.asarray(loop, float); n = len(loop); q = np.r_[np.arange(n), 0]; pr = np.array(prof, float); P, N, E, F = [], [], [], []
    a = unit(loop-np.roll(loop, 1, 0)); b = unit(np.roll(loop, -1, 0)-loop); m = unit(np.c_[a[:, 1], -a[:, 0]]+np.c_[b[:, 1], -b[:, 0]]); na = np.c_[a[:, 1], -a[:, 0]]; k = 1/np.maximum((m*na).sum(1), .4)
    def pt(o, d): xy = loop+m*(k*o)[:, None]; return fmap(xy[:, 0], xy[:, 1], np.full(n, d))
    for i in range(len(pr)-1):
        d = unit(pr[i+1]-pr[i]); sn = np.array([d[1], -d[0]])  # normal in (out, depth)
        o0 = sum(map(len, P)); 
        for (o, z) in (pr[i], pr[i+1]):
            e = 1e-3; nn = unit(pt(o+sn[0]*e, z+sn[1]*e)-pt(o, z)); P.append(pt(o, z)[q]); N.append(nn[q]); E.append(np.full(n+1, 1.0 if np.linalg.norm(pr[i+1]-pr[i]) < .012 else 0.))
        for j in range(n): x = o0+j; y = o0+n+1+j; F += [(x, x+1, y+1), (x, y+1, y)]
    return Part(np.vstack(P), np.vstack(N), F, np.hstack(E))

def quadgrid(w, h, nx=1, ny=1, fmap=FLAT, d=0.0, uvrect=(0, 0, 1, 1)):
    x, y = np.meshgrid(np.linspace(-w/2, w/2, nx+1), np.linspace(-h/2, h/2, ny+1)); x, y = x.ravel(), y.ravel(); D = np.full(len(x), d)
    P = fmap(x, y, D); N = unit(fmap(x, y, D+.01)-P); L = np.c_[x/w+.5, y/h+.5]; F = []
    for j in range(ny):
        for i in range(nx): a = j*(nx+1)+i; F += [(a, a+1, a+nx+2), (a, a+nx+2, a+nx+1)]
    u = uvrect; return Part(P, N, F, None, np.c_[u[0]+L[:, 0]*(u[2]-u[0]), u[1]+L[:, 1]*(u[3]-u[1])], L, (w, h))

def blob(sx, sy, sz, e=0.5, seg=14, rings=8, rng=None, noise=0.0, flat=0.0):
    """superellipsoid cushion / sandbag / pillow with pinched noise"""
    u = np.linspace(-np.pi, np.pi, seg+1); v = np.linspace(-np.pi/2, np.pi/2, rings+1); U, V = np.meshgrid(u, v); f = lambda w, m: np.sign(w)*np.abs(w)**m
    p = np.stack([f(np.cos(V), e)*f(np.cos(U), e)*sx/2, f(np.sin(V), .8)*sy/2, f(np.cos(V), e)*f(np.sin(U), e)*sz/2], -1)
    if rng is not None and noise:
        k = rng.uniform(4, 11, (4, 3)); ph = rng.uniform(0, 7, 4); d = sum(np.sin((p @ k[i])/max(sx, sz)*1.6+ph[i]) for i in range(4))/4; p = p*(1+noise*d[..., None])
    if flat: p[..., 1] = np.where(p[..., 1] < 0, p[..., 1]*(1-flat), p[..., 1])
    p[:, -1] = p[:, 0]; du = np.gradient(p, axis=1); du[:, 0] = du[:, -1] = p[:, 1]-p[:, -2]; dv = np.gradient(p, axis=0); n = np.cross(dv, du)
    n[0] = (0, -1, 0); n[-1] = (0, 1, 0); m = seg+1; F = []
    for j in range(rings):
        for i in range(seg):
            a = j*m+i
            if j > 0: F.append((a, a+1, a+m+1))
            if j < rings-1: F.append((a, a+m+1, a+m))
    P = p.reshape(-1, 3); N = n.reshape(-1, 3); s = np.sign((N*P).sum(1)); s[s == 0] = 1
    return Part(P, N*s[:, None], F, None, np.c_[(U*sx/3).ravel(), (V*(sy+sz)/4).ravel()])

def bolt(r=.012, h=.006): 
    p = lathe([(r, 0), (r, h*.6), (r*.75, h), (0, h)], 6, crease=20, edge={1}); return p

# ---------- scene accumulator ----------
# parts smaller than this (metres, bounding diagonal) go to a separate '<group>_s' node that world.js drops with distance
SPLIT = dict(ext_main=.42, ext_gh=.42, ext_kit=.42, int_hab=.34, int_ws=.34, int_gh=.34)
class Scene:
    def __init__(s): s.b = {}; s.anchors = {}; s.pivot = {}; s.charts = []; s.meta = {}
    def add(s, group, mat, part, col='#d9d2c4', rough=.6, metal=0., pat=0., dust=1., edge=1., chart=None, uvs=None):
        """chart=True registers a lightmap chart when the part has L coords"""
        P, F = part.P, part.F
        if len(F) == 0: return
        if group in SPLIT and mat in ('solid', 'fabric') and np.linalg.norm(np.ptp(P, axis=0)) < SPLIT[group]: group += '_s'
        fn = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]]); ar = np.linalg.norm(fn, axis=1); ok = ar > 1e-10; F, fn = F[ok], fn[ok]
        fl = (fn*part.N[F].sum(1)).sum(1) < 0; F = F.copy(); F[fl] = F[fl][:, [0, 2, 1]]
        n = len(P); c = np.c_[np.tile(hexc(col), (n, 1)), part.E*edge]; m = np.tile([rough, metal, pat, dust], (n, 1)); b = s.b.setdefault((group, mat), [])
        ci = -1; l = np.zeros((n, 2))
        if part.L is not None and chart is not False: ci = len(s.charts); s.charts.append(part.wh); l = part.L
        b.append(dict(P=P, N=part.N, F=F, UV=part.UV*(1 if uvs is None else uvs), C=c, M=m, L=l, ci=ci))
    def merged(s):
        out = {}
        for k, items in s.b.items():
            o = 0; Fs = []; 
            for it in items: Fs.append(it['F']+o); o += len(it['P'])
            out[k] = dict(F=np.vstack(Fs), ci=np.hstack([np.full(len(it['P']), it['ci']) for it in items]), **{a: np.vstack([it[a] for it in items]) for a in ('P', 'N', 'UV', 'C', 'M', 'L')})
        return out

def pack_charts(whs, size, density, pad=3):
    """shelf packer. returns rects (x,y,w,h) px and the density that fits"""
    whs = np.array(whs, float)
    while True:
        w = np.maximum(np.ceil(whs[:, 0]*density), 3)+pad; h = np.maximum(np.ceil(whs[:, 1]*density), 3)+pad; rot = h > w*1.0
        a = np.where(rot, h, w); b = np.where(rot, w, h); order = np.lexsort((-a, -b)); x = y = sh = 0; rects = np.zeros((len(whs), 5)); ok = a.max() < size
        for i in order:
            if x+a[i] > size: x = 0; y += sh; sh = 0
            if sh == 0: sh = b[i]
            if y+b[i] > size: ok = False; break
            rects[i] = (x, y, a[i]-pad, b[i]-pad, rot[i]); x += a[i]
        if ok: return rects, density
        density *= .97

def dedupe(d, keys):
    """merge identical vertices, reindex, drop unused"""
    q = np.hstack([np.round(np.asarray(d[k], float)*(2**14 if k in ('P', 'UV', 'L1') else 512)).astype(np.int64) for k in keys]); used = np.unique(d['F']); 
    _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); F = inv.ravel()[d['F']]; bad = (F[:, 0] == F[:, 1]) | (F[:, 1] == F[:, 2]) | (F[:, 0] == F[:, 2]); F = F[~bad]
    u, F2 = np.unique(F, return_inverse=True); return {k: np.asarray(d[k])[idx][u] for k in keys}, F2.reshape(-1, 3)

# ---------- minimal glb writer ----------
def write_glb(path, meshes, nodes, extras=None):
    """meshes: {name: dict(mat, attrs={sem: array}, F)}; nodes: list of dict(name, mesh=None|name|[names], t, r, children=[...])"""
    B = bytearray(); acc = []; views = []
    def push(a, target=None, norm=False, typ=None, mm=False):
        nonlocal B
        while len(B) % 4: B += b'\0'
        ct = {np.dtype('f4'): 5126, np.dtype('u2'): 5123, np.dtype('u4'): 5125, np.dtype('u1'): 5121}[a.dtype]
        views.append(dict(buffer=0, byteOffset=len(B), byteLength=a.nbytes, **({'target': target} if target else {}))); B += a.tobytes()
        k = dict(bufferView=len(views)-1, componentType=ct, count=len(a), type=typ or {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[1 if a.ndim == 1 else a.shape[1]])
        if norm: k['normalized'] = True
        if mm: k['min'] = [float(v) for v in a.min(0)]; k['max'] = [float(v) for v in a.max(0)]
        acc.append(k); return len(acc)-1
    mats = []; mid = {}; ml = []; midx = {}
    for name, m in meshes.items():
        prims = []
        for pr in (m if isinstance(m, list) else [m]):
            if pr['mat'] not in mid: mid[pr['mat']] = len(mats); mats.append(dict(name=pr['mat']))
            at = {}
            for sem, a in pr['attrs'].items():
                if a.dtype == np.uint8: at[sem] = push(a, 34962, True)
                else: at[sem] = push(a.astype('f4'), 34962, mm=sem == 'POSITION')
            f = pr['F'].ravel(); nv = len(pr['attrs']['POSITION']); ix = push(f.astype('u2' if nv < 65535 else 'u4'), 34963)
            prims.append(dict(attributes=at, indices=ix, material=mid[pr['mat']]))
        midx[name] = len(ml); ml.append(dict(name=name, primitives=prims))
    nl = []
    def node(n):
        i = len(nl); d = dict(name=n['name']); nl.append(d)
        if n.get('mesh'): d['mesh'] = midx[n['mesh']]
        if n.get('t') is not None: d['translation'] = [float(v) for v in n['t']]
        if n.get('r') is not None: d['rotation'] = [float(v) for v in n['r']]
        if n.get('children'): d['children'] = [node(c) for c in n['children']]
        return i
    roots = [node(n) for n in nodes]
    js = dict(asset=dict(version='2.0', generator='cairn station_kit'), scene=0, scenes=[dict(nodes=roots, **({'extras': extras} if extras else {}))], nodes=nl, meshes=ml, materials=mats, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(B))])
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4)
    while len(B) % 4: B += b'\0'
    with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 12+8+len(j)+8+len(B))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(B), 0x004E4942)+bytes(B))
