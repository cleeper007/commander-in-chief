"""Build Cairn Station: python3 station_build.py [--bake samples] [--blend out.blend]. Geometry -> (Cycles bake) -> GLB -> meshopt."""
import sys, os, subprocess, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from station_ground import *
from station_plants import plants
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); TMP = '/tmp/claude-0/s/263135059510/scratchpad/station'; os.makedirs(TMP, exist_ok=True)
LM = 2048; LMATS = ('panelI', 'solidL')
def make():
    sc = Scene(); drum(sc); airlock(sc); corridor(sc, 1); corridor(sc, -1); workshop(sc); greenhouse(sc); hab(sc); works(sc); green(sc); bags(sc); panel(sc); mast(sc); oven(sc); pad(sc); misc(sc); drifts(sc); craters(sc); damage(sc); eaves(sc); standins(sc); plants(sc); return sc
def merged(sc):
    M = sc.merged(); used = sorted({int(c) for (g, m), d in M.items() if m in LMATS for c in np.unique(d['ci']) if c >= 0}); rects, dens = pack_charts([np.maximum(sc.charts[c], .02) for c in used], LM, 95); rm = {c: r for c, r in zip(used, rects)}
    print('charts', len(used), 'density', round(dens, 1))
    for (g, m), d in M.items():
        if m not in LMATS: continue
        L1 = np.zeros((len(d['P']), 2)); 
        for c in np.unique(d['ci']):
            s = d['ci'] == c
            if c < 0: L1[s] = (0.5/LM, 1-.5/LM); continue
            x, y, w, h, rot = rm[int(c)]; l = d['L'][s]; l = l[:, ::-1] if rot else l; L1[s] = np.c_[(x+.5+l[:, 0]*(w-1))/LM, 1-(y+.5+l[:, 1]*(h-1))/LM]
        d['L1'] = L1
    return M
UVM = ('panelE', 'panelI', 'panelP', 'decal', 'screen', 'solar', 'membrane', 'membraneI', 'leaf', 'fabric', 'fabricE', 'bagfab', 'soil', 'stone', 'drift', 'crater')
def export(sc, M, light=None, name='station'):
    groups = {}
    for (g, m), d in M.items(): groups.setdefault(g, []).append(m)
    nodes, meshes, stat = [], {}, []
    for g, ms in groups.items():
        prims = []
        for m in ms:
            d = dict(M[(g, m)]); keys = ['P', 'N', 'C', 'M']
            if light and (g, m) in light: d['LI'] = light[(g, m)]
            else: d['LI'] = np.ones((len(d['P']), 4))
            if g.split('_')[0] in ('ext', 'drifts') or g.startswith(('door_outer', 'cables')): d['LI'] = np.c_[np.sqrt(np.clip(wash(np.asarray(d['P'])+np.array(sc.pivot.get(g, (0, 0, 0))), d['N'])/1.6, 0, 1)), d['LI'][:, 3]]
            elif not g.startswith(('int_', 'door_inner', 'breach')): d['LI'] = np.c_[np.zeros((len(d['P']), 3)), d['LI'][:, 3]]
            keys.append('LI')
            if m in UVM: keys.append('UV')
            if m in LMATS: keys.append('L1')
            a, F = dedupe(d, keys); u8 = lambda x: np.clip(np.round(x*255), 0, 255).astype(np.uint8)
            at = dict(POSITION=a['P'], NORMAL=a['N'], _C=u8(a['C']), _M=u8(a['M']), _L=u8(a['LI']))
            if 'UV' in a: at['TEXCOORD_0'] = np.c_[a['UV'][:, 0], 1-a['UV'][:, 1]]
            if 'L1' in a: at['TEXCOORD_1'] = np.c_[a['L1'][:, 0], 1-a['L1'][:, 1]]
            prims.append(dict(mat=m, attrs=at, F=F)); stat.append((g, m, len(a['P']), len(F)))
        for pr in prims: meshes[f'{g}__{pr["mat"]}'] = pr
        nodes.append(dict(name=g, t=sc.pivot.get(g, (0, 0, 0)), children=[dict(name=f'{g}__{pr["mat"]}', mesh=f'{g}__{pr["mat"]}') for pr in prims]))
    nodes.append(dict(name='anchors', children=[dict(name=n, t=a['p'], r=(0, math.sin(a['yaw']/2), 0, math.cos(a['yaw']/2))) for n, a in sc.anchors.items()]))
    raw = f'{TMP}/{name}_raw.glb'; write_glb(raw, meshes, nodes, extras=sc.meta); out = f'{ROOT}/assets/models/{name}.glb'
    r = subprocess.run(['/tmp/claude-0/s/263135059510/scratchpad/web/node_modules/.bin/gltf-transform', 'meshopt', raw, out, '--level', 'high', '--quantize-position', '16', '--quantize-texcoord', '14', '--quantize-normal', '9'], capture_output=True, text=True); print(r.stdout[-300:], r.stderr[-600:])
    inst = dict(bag=1, bag2=1)
    for s in sorted(stat, key=lambda s: -s[3])[:14]: print('%-20s %-10s v%7d t%7d' % s)
    print('TOTAL tris', sum(s[3] for s in stat), 'verts', sum(s[2] for s in stat), 'prims', len(stat), 'glb MB', os.path.getsize(out)/1e6, 'raw', os.path.getsize(raw)/1e6)
def extra():
    """parts that need no light bake: drifts, craters, torn skin, eave lamps, shadow hull, low-detail bags and panel, window cards"""
    import station_kit; station_kit.SPLIT.clear(); sc = Scene(); drifts(sc); craters(sc); damage(sc); eaves(sc); standins(sc); ren = dict(ext_main='dmg_skin', ext_kit='dmg_shards'); sc.b = {(ren.get(g, g), m): v for (g, m), v in sc.b.items()}
    export(sc, sc.merged(), None, 'station_extra')
if __name__ == '__main__' and '--extra' in sys.argv: extra()
elif __name__ == '__main__':
    t = time.time(); sc = make(); M = merged(sc); print('built', round(time.time()-t, 1)); light = None; lf = f'{TMP}/light.npz'
    if '--bake' in sys.argv: import station_bake; light = station_bake.bake(sc, M, int(sys.argv[sys.argv.index('--bake')+1]), LM, ROOT, TMP)
    elif os.path.exists(f'{TMP}/light.pkl'):
        import pickle; light = pickle.load(open(f'{TMP}/light.pkl', 'rb')); light = {k: v for k, v in light.items() if k in M and len(v) == len(M[k]['P'])}
    export(sc, M, light); print('done', round(time.time()-t, 1))
