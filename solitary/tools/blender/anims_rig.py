"""Numpy character rig for SOLITARY's animation pipeline.

Skeleton: Universal Animation Library (Quaternius, CC0). All authoring happens in "model axes":
+X = character's left, +Y = up, +Z = forward. A bone's pose is a delta rotation d (model axes, relative to its
parent), so the rest pose is all identities and `rx(20)` always means "pitch 20 deg about the left axis".
Quaternions are (x, y, z, w) arrays with shape (..., 4).
"""
import json, os, struct
import numpy as np

UAL = '/home/user/src/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
FPS = 30

# ---------------------------------------------------------------- quaternions
def qn(q): return q / np.linalg.norm(q, axis=-1, keepdims=True)
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a, float), -1, 0); bx, by, bz, bw = np.moveaxis(np.asarray(b, float), -1, 0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], -1)
def qinv(q): return np.asarray(q, float) * np.array([-1, -1, -1, 1.])
def qrot(q, v):
    q = np.asarray(q, float); v = np.asarray(v, float)
    u = q[..., :3]; w = q[..., 3:]
    u, v = np.broadcast_arrays(u, v)
    t = 2*np.cross(u, v)
    return v + w*t + np.cross(u, t)
def qaxis(axis, deg):
    a = np.asarray(axis, float); a = a/np.linalg.norm(a, axis=-1, keepdims=True); h = np.radians(np.asarray(deg, float))/2
    h = np.asarray(h)[..., None]
    return np.concatenate([np.broadcast_to(a*np.sin(h), np.broadcast_shapes(a.shape, h.shape[:-1]+(3,))), np.broadcast_to(np.cos(h), np.broadcast_shapes(a.shape, h.shape[:-1]+(3,))[:-1]+(1,))], -1)
def rx(d): return qaxis([1, 0, 0], d)
def ry(d): return qaxis([0, 1, 0], d)
def rz(d): return qaxis([0, 0, 1], d)
def euler(yaw=0, pitch=0, roll=0):
    """yaw about Y (turn left +), pitch about X (lean forward +), roll about Z (tilt toward right side +... right-hand rule)."""
    return qmul(qmul(ry(yaw), rx(pitch)), rz(roll))
def qlog(q):
    q = np.where(q[..., 3:] < 0, -q, q); n = np.linalg.norm(q[..., :3], axis=-1, keepdims=True)
    return np.where(n > 1e-9, q[..., :3]/np.maximum(n, 1e-12)*2*np.arctan2(n, q[..., 3:]), 2*q[..., :3])
def qexp(v):
    a = np.linalg.norm(v, axis=-1, keepdims=True); h = a/2
    s = np.where(a > 1e-9, np.sin(h)/np.maximum(a, 1e-12), 0.5)
    return np.concatenate([v*s, np.cos(h)], -1)
def slerp(a, b, t):
    a = np.asarray(a, float); b = np.asarray(b, float); t = np.asarray(t, float)
    if t.ndim: t = t[..., None]
    return qmul(a, qexp(qlog(qmul(qinv(a), b))*t))
def qbetween(a, b):
    a = np.asarray(a, float); b = np.asarray(b, float)
    a = a/np.linalg.norm(a, axis=-1, keepdims=True); b = b/np.linalg.norm(b, axis=-1, keepdims=True)
    c = np.cross(a, b); w = 1+np.sum(a*b, -1, keepdims=True)
    return qn(np.concatenate(np.broadcast_arrays(c, w)[:1]+[np.broadcast_to(w, c.shape[:-1]+(1,))], -1) + np.array([0, 0, 0, 1e-9]))
def qfrombasis(x, y, z):
    """columns x,y,z (orthonormal) -> quaternion"""
    from scipy.spatial.transform import Rotation as R
    m = np.stack([x, y, z], -1); s = m.shape[:-2]
    return R.from_matrix(m.reshape(-1, 3, 3)).as_quat().reshape(s+(4,))
def continuous(q):
    q = q.copy()
    for i in range(1, len(q)):
        f = np.sum(q[i]*q[i-1], -1) < 0
        q[i][f] *= -1
    return q

