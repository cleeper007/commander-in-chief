"""Cycles light bake for Cairn Station.
Interior: lamps (rgb) and daylight (grey) into a 2k lightmap for flat surfaces, per-vertex for small props. Exterior: per-vertex AO."""
import bpy, numpy as np, math, os, pickle, time, sys, subprocess
from scipy.ndimage import distance_transform_edt, gaussian_filter as gf
from PIL import Image
INT_G = lambda g: g.startswith('int_') or g.startswith('door_inner') or g in ('breach_0_patched', 'breach_2_patched', 'breach_0_open', 'breach_2_open')
SKIP = ('glass', 'decal', 'screen')
POWER = {0: 13., 1: 11., 2: 13., 3: 15., 4: .5, 5: .4, 6: .1, 7: 1.5, 8: 0, 9: 0, 10: 12., 11: 0}
def lin(c): return np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4)
def mesh_obj(name, d, off=(0, 0, 0)):
    me = bpy.data.meshes.new(name); P = d['P']+np.array(off); F = d['F']; me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel().astype('f4')); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel().astype('i4')); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype='i4')); me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.normals_split_custom_set_from_vertices(d['N'].tolist())
    a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); c = np.c_[lin(d['C'][:, :3]), np.ones(len(P))]; a.data.foreach_set('color', c.ravel().astype('f4')); b = me.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT')
    if 'L1' in d: uv = me.uv_layers.new(name='lm'); uv.data.foreach_set('uv', d['L1'][F.ravel()].ravel().astype('f4'))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def material(name, kind, power=0, img=None, tint=1.):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'col'
    if kind == 'emit': s = nt.nodes.new('ShaderNodeEmission'); s.inputs['Strength'].default_value = power; nt.links.new(col.outputs[0], s.inputs['Color'])
    else: s = nt.nodes.new('ShaderNodeBsdfDiffuse'); mx = nt.nodes.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; mx.inputs['Scale'].default_value = tint; nt.links.new(col.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[0], s.inputs['Color'])
    if kind == 'both': e = nt.nodes.new('ShaderNodeEmission'); e.name = 'EM'; e.inputs['Strength'].default_value = power; add = nt.nodes.new('ShaderNodeAddShader'); nt.links.new(s.outputs[0], add.inputs[0]); nt.links.new(e.outputs[0], add.inputs[1]); s = add
    nt.links.new(s.outputs[0], out.inputs['Surface'])
    if img: t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
    return m
def smooth_vertex(L, d, it=2):
    """denoise vertex light over the mesh, bucketed by position + normal so split seams stay welded"""
    P, N, F = d['P'], d['N'], d['F']; q = np.c_[np.round(P*250), np.round(N*3)].astype(np.int64); _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel(); n = inv.max()+1
    w = np.bincount(inv, minlength=n); A = np.stack([np.bincount(inv, L[:, i], n)/w for i in range(L.shape[1])], 1); E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); a, b = inv[E[:, 0]], inv[E[:, 1]]; Pw = np.stack([np.bincount(inv, P[:, i], n)/w for i in range(3)], 1); ln = np.linalg.norm(Pw[a]-Pw[b], axis=1); wt = np.exp(-(ln/.05)**2)*.5
    for _ in range(it):
        s = np.ones(n); B = A.copy()
        for i, j in ((a, b), (b, a)): s += np.bincount(i, wt, n); B += np.stack([np.bincount(i, wt*A[j, k], n) for k in range(A.shape[1])], 1)
        A = B/s[:, None]
    return A[inv]
def denoise(img, mask):
    """OIDN through the compositor-free python binding when present, else an edge-aware blur; then dilate chart edges"""
    idx = distance_transform_edt(~mask, return_distances=False, return_indices=True); fill = img[idx[0], idx[1]]; T = '/tmp/claude-0/s/263135059510/scratchpad/station/dn_'
    try: np.save(T+'in.npy', fill); subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'station_denoise.py'), T+'in.npy', T+'out.npy'], check=True); out = np.load(T+'out.npy')
    except Exception as e: print('no oidn:', repr(e)[:200]); w = mask.astype(np.float32); g = gf(w, 1.); out = np.dstack([gf(img[..., i]*w, 1.)/np.maximum(g, 1e-4) for i in range(3)])
    return out[idx[0], idx[1]]
