"""Dead explorer rover, half buried. Geometry from NASA's public domain Mars 2020 model; every texture, logo and marking is dropped and
replaced by palette materials picked from the average colour under each face.  python3 tools/blender/props_oldrover.py [--fast]"""
import os; os.environ.setdefault('BAKESIZE', '1024')
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props_lib import *
from mathutils import noise as mn
FAST = '--fast' in sys.argv; reset()
bpy.ops.import_scene.gltf(filepath='/home/user/nasa/nasa-3d-resources/3D Models/Mars 2020 Perseverance Rover/Mars 2020 Perseverance Rover.glb')
bpy.context.scene.frame_set(240); dg = bpy.context.evaluated_depsgraph_get()
FIX = {'aluminum': 'alu', 'aluminum.001': 'alu', 'aluminum.003': 'alu', 'aluminum_black': 'graph', 'aluminum_black.001': 'graph', 'black_krinkle': 'graph', 'brass': 'ti', 'bronze': 'ti', 'copper': 'copper', 'foil_orange': 'gold', 'glass lens': 'lens', 'glass_2': 'lens', 'glass_trans': 'lens', 'gold': 'gold', 'gray_krinkle': 'steel', 'grey_brushed': 'alu', 'gunmetal': 'darksteel', 'gunmetal_dark': 'graph', 'hub': 'ti', 'iron': 'darksteel', 'paint_white_base': 'bone', 'spring': 'copper', 'blades': 'steel', 'array gold trim': 'gold'}
imgs = {}
def img(m):
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and not n.image.name.endswith(('_n', '_r')) and 'foil' not in n.image.name:
            i = n.image
            if i.name not in imgs: a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); imgs[i.name] = a.reshape(i.size[1], i.size[0], 4)
            return imgs[i.name]
SKIP = {'Name_Chips', 'Icosphere', 'calibration_target', 'calibration_target_bracket', 'hinge', 'hazcams_rear_wiring', 'cover_02', 'cover_03', 'microphones', 'microphones.001', 'PIXL_cover_01'}
def classify(rgb):
    r, g, b = rgb; l = .3 * r + .6 * g + .1 * b
    if r > b * 1.55 and l > .16 and r > .3: return 'gold'
    if l > .56: return 'bone'
    if l > .30: return 'alu'
    if l > .14: return 'darksteel'
    return 'graph'
groups = {}; src = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in SKIP and not o.name.startswith(('Cylinder', 'arm_01_pivot', 'arm_02_pivot'))]
for o in src:
    e = o.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e); me.transform(e.matrix_world); uv = me.uv_layers.active; mats = list(me.materials); names = ['bone']; pick = []
    for p in me.polygons:
        m = mats[p.material_index] if p.material_index < len(mats) else None; n = m.name if m else 'gunmetal'
        if n in ('transparent', 'clear'): q = None
        elif n in FIX: q = FIX[n]
        else:
            a = img(m) if m else None
            if a is None or not uv: q = 'bone'
            else: u = np.mean([uv.data[i].uv[:] for i in p.loop_indices], 0); x = a[int(u[1] % 1 * a.shape[0]) % a.shape[0], int(u[0] % 1 * a.shape[1]) % a.shape[1]]; q = classify(x[:3])
        pick.append(q)
    g = 'wheels' if o.name.startswith('Wheels') else 'hi' if o.name in ('Body', 'top', 'head', 'Mastcam_Z_cams', 'NavCams', 'lens', 'antenna_hg', 'antenna_lg', 'bottom.002') else 'mid'
    groups.setdefault(g, []).append((me, pick))
RATIO = dict(wheels=.21, hi=.75, mid=.27); k = Kit(3); k.node('oldrover_body')
TILT = Matrix.Rotation(radians(5), 4, 'X') @ Matrix.Rotation(radians(-8), 4, 'Z')
for g, items in groups.items():
    bm = bmesh.new(); lay = bm.faces.layers.int.new('m'); order = sorted({q for _, pk in items for q in pk if q})
    for me, pk in items:
        n0 = len(bm.faces); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for i, q in enumerate(pk): bm.faces[n0 + i][lay] = order.index(q) if q else -1
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[lay] < 0], context='FACES'); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0006); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.0004)
    me = bpy.data.meshes.new(g)
    for q in order: me.materials.append(bpy.data.materials.new('t_' + q))
    for f in bm.faces: f.material_index = f[lay]
    bm.to_mesh(me); ob = bpy.data.objects.new(g, me); bpy.context.scene.collection.objects.link(ob); md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = RATIO[g]; md.use_collapse_triangulate = True
    m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); V = [(v.co.x, v.co.z, -v.co.y) for v in m2.vertices]
    parts = {}
    seen = set()
    for p in m2.polygons:
        key = frozenset(p.vertices)
        if len(key) < 3 or key in seen: continue
        seen.add(key); parts.setdefault(p.material_index, []).append(tuple(p.vertices))
    # shade per mesh island group by angle; keep all faces in one add per material so normals smooth inside a material
    for mi, F in parts.items():
        used = {}; VV = []
        for f in F:
            for c in f:
                if c not in used: used[c] = len(VV); VV.append(V[c])
        with k.at(T(0, -.16, 0) @ TILT): k.add(VV, [tuple(used[c] for c in f) for f in F], order[mi], 38, tint=.3 + .4 * (mi % 2))
    print(g, len(m2.polygons))
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
# wind drifts: a long tail on the lee side and skirts round the wheels, sunk edges so they melt into the terrain
k.node('oldrover_drift')
def drift(cx, cz, rx, rz, h, yaw, seed, n=32, m=18):  # wind tail: steep-ish nose, long feathered lee side, slope is zero at the rim
    cy, sy = cos(yaw), sin(yaw)
    def f(u, v):
        a = u * tau; wob = 1 + .10 * sin(a * 2 + seed) + .06 * sin(a * 3 + seed * 2.3); q = v * wob; lx = cos(a) * q; lz = sin(a) * q; stretch = 1.0 if lx < 0 else 1.9
        x = lx * rx * stretch; z = lz * rz * (1 - .30 * max(0, lx)); e = max(0, 1 - v * v); y = h * e * e * (1 + .10 * sin(x * 9 + seed + z * 3)) - .035 * v ** 6 - .004
        return (cx + x * cy + z * sy, y, cz - x * sy + z * cy)
    k.grid(lambda u, v: f(1 - u, max(.02, v)), n, m, 'soil', closed_u=True, ang=80)
drift(1.12, 1.22, .62, .50, .26, -.4, 1); drift(-1.12, 1.18, .46, .40, .13, -.4, 5); drift(1.15, .05, .50, .44, .17, -.4, 9); drift(1.10, -1.15, .52, .44, .20, -.4, 14); drift(.25, .30, 1.15, .85, .13, -.35, 21, 40, 20); drift(-1.1, -.1, .42, .38, .09, -.4, 31)
k.build(); bk = f'{TMP}/oldrover_bake.png'
if not FAST: os.environ['BAKEQ'] = '66'; k.bake(bk, 1024, dist=.5, tight=.05, samples=int(os.environ.get('SPP', 40)), skydist=1.5)
k.export(f'{ROOT}/assets/models/oldrover.glb', bk if not FAST else None)