# ---------------------------------------------------------------- skeleton
class Rig:
    def __init__(s, path=UAL):
        g = s.g = json.load(open(path)); s.bin = open(os.path.join(os.path.dirname(path), g['buffers'][0]['uri']), 'rb').read()
        nodes = g['nodes']; par = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
        root = next(i for i, n in enumerate(nodes) if n['name'] == 'root')
        order = []
        def walk(i):
            order.append(i)
            for c in nodes[i].get('children', []): walk(c)
        walk(root)
        s.order = order; s.names = [nodes[i]['name'] for i in order]; s.idx = {n: k for k, n in enumerate(s.names)}
        s.node2k = {i: k for k, i in enumerate(order)}
        s.parent = np.array([s.node2k.get(par.get(i), -1) for i in order]); s.n = len(order)
        s.t0 = np.array([nodes[i].get('translation', [0, 0, 0]) for i in order], float)
        s.q0 = qn(np.array([nodes[i].get('rotation', [0, 0, 0, 1]) for i in order], float))
        s.W0 = np.zeros((s.n, 4)); s.P0 = np.zeros((s.n, 3))
        for k in range(s.n):
            p = s.parent[k]
            if p < 0: s.W0[k], s.P0[k] = s.q0[k], s.t0[k]
            else: s.W0[k] = qmul(s.W0[p], s.q0[k]); s.P0[k] = s.P0[p]+qrot(s.W0[p], s.t0[k])
        s.hips = s.idx['DEF-hips']
        s.clips = {a['name']: a for a in g['animations']}
    def acc(s, i):
        a = s.g['accessors'][i]; bv = s.g['bufferViews'][a['bufferView']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]; nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        o = bv.get('byteOffset', 0)+a.get('byteOffset', 0); st = bv.get('byteStride', 0); sz = nc*np.dtype(dt).itemsize
        if st and st != sz: return np.stack([np.frombuffer(s.bin, dt, nc, o+i*st) for i in range(a['count'])])
        r = np.frombuffer(s.bin, dt, nc*a['count'], o); return r.reshape(-1, nc) if nc > 1 else r
    # local quats <-> model-axis deltas
    def d2local(s, d):
        """d (...,n,4): relative model-axis deltas -> local quats."""
        pW = np.where(s.parent[:, None] >= 0, s.W0[np.maximum(s.parent, 0)], np.array([0, 0, 0, 1.]))
        return qmul(qmul(qinv(pW), d), s.W0)
    def local2d(s, q):
        pW = np.where(s.parent[:, None] >= 0, s.W0[np.maximum(s.parent, 0)], np.array([0, 0, 0, 1.]))
        return qmul(qmul(pW, q), qinv(s.W0))
    def fk(s, d, hip):
        """d (F,n,4) deltas, hip (F,3) hips position in model space -> D world deltas (F,n,4), P positions (F,n,3)."""
        F = d.shape[0]; D = np.zeros((F, s.n, 4)); P = np.zeros((F, s.n, 3))
        for k in range(s.n):
            p = s.parent[k]
            if p < 0: D[:, k] = d[:, k]; P[:, k] = s.P0[k]; continue
            D[:, k] = qmul(D[:, p], d[:, k])
            P[:, k] = hip if k == s.hips else P[:, p]+qrot(D[:, p], s.P0[k]-s.P0[p])
        return D, P
    def load_clip(s, name, fps=FPS):
        """UAL clip -> (d (F,n,4), hip (F,3), duration). F frames sampled at fps, inclusive end."""
        a = s.clips[name]; T = max(s.g['accessors'][x['input']]['max'][0] for x in a['samplers'])
        F = int(round(T*fps))+1; ts = np.linspace(0, T, F); q = np.tile(s.q0, (F, 1, 1)); hp = np.tile(s.t0[s.hips], (F, 1))
        for c in a['channels']:
            k = s.node2k.get(c['target']['node']); pth = c['target']['path']
            if k is None or pth == 'scale': continue
            sm = a['samplers'][c['sampler']]; t = s.acc(sm['input']).astype(float); v = s.acc(sm['output']).astype(float)
            if pth == 'rotation':
                v = continuous(v[:, None])[:, 0]; q[:, k] = qn(np.stack([np.interp(ts, t, v[:, j]) for j in range(4)], -1))
            elif k == s.hips: hp = np.stack([np.interp(ts, t, v[:, j]) for j in range(3)], -1)
        d = s.local2d(q); hip = s.P0[0]+qrot(s.W0[0], hp)
        d[:, 0] = [0, 0, 0, 1]
        return d, hip, T

if __name__ == '__main__':
    r = Rig(); np.set_printoptions(precision=3, suppress=True)
    for k, n in enumerate(r.names):
        if 'f_' in n or 'thumb' in n: continue
        print(k, n, r.names[r.parent[k]], r.P0[k])
    for c in ['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Idle_Loop', 'Sitting_Idle_Loop', 'Driving_Loop', 'Fixing_Kneeling', 'Death01', 'Push_Loop', 'Crouch_Idle_Loop', 'PickUp_Table', 'Interact']:
        d, h, T = r.load_clip(c); D, P = r.fk(d, h); a = P[:, r.idx['DEF-toe.L']]
        print(c, T, 'hip', h.min(0), h.max(0), 'toeL', a.min(0), a.max(0), 'toe vel z', np.round(np.gradient(a[:, 2])*30, 2)[::3])