def bake(sc, M, spp, LM, ROOT, TMP, parts='adx'):
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = spp; S.cycles.use_adaptive_sampling = False; S.cycles.max_bounces = 6; S.cycles.diffuse_bounces = 6; S.cycles.sample_clamp_indirect = 8; S.render.threads_mode = 'FIXED'; S.render.threads = 4
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); wo = w.node_tree.nodes.get('World Output') or w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0], wo.inputs[0])
    img = bpy.data.images.new('lm', LM, LM, float_buffer=True, alpha=True); img.colorspace_settings.name = 'Non-Color'; objs = {}; memb = None; light = {}; emits = []
    TINT = dict(panelI=.92, soil=.8, fabric=.75, leaf=1.)
    for (g, m), d in M.items():
        if not INT_G(g) or m in SKIP or g.endswith('_open'): continue
        off = sc.pivot.get(g, (0, 0, 0))
        if m == 'glow':
            ch = np.round(d['M'][:, 2]*16).astype(int)
            for c in np.unique(ch): 
                f = d['F'][ch[d['F'][:, 0]] == c]; dd = dict(d, F=f); 
                if len(f) and POWER.get(int(c), 0) > 0: ob = mesh_obj(f'{g}_glow{c}', dd, off); ob.data.materials.append(material(f'e{c}', 'emit', POWER[int(c)])); emits.append((ob, POWER[int(c)]))
            continue
        ob = mesh_obj(f'{g}|{m}', d, off)
        if m == 'membraneI': memb = material('memb', 'both', 0.); ob.data.materials.append(memb); continue
        ob.data.materials.append(material(f'{g}{m}', 'diff', img=img, tint=TINT.get(m, 1.))); objs[(g, m)] = ob
    # stand-in opaque shells so no sky leaks through seams; windows stay open
    LA = [(k, o) for k, o in objs.items() if k[1] in ('panelI', 'solidL')]; VA = [(k, o) for k, o in objs.items() if k[1] not in ('panelI', 'solidL')]
    for ob in S.objects: ob.select_set(False)
    def run(sel, target):
        for ob in S.objects: ob.select_set(False)
        for _, o in sel: 
            o.select_set(True); 
            o.data.color_attributes.active_color = o.data.color_attributes['bake']
            if 'lm' in o.data.uv_layers: o.data.uv_layers.active = o.data.uv_layers['lm']
        bpy.context.view_layer.objects.active = sel[0][1]; bk = S.render.bake; bk.use_pass_direct = True; bk.use_pass_indirect = True; bk.use_pass_color = False; bk.margin = 0; bk.use_clear = True; bk.target = target
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target=target, margin=0, use_clear=True)
    res = {}
    for ph in ('a', 'd'):
        bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0. if ph == 'a' else 3.0; memb.node_tree.nodes['EM'].inputs['Strength'].default_value = 0. if ph == 'a' else 1.0
        for ob, p in emits:
            for n in ob.data.materials[0].node_tree.nodes:
                if n.type == 'EMISSION': n.inputs['Strength'].default_value = p if ph == 'a' else 0.
        S.cycles.samples = spp; run(LA, 'IMAGE_TEXTURES'); px = np.empty(LM*LM*4, np.float32); img.pixels.foreach_get(px); px = px.reshape(LM, LM, 4)[::-1].copy(); np.save(f'{TMP}/lm_{ph}.npy', px); print(ph, 'lightmap', round(time.time()-t0), 's', px[..., :3].max(), flush=True)
        S.cycles.samples = int(spp*2.5); run(VA, 'VERTEX_COLORS')
        for k, o in VA: a = o.data.color_attributes['bake']; v = np.empty(len(a.data)*4, np.float32); a.data.foreach_get('color', v); res[(k, ph)] = v.reshape(-1, 4)[:, :3].astype(float)
        print(ph, 'vertex', round(time.time()-t0), 's', flush=True)
    pickle.dump(res, open(f'{TMP}/vtx.pkl', 'wb')); ao = ext_ao(sc, M, 48); pickle.dump(ao, open(f'{TMP}/ao.pkl', 'wb')); print('ao', round(time.time()-t0), 's')
    return pack(sc, M, LM, ROOT, TMP)
def ext_ao(sc, M, spp):
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = spp; w = bpy.data.worlds.new('w'); S.world = w; w.light_settings.distance = 1.6; objs = []; gi = {}
    st = {'ext_main', 'ext_gh', 'ext_kit', 'door_outer_L', 'door_outer_R', 'mast_base'}
    for (g, m), d in M.items():
        if INT_G(g) or m in ('glass', 'decal', 'glow', 'leaf', 'paint', 'solar', 'drift', 'crater', 'proxy', 'card') or g.startswith('plant') or g in ('cables', 'mast_guys') or g.startswith('breach') or m == 'screen': continue
        piv = np.array(sc.pivot.get(g, (0, 0, 0)), float)
        if g.removesuffix('_s') not in st or g == 'mast_base': gi.setdefault(g, len(gi)); piv = np.array([(gi[g]+1)*200., 0, 0])
        ob = mesh_obj(f'{g}|{m}', d, piv); ob.data.materials.append(material(f'{g}{m}', 'diff')); objs.append(((g, m), ob))
    bpy.ops.mesh.primitive_plane_add(size=8000, location=(0, -.002, 0), rotation=(math.pi/2, 0, 0)); bpy.context.object.data.materials.append(material('gr', 'diff')) if False else None
    for ob in S.objects: ob.select_set(False)
    for _, o in objs: o.select_set(True); o.data.color_attributes.active_color = o.data.color_attributes['bake']
    bpy.context.view_layer.objects.active = objs[0][1]; S.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); out = {}
    for k, o in objs: a = o.data.color_attributes['bake']; v = np.empty(len(a.data)*4, np.float32); a.data.foreach_get('color', v); out[k] = v.reshape(-1, 4)[:, 0].astype(float)
    return out
