"""Assembles the skinned Heron suit on the UAL armature and writes astronaut.glb.  python3 astronaut_export.py <workdir> <out.glb>"""
import sys, os, pickle, math, subprocess
import numpy as np, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import astronaut_sdf as S
from PIL import Image, ImageDraw, ImageFont
W, OUT = sys.argv[1], sys.argv[2]; UAL = '/home/user/src/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
TQ = int(sys.argv[3]) if len(sys.argv) > 3 else 88
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=UAL); arm = bpy.data.objects['Rig']
for n in ('Mannequin', 'Icosphere'): bpy.data.objects.remove(bpy.data.objects[n])
arm.animation_data_clear()
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
for b in arm.pose.bones: b.matrix_basis.identity()
parts = pickle.load(open(f'{W}/packed.pkl', 'rb'))

def material(name, col=(.8, .8, .8), r=.5, me=0, tex=None, em=None, alpha=1, emt=None):
    k = bpy.data.materials.new(name); k.use_nodes = True; nt = k.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me; k.use_backface_culling = True
    def img(p, cs): i = bpy.data.images.load(p); i.colorspace_settings.name = cs; t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; return t
    if tex:
        c = img(f'{W}/{tex}_color.png', 'sRGB'); nt.links.new(c.outputs[0], b.inputs['Base Color']); Image.open(f'{W}/{tex}_orm.png').resize((1024, 1024), Image.BOX).save(f'{W}/{tex}_orm1k.png'); o = img(f'{W}/{tex}_orm1k.png', 'Non-Color'); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(o.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
        g = bpy.data.node_groups.get('glTF Material Output')
        if not g: g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = g; nt.links.new(sp.outputs['Red'], gn.inputs['Occlusion'])
        n = img(f'{W}/{tex}_normal.png', 'Non-Color'); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    if em: b.inputs['Emission Color'].default_value = (*em, 1); b.inputs['Emission Strength'].default_value = 1
    if emt: t = img(emt, 'sRGB'); nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    if alpha < 1: b.inputs['Alpha'].default_value = alpha; k.surface_render_method = 'BLENDED'
    return k
BONES = [b.name for b in arm.data.bones]
def build(name, geo, mat, parent=arm, prune=1):
    """geo: list of dict(v,n,t,uv,w)"""
    V, N, T, U, WW, o = [], [], [], [], [], 0
    for g in geo:
        n = len(g['v']); V.append(g['v']); N.append(g['n']); T.append(np.asarray(g['t']) + o); U.append(g.get('uv', np.zeros((n, 2)))); w = np.zeros((n, len(BONES)), 'f4')
        for b, x in g['w'].items(): w[:, BONES.index(b)] += np.maximum(x, 0)
        # at most 4 influences, normalised
        k = np.argsort(-w, axis=1)[:, 4:]; np.put_along_axis(w, k, 0, 1); w[w < .004] = 0; w /= w.sum(1, keepdims=True); WW.append(w); o += n
    V, N, T, U, w = np.concatenate(V), np.concatenate(N), np.concatenate(T), np.concatenate(U), np.concatenate(WW)
    # drop degenerate triangles
    a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); T = T[a > 1e-9]
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], T.tolist()); me.validate(verbose=False); uv = me.uv_layers.new(name='UVMap'); li = np.zeros(len(me.loops), 'i4'); me.loops.foreach_get('vertex_index', li); q = U[li].copy(); q[:, 1] = 1 - q[:, 1]; uv.data.foreach_set('uv', q.astype('f4').ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.materials.append(mat); me.normals_split_custom_set_from_vertices(N.astype(float) / np.linalg.norm(N, axis=1, keepdims=True)); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    for j, b in enumerate(BONES):
        ii = np.where(w[:, j] > 0)[0]
        if len(ii):
            g = ob.vertex_groups.new(name=b)
            vals = w[ii, j]
            for x in np.unique(vals.round(3)): g.add(ii[vals.round(3) == x].tolist(), float(x), 'REPLACE')
    ob.parent = parent; m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm; return ob

# --- emissive bits -----------------------------------------------------------
def plate(c, u, v, hu, hv, r, bone, dome=0., seg=5):
    """rounded rectangle facing u x v, optionally domed"""
    c, u, v = np.array(c, float), np.array(u, float), np.array(v, float); u /= np.linalg.norm(u); v -= u * (u @ v); v /= np.linalg.norm(v); n = np.cross(u, v); P = [(0, 0)]
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for a in np.linspace(k * np.pi / 2, (k + 1) * np.pi / 2, seg): P.append((sx * (hu - r) + r * math.cos(a), sy * (hv - r) + r * math.sin(a)))
    P = np.array(P); m = len(P) - 1; X = c + P[:, :1] * u + P[:, 1:] * v; X[0] += n * dome; NN = np.tile(n, (m + 1, 1))
    if dome: NN[1:] += (P[1:, :1] * u / hu + P[1:, 1:] * v / hv) * .6
    return dict(v=X.astype('f4'), n=NN, t=np.array([[0, i + 1, (i + 1) % m + 1] for i in range(m)]), uv=np.stack([P[:, 0] / hu * .5 + .5, .5 - P[:, 1] / hv * .5], 1), w={bone: np.ones(m + 1)})
status = []
for i in range(5):
    z = 1.340 + i * .034; y = S.pack_y(0., z); dy = (S.pack_y(0., z + .001) - S.pack_y(0., z - .001)) / .002
    status.append(plate((0, y - .0024, z), (-1, 0, 0), (0, dy, 1), .0178, .0092, .0018, 'DEF-spine.003'))
lamps = [plate((g * .1985, -.0826, 1.775), (1, 0, 0), (0, 0, 1), .0094, .0150, .0066, 'DEF-spine.003', .003) for g in (1, -1)]
c, s = math.cos(.30), math.sin(.30); wy, wz = 0 * c - .0849 * s, 0 * s + .0849 * c
screen = [plate((.622, .058 + wy, 1.4405 + wz), (1, 0, 0), (0, c, s), .0308, .0218, .0025, 'DEF-forearm.L')]
c, s = math.cos(-.22), math.sin(-.22); yy, zz = -.0278, .006
screen.append(plate((-.018, -.197 + yy * c + zz * s, 1.300 - yy * s + zz * c), (1, 0, 0), (0, s, c), .0352, .0232, .0035, 'DEF-spine.003'))
def screen_art():
    im = Image.new('RGB', (256, 180), (3, 9, 10)); d = ImageDraw.Draw(im); f = lambda z, w='SemiBold': ImageFont.truetype(f'/usr/share/fonts/opentype/inter/InterDisplay-{w}.otf', z); t, l, dim = (120, 214, 205), (214, 226, 84), (38, 92, 92)
    d.text((14, 10), 'O2', font=f(24), fill=t); d.text((242, 8), '87', font=f(30, 'Bold'), fill=l, anchor='ra')
    for i in range(20): d.rectangle([14 + i * 11.6, 46, 22 + i * 11.6, 60], fill=l if i < 17 else dim)
    for k, (n, v) in enumerate((('PWR', .72), ('CO2', .18), ('H2O', .55))):
        y = 78 + k * 24; d.text((14, y), n, font=f(17), fill=t); d.rectangle([66, y + 5, 242, y + 15], fill=(12, 34, 36)); d.rectangle([66, y + 5, 66 + 176 * v, y + 15], fill=t)
    d.line([(14, 158), (242, 158)], fill=dim); 
    p = [(14 + i * 3, 168 + (-9 if i % 19 == 9 else 5 if i % 19 == 10 else 0)) for i in range(77)]; d.line(p, fill=l, width=2); im.save(f'{W}/screen.png')
screen_art()

# close the inner end of each shoulder ball: it shows when the arm reaches forward
for p in parts:
    if not p['name'].startswith('shoulder'): continue
    r0 = np.where(p['st'][:, 0] < .5)[0]; r0 = r0[np.argsort(p['st'][r0, 1])]; sg = 1 if p['side'] == '.L' else -1; ax = np.array([sg, 0, 0.]); c = np.array(S.SH) * [sg, 1, 1]; n = len(p['v'])
    v = [p['v']]; nn = [p['n']]; uv = [p['uv']]; t = [p['t']]; w = {b: [x] for b, x in p['w'].items()}
    d = p['v'][r0] - c; d /= np.linalg.norm(d, axis=1, keepdims=True); prev = r0
    for k, f in enumerate((.5, 0.)):
        q = d.copy(); q[:, 1:] *= f; q[:, 0] = -sg * np.sqrt(np.maximum(1 - (q[:, 1:]**2).sum(1), 0)); v.append((c + q * .1105).astype('f4')); nn.append(q.astype('f4')); uv.append(p['uv'][r0]); cur = np.arange(len(r0)) + n + k * len(r0)
        for b in w: w[b].append(p['w'][b][r0])
        a = np.stack([prev[:-1], prev[1:], cur[1:], cur[:-1]], 1); tr = np.concatenate([a[:, [0, 1, 2]], a[:, [0, 2, 3]]]); V = np.concatenate(v); g = np.einsum('ij,ij->i', np.cross(V[tr[:, 1]] - V[tr[:, 0]], V[tr[:, 2]] - V[tr[:, 0]]), V[tr[:, 0]] - c); tr = tr if g.sum() > 0 else tr[:, ::-1]; t.append(tr); prev = cur
    p['v'], p['n'], p['uv'], p['t'], p['w'] = np.concatenate(v), np.concatenate(nn), np.concatenate(uv), np.concatenate(t), {b: np.concatenate(x) for b, x in w.items()}
# --- meshes ------------------------------------------------------------------
soft = [p for p in parts if p['atlas'] == 'soft']; hard = [p for p in parts if p['atlas'] == 'hard']
M = dict(body=material('body', tex='soft'), hard=material('hard', tex='hard'))
O = [build('body', soft, M['body']), build('hard', hard, M['hard'])]
for i, q in enumerate(status): build(f'status_{i}', [q], material(f'status_{i}', (.01, .012, .005), .35, em=(.72, .85, .10)))
build('lamps', lamps, material('lamp', (.9, .88, .8), .2, em=(1, .93, .80))); build('wrist_screen', screen, material('wrist_screen', (.004, .006, .006), .12, emt=f'{W}/screen.png'))
hd = [p for p in parts if p['name'] in ('head', 'liner', 'hliner')]
for p in hd:
    if p['name'] == 'liner': k = p['st'][:, 0] > p['st'][:, 0].max() - .5; p['v'][k] = p['v'][k].mean(0); p['n'][k] = [0, 0, 1]
def coarse_head():      # quadric decimation tears this thin-hooded mesh, so march it coarsely and shade it with exact normals
    v, f = S.mesh('head', .0072)
    for _ in range(3): g = S.grad('head', v, 4e-4); d = S.value('head', v); v = v - np.clip(d / np.maximum((g * g).sum(1), .3), -.003, .003)[:, None] * g
    f = f[v[f][:, :, 2].mean(1) > 1.588]; u, i = np.unique(f, return_inverse=True); v = v[u]; f = i.reshape(-1, 3); g = S.grad('head', v, 1.5e-3); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    print('head tris', len(f)); return dict(name='head', v=v, n=g, t=f, uv=np.zeros((len(v), 2)), w={'DEF-head': np.ones(len(v))})
hd = [p for p in hd if p['name'] != 'head'] + [coarse_head()]
def head_col(p):
    v = p['v'].astype(float); n = len(v); c = np.tile([.030, .032, .034], (n, 1))
    if p['name'] == 'hliner': c[:] = [.075, .075, .072]
    if p['name'] == 'head':
        o = np.array([S.head_open(*q) for q in v]); c[:] = [.040, .060, .063]; k = np.clip((.004 - o) / .009, 0, 1)[:, None]; face = o < -.004; c = c + (np.array([.120, .070, .047]) - c) * k
        ax = np.abs(v[:, 0]); eye = (np.hypot(ax - .030, v[:, 2] - 1.731) < .0125) & (v[:, 1] < -.070); c[eye] = [.045, .026, .018]; brow = (np.abs(v[:, 2] - 1.748 + .10 * (ax - .02)) < .0045) & (ax > .009) & (ax < .046) & face; c[brow] = [.070, .042, .030]; lip = (np.abs(v[:, 2] - 1.679) < .0075) & (ax < .021) & face; c[lip] = [.115, .055, .042]
        ear = (ax > .068) & (np.hypot(v[:, 1] - .008, v[:, 2] - 1.722) < .034); c[ear] = [.09, .09, .085]; seam = (ax < .0118) & (v[:, 2] > 1.77); c[seam] = [.010, .10, .108]; mic = (v[:, 1] < -.105) & (v[:, 0] < -.016); pass
    return c
hm = material('head_inner', (1, 1, 1), .82); hn = hm.node_tree; va = hn.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Col'; hn.links.new(va.outputs[0], hn.nodes['Principled BSDF'].inputs['Base Color'])
ho = build('head_inner', hd, hm); C = np.concatenate([head_col(p) for p in hd]); at = ho.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1))], 1).astype('f4').ravel()); ho.data.color_attributes.active_color = at
build('visor', [p for p in parts if p['name'] == 'visor'], material('visor', (.10, .065, .025), .04, alpha=.45))
# --- LOD1 --------------------------------------------------------------------
if '--nolod' not in sys.argv:
    e = bpy.data.objects.new('LOD1', None); bpy.context.collection.objects.link(e)
    for ob in O:
        d = ob.copy(); d.data = ob.data.copy(); d.name = ob.name + '_lod1'; bpy.context.collection.objects.link(d); m = d.modifiers.new('dec', 'DECIMATE'); m.ratio = .19; bpy.context.view_layer.objects.active = d
        with bpy.context.temp_override(object=d): bpy.ops.object.modifier_move_to_index(modifier='dec', index=0); bpy.ops.object.modifier_apply(modifier='dec')
        d.parent = arm; print(d.name, len(d.data.polygons))
    bpy.data.objects.remove(e)
print('tris', {o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'})
raw = f'{W}/raw.glb'; bpy.ops.export_scene.gltf(filepath=raw, export_animations=False, export_yup=True, export_influence_nb=4, export_image_format='AUTO')
GT = '/tmp/claude-0/s/263135059510/scratchpad/web/node_modules/.bin/gltf-transform'
def run(*a): r = subprocess.run([GT, *map(str, a)], capture_output=True, text=True); r.returncode and print(r.stdout[-1500:], r.stderr[-1500:])
run('webp', raw, f'{W}/a.glb', '--slots', '{baseColor*,emissive*}', '--quality', TQ, '--effort', 90); run('webp', f'{W}/a.glb', f'{W}/b.glb', '--slots', 'normal*', '--quality', TQ + 3, '--effort', 90)
run('webp', f'{W}/b.glb', f'{W}/c.glb', '--slots', '{metallic*,occlusion*}', '--quality', TQ - 10, '--effort', 90)
run('meshopt', f'{W}/c.glb', OUT, '--level', 'medium'); print({p: round(os.path.getsize(p) / 1e6, 2) for p in (raw, f'{W}/c.glb', OUT)})
