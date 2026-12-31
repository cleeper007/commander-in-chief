"""Hard-surface kit used by rover.py / props.py / props_wayfarer.py.
Author in GAME space: metres, +Y up, +Z forward, +X left. Converted to Blender (x,-z,y) on output, glTF export turns it back.
Each node is an empty (pivot) with a "<name>_mesh" child. Materials are palette names from assets/tex/kit_palette.json.
UV0 on kit parts: u = bevelled-edge flag (paint wear), v = 1 - per-part tint. UV1: unique unwrap for the occlusion bake."""
import bpy, bmesh, json, math, os, random, subprocess, sys
import numpy as np
from mathutils import Matrix, Vector, Euler
from math import sin, cos, pi, tau, radians
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
TMP = '/tmp/claude-0/s/263135059510/scratchpad/props'
PAL = json.load(open(f'{ROOT}/assets/tex/kit_palette.json')); DEC = json.load(open(f'{ROOT}/tools/blender/props_decals.json'))
NOOCC = {'decal', 'glass', 'mesh', 'solar_x'}
def vec(v): return np.array(v, float)
def unit(v): v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-12)
def T(x=0, y=0, z=0): return Matrix.Translation((x, y, z))
def R(ax, deg): return Matrix.Rotation(radians(deg), 4, ax)
def S(x, y=None, z=None): return Matrix.Diagonal((x, x if y is None else y, x if z is None else z, 1))
def frame(n, up=(0, 1, 0)):  # matrix whose Z axis is n and Y is close to up
    z = Vector(n).normalized(); u = Vector(up); x = u.cross(z)
    if x.length < 1e-4: x = Vector((1, 0, 0)).cross(z) if abs(z.x) < .9 else Vector((0, 0, 1)).cross(z)
    x.normalize(); y = z.cross(x); return Matrix((x, y, z)).transposed().to_4x4()