def enc(x): return np.sqrt(np.clip(x, 0, 1))
def pack(sc, M, LM, ROOT, TMP, SA=1.0, SD=1.0):
    """tone the raw bakes into 0..1 sqrt-encoded maps + vertex arrays"""
    res = pickle.load(open(f'{TMP}/vtx.pkl', 'rb')); ao = pickle.load(open(f'{TMP}/ao.pkl', 'rb')); light = {}; k_a = 1/3.4*SA; k_d = 1/1.6*SD
    for ph, k in (('a', k_a), ('d', k_d)):
        px = np.load(f'{TMP}/lm_{ph}.npy'); mask = px[..., 3] > .5; im = denoise(px[..., :3], mask)*k; print(ph, 'median', np.median(im[mask].mean(-1)), 'p95', np.percentile(im[mask].mean(-1), 95))
        im = enc(im); im = im if ph == 'a' else np.repeat(im.mean(-1, keepdims=True), 3, 2); p = f'{ROOT}/assets/tex/station_lm_{ph}.webp'; Image.fromarray(np.round(im*255).astype(np.uint8)).save(p, quality=92 if ph == 'a' else 88, method=6); print(p, os.path.getsize(p)//1024, 'KB')
    for (g, m), d in M.items():
        if ((g, m), 'a') in res:
            a = smooth_vertex(res[((g, m), 'a')], d)*k_a; b = smooth_vertex(res[((g, m), 'd')], d)*k_d; light[(g, m)] = np.c_[enc(a), enc(b.mean(1))]
        elif (g, m) in ao: v = smooth_vertex(ao[(g, m)][:, None], d, 1); light[(g, m)] = np.c_[np.ones((len(v), 3)), np.clip(v, 0, 1)]
        elif m in ('decal', 'glass') and INT_G(g): light[(g, m)] = nearest(d, M, light, res, sc, g, k_a, k_d)
        elif m in ('leaf', 'membraneI') or g.startswith('breach'): light[(g, m)] = np.tile([.86, .70, .84, .85] if m == 'leaf' else [.75, .72, .68, .6], (len(d['P']), 1))
    pickle.dump(light, open(f'{TMP}/light.pkl', 'wb')); return light
_tree = {}
def nearest(d, M, light, res, sc, g, k_a, k_d):
    """decals borrow light from the lightmap texel / vertex right behind them"""
    from scipy.spatial import cKDTree
    if 't' not in _tree:
        P, L = [], []; lm = [np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'tex', f'station_lm_{p}.webp')).convert('RGB'), np.float32)/255 for p in 'ad']; n = lm[0].shape[0]
        for (g2, m2), e in M.items():
            if not g2.startswith('int_') or m2 not in ('panelI', 'solidL', 'solid'): continue
            piv = np.array(sc.pivot.get(g2, (0, 0, 0)))
            if m2 == 'solid': P.append(e['P']+piv); L.append(np.c_[enc(res[((g2, m2), 'a')]*k_a), enc(res[((g2, m2), 'd')].mean(1)*k_d)]); continue
            for w in ((1/3,)*3, (.6, .2, .2), (.2, .6, .2), (.2, .2, .6), (.45, .45, .1), (.1, .45, .45), (.45, .1, .45)): 
                w = np.array(w)[None, :, None]; p = (e['P'][e['F']]*w).sum(1)+piv; u = (e['L1'][e['F']]*w).sum(1); x = np.clip((u[:, 0]*n).astype(int), 0, n-1); y = np.clip(((1-u[:, 1])*n).astype(int), 0, n-1); P.append(p); L.append(np.c_[lm[0][y, x], lm[1][y, x, 0]])
        _tree['t'] = cKDTree(np.vstack(P)); _tree['L'] = np.vstack(L)
    dist, i = _tree['t'].query(d['P']+np.array(sc.pivot.get(g, (0, 0, 0))), k=12); w = 1/(dist+.02)**2; return (_tree['L'][i]*w[..., None]).sum(1)/w.sum(1, keepdims=True)
