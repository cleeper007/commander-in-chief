"""Write clips to a compact animation-only GLB: normalised int16 rotations, float hips translation, uniform 30 fps,
constant tracks collapsed to one key. Metadata (speed, contacts, events, loop) goes in animation extras."""
import json, struct
import numpy as np
from anims_rig import qn, continuous, qrot, qinv, FPS

def write_glb(rig, clips, path):
    """clips: list of dict(name, d (F,n,4), hip (F,3), extras)"""
    buf = bytearray(); bvs = []; accs = []; cache = {}
    def add(arr, typ, comp, norm=False, minmax=False):
        key = (arr.tobytes(), typ, comp)
        if key in cache: return cache[key]
        while len(buf) % 4: buf.append(0)
        o = len(buf); buf.extend(arr.tobytes()); bvs.append(dict(buffer=0, byteOffset=o, byteLength=arr.nbytes))
        a = dict(bufferView=len(bvs)-1, componentType=comp, count=len(arr), type=typ)
        if norm: a['normalized'] = True
        if minmax: a['min'] = [float(arr.min())]; a['max'] = [float(arr.max())]
        accs.append(a); cache[key] = len(accs)-1; return cache[key]
    anims = []
    for c in clips:
        q = rig.d2local(c['d']); q = continuous(qn(q)); F = len(q); T = (F-1)/FPS
        tacc = add(np.linspace(0, T, F, dtype=np.float32), 'SCALAR', 5126, minmax=True); t1 = add(np.array([0], np.float32), 'SCALAR', 5126, minmax=True)
        ch = []; sm = []
        def track(k, pth, arr, const, fmt):
            if fmt == 'q': o = add(np.round(arr*32767).astype(np.int16), 'VEC4', 5122, True)
            else: o = add(arr.astype(np.float32), 'VEC3', 5126)
            sm.append(dict(input=t1 if const else tacc, output=o, interpolation='LINEAR')); ch.append(dict(sampler=len(sm)-1, target=dict(node=k, path=pth)))
        for k in range(1, rig.n):
            const = np.abs(q[:, k]-q[:1, k]).max() < 4e-4
            track(k, 'rotation', q[:1, k] if const else q[:, k], const, 'q')
        hp = qrot(qinv(rig.W0[0]), c['hip']-rig.P0[0]); const = np.abs(hp-hp[0]).max() < 2e-4
        track(rig.hips, 'translation', hp[:1] if const else hp, const, 'v')
        ex = dict(c.get('extras', {})); ex['duration'] = round(T, 5)
        anims.append(dict(name=c['name'], channels=ch, samplers=sm, extras=ex))
    nodes = []
    for k in range(rig.n):
        nd = dict(name=rig.names[k], translation=[round(float(x), 6) for x in rig.t0[k]], rotation=[float(x) for x in rig.q0[k]])
        kids = [int(j) for j in range(rig.n) if rig.parent[j] == k]
        if kids: nd['children'] = kids
        nodes.append(nd)
    while len(buf) % 4: buf.append(0)
    g = dict(asset=dict(version='2.0', generator='SOLITARY anims.py'), scene=0, scenes=[dict(nodes=[0])], nodes=nodes, animations=anims, accessors=accs, bufferViews=bvs, buffers=[dict(byteLength=len(buf))])
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(buf))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(buf), 0x004E4942)+bytes(buf))
    return 28+len(j)+len(buf)