class Kit:
    def __init__(k, seed=1): k.nodes = {}; k.order = []; k.cur = None; k.M = Matrix.Identity(4); k.stack = []; k.rng = random.Random(seed); k.inst = []; k.space = Matrix.Identity(4); k.tiny_r = 0; k.tiny_b = 0
    # ---- nodes
    def node(k, name, parent=None, pos=(0, 0, 0), rot=None, use=True):
        m = T(*pos) @ (rot if rot else Matrix.Identity(4)); w = (k.nodes[parent]['w'] if parent else Matrix.Identity(4)) @ m
        k.nodes[name] = dict(parent=parent, m=m, w=w, V=[], F=[]); k.order.append(name)
        if use: k.use(name)
        return name
    def use(k, name, world=False): k.cur = k.nodes[name]; k.space = k.cur['w'].inverted() if world else Matrix.Identity(4)
    def instance(k, name, src, parent, pos=(0, 0, 0), scale=(1, 1, 1), rot=None): k.node(name, parent, pos, use=False); k.inst.append((name, src, scale, rot))
    class _X:
        def __init__(s, k, m): s.k, s.m = k, m
        def __enter__(s): s.k.stack.append(s.k.M.copy()); s.k.M = s.k.M @ s.m
        def __exit__(s, *a): s.k.M = s.k.stack.pop()
    def at(k, m): return Kit._X(k, m if isinstance(m, Matrix) else T(*m))
    def both(k, fn):  # mirrored copy across x (left/right)
        fn(1); fn(-1)
    # ---- low level: verts (n,3), faces list of index tuples, mat, smooth angle, edge set, uv per corner
    def add(k, V, F, mat, ang=50, edge=None, uv=None, tint=None, N=None):
        m = k.space @ k.M; V = [m @ Vector(v) for v in V]; flip = m.determinant() < 0; b = len(k.cur['V']); k.cur['V'].extend(V); tint = k.rng.random() if tint is None else tint
        # corner normals: area weighted inside this part, split by angle
        A = [Vector((0, 0, 0))] * len(F); 
        if flip: F = [tuple(reversed(f)) for f in F]; uv = [tuple(reversed(u)) for u in uv] if uv else None
        for i, f in enumerate(F):
            n = Vector((0, 0, 0)); 
            for a in range(1, len(f) - 1): n += (V[f[a]] - V[f[0]]).cross(V[f[a + 1]] - V[f[0]])
            A[i] = n
        by = {}
        for i, f in enumerate(F):
            for c in f: by.setdefault(c, []).append(i)
        ca = cos(radians(ang)); U = [a.normalized() if a.length > 1e-14 else Vector((0, 1, 0)) for a in A]
        for i, f in enumerate(F):
            ns = []
            for c in f:
                n = Vector((0, 0, 0)); 
                for j in by[c]:
                    if U[i].dot(U[j]) >= ca: n += A[j]
                ns.append(n.normalized() if n.length > 1e-14 else U[i])
            e = 1.0 if edge and i in edge else 0.0
            k.cur['F'].append((tuple(b + c for c in f), mat, ns, uv[i] if uv else [(e, tint)] * len(f)))
    # ---- primitives
    def box(k, size, pos=(0, 0, 0), mat='bone', bev=0.004, seg=1, rot=None, taper=None, ang=50, tint=None):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); sx, sy, sz = size
        for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        if taper: # (tx,tz) scale of the top face
            for v in bm.verts:
                if v.co.y > 0: v.co.x *= taper[0]; v.co.z *= taper[1]
        ed = set()
        if min(size) <= k.tiny_b: bev = 0
        if bev: r = bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bev, min(size) * .45), segments=seg, profile=.5, affect='EDGES', clamp_overlap=True); bm.faces.index_update(); ed = {f.index for f in r['faces']}
        bm.verts.index_update(); V = [v.co.copy() for v in bm.verts]; F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
        with k.at(T(*pos) @ (rot or Matrix.Identity(4))): k.add(V, F, mat, ang, ed, tint=tint)
    def lathe(k, prof, mat='alu', seg=16, m=None, ang=40, arc=tau, edge=(), tint=None):
        """prof: [(radius, height)] around +Y of m; edge: indices of profile segments that count as worn edges"""
        V, F, E = [], [], set(); full = abs(arc - tau) < 1e-6; n = seg if full else seg + 1; idx = []
        for r, h in prof:
            if r < 1e-6: idx.append([len(V)] * n); V.append((0, h, 0))
            else: idx.append([len(V) + i for i in range(n)]); V += [(cos(arc * i / seg) * r, h, sin(arc * i / seg) * r) for i in range(n)]
        for j in range(len(prof) - 1):
            for i in range(seg):
                a, b, c, d = idx[j][i], idx[j][(i + 1) % n], idx[j + 1][(i + 1) % n], idx[j + 1][i]; f = []
                for x in (a, d, c, b):
                    if x not in f: f.append(x)
                if len(f) > 2:
                    if j in edge and math.hypot(prof[j][0] - prof[j + 1][0], prof[j][1] - prof[j + 1][1]) < max(.012, .02 * max(prof[j][0], prof[j + 1][0])): E.add(len(F))  # only narrow lips count as worn edges
                    F.append(tuple(f))
        with k.at(m or Matrix.Identity(4)): k.add(V, F, mat, ang, E, tint=tint)
    def cyl(k, p0, p1, r, mat='alu', seg=12, r1=None, bev=0.0025, caps=True, ang=40, tint=None):
        p0, p1 = Vector(p0), Vector(p1); L = (p1 - p0).length; r1 = r if r1 is None else r1; d = (p1 - p0) / max(L, 1e-9); m = T(*p0) @ frame(d, (0, 1, 0) if abs(d.y) < .95 else (1, 0, 0)) @ R('X', 90)
        bev = 0 if r < k.tiny_r else min(bev, r * .4, L * .3); b1 = min(bev, r1 * .4) if r1 > 1e-6 else 0
        if not caps: k.lathe([(r, 0), (r1, L)], mat, seg, m, ang, tint=tint); return
        if bev: k.lathe([(0, 0), (r - bev, 0), (r, bev), (r1, L - b1), (r1 - b1, L), (0, L)], mat, seg, m, ang, edge=(1, 3), tint=tint)
        else: k.lathe([(0, 0), (r, 0), (r1, L), (0, L)], mat, seg, m, ang, tint=tint)
    @staticmethod
    def path(pts, fil=0.0, seg=4, closed=False):  # polyline with rounded corners
        P = [Vector(p) for p in pts]; out = []
        for i, p in enumerate(P):
            if not closed and i in (0, len(P) - 1) or not fil: out.append(p); continue
            a, b = P[i - 1], P[(i + 1) % len(P)]; u, v = (a - p), (b - p); f = min(fil, u.length * .49, v.length * .49); u.normalize(); v.normalize()
            if u.dot(v) < -.999: out.append(p); continue
            s, e = p + u * f, p + v * f
            for j in range(seg + 1): t = j / seg; out.append(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t)
        return out
    def tube(k, pts, r, mat='graph', sides=8, fil=0.0, seg=4, closed=False, caps=True, ang=65, squash=None, tint=None, twist=0):
        P = k.path(pts, fil, seg, closed); n = len(P); V, F = [], []; up = None; rings = []
        for i in range(n):
            a = P[(i - 1) % n] if closed or i else P[0]; b = P[(i + 1) % n] if closed or i < n - 1 else P[-1]; t = (b - a).normalized()
            if up is None: up = Vector((0, 1, 0)) if abs(t.y) < .9 else Vector((1, 0, 0))
            x = up.cross(t).normalized(); up = t.cross(x).normalized(); ri = r[i] if hasattr(r, '__len__') else r
            # keep the section true through bends
            c = 1.0; 
            if 0 < i < n - 1 or closed: d0 = (P[i] - a); d1 = (b - P[i]); c = 1 / max(.5, math.sqrt(max(.01, (1 + d0.normalized().dot(d1.normalized())) / 2))) if d0.length > 1e-9 and d1.length > 1e-9 else 1
            rings.append(len(V)); sq = squash or (1, 1)
            for j in range(sides): w = tau * (j + .5) / sides + twist * i; V.append(P[i] + (x * cos(w) * sq[0] + up * sin(w) * sq[1]) * ri * (1 if c < 1.01 else 1 + (c - 1) * .5))
        for i in range(n if closed else n - 1):
            a, b = rings[i], rings[(i + 1) % n]
            for j in range(sides): F.append((a + j, a + (j + 1) % sides, b + (j + 1) % sides, b + j))
        if caps and not closed: F.append(tuple(rings[0] + j for j in reversed(range(sides)))); F.append(tuple(rings[-1] + j for j in range(sides)))
        k.add(V, F, mat, ang, tint=tint)
    def strut(k, a, b, r, mat='graph', sides=8, collar=True, cmat=None):
        """straight tube with a swaged weld collar at both ends"""
        k.tube([a, b], r, mat, sides, caps=False)
        if collar:
            a, b = Vector(a), Vector(b); d = (b - a).normalized()
            for p, s in ((a, 1), (b, -1)): m = T(*p) @ frame(d * s, (0, 1, 0) if abs(d.y) < .95 else (1, 0, 0)) @ R('X', 90); k.lathe([(r * 1.34, 0), (r * 1.32, r * .9), (r * .98, r * 1.5)], cmat or mat, sides, m, 65)
    def bolt(k, p, n, r=0.006, mat='steel', washer=True, seg=6):
        m = T(*p) @ frame(n, (.3, 1, .2)) @ R('X', 90); h = r * .85
        if washer: k.lathe([(r * 1.55, 0), (r * 1.45, r * .3), (r * .5, r * .3)], mat, 8, m, 40)
        with k.at(m): k.add([(cos(tau * i / seg) * r, r * .3, sin(tau * i / seg) * r) for i in range(seg)] + [(cos(tau * i / seg) * r * .92, h, sin(tau * i / seg) * r * .92) for i in range(seg)], [tuple((i, seg + i, seg + (i + 1) % seg, (i + 1) % seg)) for i in range(seg)] + [tuple(reversed(range(seg, 2 * seg)))], mat, 30)
    def bolts(k, a, b, n, nor, r=0.006, mat='steel', **kw):
        a, b = Vector(a), Vector(b)
        for i in range(n): k.bolt(a.lerp(b, i / max(1, n - 1)), nor, r, mat, **kw)
    def plate(k, outline, th, mat='alu', holes=(), m=None, bev=0.0015, ang=40, res=1, tint=None):
        """2D outline (x,y) extruded symmetric along Z of m. holes: outlines or (cx,cy,r[,n])"""
        cu = bpy.data.curves.new('p', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = max(1e-5, th / 2 - bev); cu.bevel_depth = bev; cu.bevel_resolution = 0; cu.offset = -bev
        def spl(pts): s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True; [setattr(s.points[i], 'co', (p[0], p[1], 0, 1)) for i, p in enumerate(pts)]
        area = lambda P: sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
        spl(outline if area(outline) > 0 else outline[::-1])
        for h in holes:
            if not hasattr(h[0], '__len__'): n = h[3] if len(h) > 3 else 12; h = [(h[0] + cos(tau * i / n) * h[2], h[1] + sin(tau * i / n) * h[2]) for i in range(n)]
            spl(h if area(h) > 0 else h[::-1])
        ob = bpy.data.objects.new('p', cu); bpy.context.scene.collection.objects.link(ob); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
        bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update()
        V = [v.co.copy() for v in bm.verts]; F = [tuple(v.index for v in f.verts) for f in bm.faces]; E = {i for i, f in enumerate(bm.faces) if .1 < abs(f.normal.z) < .95}; bm.free()
        with k.at(m or Matrix.Identity(4)): k.add(V, F, mat, ang, E, tint=tint)
    @staticmethod
    def rrect(w, h, r, n=3, cx=0, cy=0):
        out = []
        for qx, qy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for i in range(n + 1): a = radians(a0 + 90 * i / n); out.append((cx + qx * (w / 2 - r) + cos(a) * r, cy + qy * (h / 2 - r) + sin(a) * r))
        return out
    def grid(k, fn, nu, nv, mat='canvas', closed_u=False, two=False, ang=80, thick=0, uv=None):
        """fn(u,v)->(x,y,z) u,v in 0..1"""
        V = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + (0 if closed_u else 1))]; w = nu + (0 if closed_u else 1); F = []; UV = []
        for j in range(nv):
            for i in range(nu):
                i1 = (i + 1) % w if closed_u else i + 1; F.append((j * w + i, j * w + i1, (j + 1) * w + i1, (j + 1) * w + i))
                if uv: UV.append([(uv[0] + (uv[2] - uv[0]) * a, uv[1] + (uv[3] - uv[1]) * b) for a, b in ((i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv))])
        k.add(V, F, mat + ('_2s' if two else ''), ang, uv=UV or None)
    def decal(k, name, pos, n, w, up=(0, 1, 0), off=0.0012, mat='decal', h=None, bend=None, flipx=False):
        """quad from the decal sheet, w metres wide. bend = cylinder radius to wrap around (axis = up)"""
        x0, y0, x1, y1, asp = DEC[name]; H = h or w / asp; m = T(*pos) @ frame(n, up); e = 0.0006
        nu = 6 if bend else 1
        def p(u, v):
            X = (u - .5) * w; Y = (.5 - v) * H
            if bend: a = X / bend; return (sin(a) * (bend + off), Y, cos(a) * (bend + off) - bend)
            return (X, Y, off)
        V = []; F = []; UV = []
        for i in range(nu + 1):
            u = i / nu; V += [p(u, 1), p(u, 0)]
        for i in range(nu):
            F.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1)); U = lambda u: x0 + e + (x1 - x0 - 2 * e) * (1 - u if flipx else u); a, b = U(i / nu), U((i + 1) / nu); UV.append([(a, y1 - e), (b, y1 - e), (b, y0 + e), (a, y0 + e)])
        with k.at(m): k.add(V, F, mat, 60, uv=UV)
    def spring(k, p0, p1, R0, r, turns, mat='steel', per=10, sides=5):
        p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; f = frame(d, (0, 0, 1)); n = int(turns * per); pts = [p0 + f @ Vector((cos(tau * i / per) * R0, sin(tau * i / per) * R0, d.length * i / n)) for i in range(n + 1)]; k.tube(pts, r, mat, sides)
    def cable(k, a, b, sag=0.05, r=0.005, mat='cable', n=8, sides=5, drop=(0, -1, 0), clips=0, jitter=0.0):
        a, b = Vector(a), Vector(b); d = Vector(drop); k.tube([a.lerp(b, i / n) + d * sag * 4 * (i / n) * (1 - i / n) + Vector([k.rng.uniform(-1, 1) * jitter for _ in range(3)]) * (0 < i < n) for i in range(n + 1)], r, mat, sides, caps=True)
    def loom(k, pts, r=0.006, mat='cable', fil=0.03, sides=6, clips=(), cmat='steel'):
        k.tube(pts, r, mat, sides, fil=fil, seg=3)
        for c in clips: k.lathe([(r * 1.35, -r), (r * 1.45, 0), (r * 1.35, r)], cmat, 8, T(*c[0]) @ frame(c[1], (0, 1, 0) if abs(c[1][1]) < .9 else (1, 0, 0)) @ R('X', 90))
    def strap(k, pts, w, th=0.003, mat='web', side=(1, 0, 0), fil=0.02, seg=3):
        P = k.path(pts, fil, seg); s = Vector(side).normalized(); V, F = [], []; n = len(P)
        for i in range(n):
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized(); nn = t.cross(s).normalized()
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): V.append(P[i] + s * a * w / 2 + nn * b * th / 2)
        for i in range(n - 1):
            for j in range(4): F.append((i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j))
        F += [(3, 2, 1, 0), tuple(4 * (n - 1) + i for i in range(4))]; m0 = len(F); k.add(V, F, mat, 45)
    def ring(k, c, n, R0, r, mat='steel', seg=14, sides=6, squash=1.0):
        f = T(*c) @ frame(n); k.tube([f @ Vector((cos(tau * i / seg) * R0, sin(tau * i / seg) * R0 * squash, 0)) for i in range(seg)], r, mat, sides, closed=True)

    # ---- output
    def count(k): return {n: sum(len(f[0]) - 2 for f in k.nodes[n]['F']) for n in k.order}
    def build(k):
        G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); B2G = G2B.inverted(); k.objs = []; mats = {}
        def mat(n):
            if n not in mats:
                m = bpy.data.materials.new(n); base = n[:-3] if n.endswith('_2s') else n; m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
                c = PAL.get(base); 
                if c: h = c[0].lstrip('#'); b.inputs['Base Color'].default_value = tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,); b.inputs['Roughness'].default_value = c[1]; b.inputs['Metallic'].default_value = c[2]
                m.use_backface_culling = not n.endswith('_2s') and n not in ('mesh', 'glass'); mats[n] = m
            return mats[n]
        meshes = {}
        for name in k.order:
            nd = k.nodes[name]; e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); nd['obj'] = e
            if nd['parent']: e.parent = k.nodes[nd['parent']]['obj']
            e.matrix_basis = G2B @ nd['m'] @ B2G
            for kind in ('mesh', 'x_mesh'):
                FF = [f for f in nd['F'] if (f[1] in NOOCC) == (kind == 'x_mesh')]
                if not FF: continue
                used = {}; V = []
                for f in FF:
                    for c in f[0]:
                        if c not in used: used[c] = len(V); V.append(G2B @ nd['V'][c])
                me = bpy.data.meshes.new(f'{name}_{kind}'); me.from_pydata(V, [], [tuple(used[c] for c in f[0]) for f in FF]); names = []
                for f in FF:
                    if f[1] not in names: names.append(f[1]); me.materials.append(mat(f[1]))
                me.polygons.foreach_set('material_index', [names.index(f[1]) for f in FF]); me.polygons.foreach_set('use_smooth', [True] * len(FF))
                u0 = me.uv_layers.new(name='UVMap'); u1 = me.uv_layers.new(name='UV1'); flat = [c for f in FF for u in f[3] for c in (u[0], 1 - u[1])]; u0.data.foreach_set('uv', flat)
                me.update(); g3 = G2B.to_3x3(); me.normals_split_custom_set([tuple(g3 @ n) for f in FF for n in f[2]]); meshes[(name, kind)] = me
                o = bpy.data.objects.new(f'{name}_{kind}', me); bpy.context.scene.collection.objects.link(o); o.parent = e
                if kind == 'mesh': k.objs.append(o)
        k.copies = []
        for name, src, sc, rot in k.inst:
            for kind in ('mesh', 'x_mesh'):
                if (src, kind) in meshes: o = bpy.data.objects.new(f'{name}_{kind}', meshes[(src, kind)]); bpy.context.scene.collection.objects.link(o); o.parent = k.nodes[name]['obj']; o.matrix_basis = G2B @ ((rot or Matrix.Identity(4)) @ S(*sc)) @ B2G; k.copies.append(o)
        bpy.context.view_layer.update()
    def bake(k, out, size=2048, dist=0.5, tight=0.03, samples=48, isolate=None, skydist=1.5, margin=0.0012):
        """R ambient occlusion, G tight cavity occlusion, B openness towards the sky"""
        sc = bpy.context.scene; vl = bpy.context.view_layer
        for o in sc.objects: o.select_set(False)
        for o in k.objs: o.select_set(True); o.data.uv_layers.active = o.data.uv_layers['UV1']; o.data.uv_layers['UV1'].active_render = True
        vl.objects.active = k.objs[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=radians(60), island_margin=0, area_weight=0.6, correct_aspect=False, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new('bake', size, size, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        bm = bpy.data.materials.new('BAKE'); bm.use_nodes = True; nt = bm.node_tree; nt.nodes.clear(); N = nt.nodes.new; tex = N('ShaderNodeTexImage'); tex.image = img; nt.nodes.active = tex
        em = N('ShaderNodeEmission'); ot = N('ShaderNodeOutputMaterial'); cb = N('ShaderNodeCombineColor'); L = nt.links.new
        for i, (d, up) in enumerate(((dist, 0), (tight, 0), (skydist, 1))):
            a = N('ShaderNodeAmbientOcclusion'); a.samples = 8; a.inputs['Distance'].default_value = d
            if up: v = N('ShaderNodeCombineXYZ'); v.inputs[2].default_value = 1; L(v.outputs[0], a.inputs['Normal'])
            L(a.outputs['AO'], cb.inputs[i])
        L(cb.outputs[0], em.inputs[0]); L(em.outputs[0], ot.inputs[0])
        sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False; sc.render.bake.margin = 4; sc.render.bake.margin_type = 'EXTEND'; sc.view_settings.view_transform = 'Raw'
        hide = [o for o in sc.objects if o.name.endswith('_x_mesh')]; saved = {}
        for o in hide: o.hide_render = True
        for o in k.objs + k.copies:
            if o.data.name not in saved: saved[o.data.name] = (o.data, list(o.data.materials)); 
        for me, ms in saved.values():
            for i in range(len(ms)): me.materials[i] = bm
        groups = isolate(k.objs) if isolate else [k.objs]; first = True
        for g in groups:
            for o in sc.objects: o.select_set(False)
            if isolate:
                for o in k.objs + k.copies: o.hide_render = o not in g
            for o in g: o.select_set(True)
            vl.objects.active = g[0]; bpy.ops.object.bake(type='EMIT', use_clear=first); first = False
        for me, ms in saved.values():
            for i, m in enumerate(ms): me.materials[i] = m
        px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(size, size, 4)[::-1, :, :3]
        from PIL import Image, ImageFilter
        im = Image.fromarray((np.clip(px, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)); im.save(out); print('baked', out)
        for o in k.objs: o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True
    def export(k, path, bakeimg=None, budget=None, simplify=False):
        os.makedirs(TMP, exist_ok=True); raw = f'{TMP}/{os.path.basename(path)}.raw.glb'
        c = k.count(); inst = {n: c[s] for n, s, *_ in k.inst}; tot = sum(c.values()) + sum(inst.values()); print('TRIS', tot, {a: b for a, b in c.items() if b}, 'instanced', sum(inst.values()))
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', export_yup=True, export_apply=False, export_animations=False, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_attributes=False, export_cameras=False, export_lights=False)
        subprocess.run(['node', f'{ROOT}/tools/blender/props_pack.mjs', raw, path, bakeimg or '-'], check=True)
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
