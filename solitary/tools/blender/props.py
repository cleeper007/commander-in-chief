"""Hand props, crates, relay, beacon, cargo pod and wreckage.  python3 tools/blender/props.py [--fast]
Held tools: origin at the grip, +Y along the handle toward the thumb, +Z away from the forearm. Everything else stands on y=0."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props_lib import *
from mathutils import noise as mn
FAST = '--fast' in sys.argv; reset(); k = Kit(11); RX = R('X', 90)
def nz(x, y, z=0): return mn.noise(Vector((x, y, z)))

# ------------------------------------------------------------ tools
k.node('drill')  # core drill: pistol grip, planetary body, fluted bit
k.tube([(0, -.075, -.012), (0, .0, .0), (0, .055, .006)], [.021, .0195, .022], 'rubber', 10); k.box((.040, .022, .075), (0, -.088, -.006), 'graph', .006, 2); k.box((.056, .052, .098), (0, -.122, -.004), 'graph', .009, 2); k.box((.058, .010, .100), (0, -.104, -.004), 'lime', .003); k.decal('cell', (.0285, -.124, -.004), (1, 0, 0), .070); k.box((.014, .032, .012), (0, .028, .027), 'red', .003)
with k.at(T(0, .092, 0) @ RX):
    k.lathe([(0, -.095), (.024, -.095), (.034, -.088), (.036, -.07), (.036, -.02), (.041, -.012), (.041, .055), (.036, .064), (.033, .10), (.026, .112), (.026, .128), (0, .128)], 'bone', 18, ang=35, edge=(1, 4, 6, 8)); [k.lathe([(.0365, 0), (.038, .001), (.038, .004), (.0365, .005)], 'graph', 18, T(0, -.066 + i * .010, 0)) for i in range(5)]; k.lathe([(.0415, .0), (.0422, .002), (.0422, .02), (.0415, .022)], 'teal', 18, T(0, .008, 0))
    k.lathe([(.020, .128), (.023, .132), (.023, .158), (.012, .172), (0, .172)], 'darksteel', 12, edge=(1, 2)); k.cyl((0, .17, 0), (0, .40, 0), .0085, 'steel', 10)
    for h in range(2): k.tube([(cos(h * pi + i * .7) * .0095, .185 + i * .0066, sin(h * pi + i * .7) * .0095) for i in range(31)], .0028, 'steel', 4)
    k.lathe([(.0085, .392), (.0125, .397), (.0125, .415), (.010, .418), (.0065, .412), (0, .41)], 'ti', 12, edge=(1, 2))
k.tube([(.036, .095, .055), (.075, .10, .058), (.125, .10, .058)], [.009, .010, .010], 'graph', 8); k.tube([(.070, .1, .058), (.130, .1, .058)], .0155, 'rubber', 10); k.lathe([(.041, -.012), (.045, -.010), (.045, .010), (.041, .012)], 'graph', 16, T(0, .092, .062) @ RX); k.decal('gauge', (0, .092 + .001, -.0955), (0, 0, -1), .034); k.decal('n06', (.0412, .096, -.045), (1, 0, 0), .04); k.box((.012, .008, .02), (0, .136, .02), 'led', .002)

k.node('hammer')  # long geology hammer with pry end
k.tube([(0, -.10, 0), (0, -.02, 0), (0, .07, 0)], [.0165, .0150, .0165], 'rubber', 10); [k.lathe([(.0165, -.003), (.018, 0), (.0165, .003)], 'rubber', 10, T(0, -.085 + i * .022, 0)) for i in range(8)]; k.tube([(0, .06, 0), (0, .24, 0)], .0085, 'steel', 8, squash=(1.0, 1.35)); k.box((.028, .040, .036), (0, .245, 0), 'steel', .005)
k.box((.026, .026, .045), (0, .245, .036), 'steel', .005); k.box((.030, .030, .012), (0, .245, .062), 'steel', .003); k.tube([(0, .25, -.012), (0, .252, -.05), (0, .240, -.10), (0, .218, -.135)], [.012, .0105, .0075, .003], 'steel', 6, squash=(1.4, .8)); k.lathe([(.017, 0), (.019, .004), (.013, .012), (0, .014)], 'teal', 10, T(0, -.10, 0) @ R('X', 180)); k.tube([(0, -.112, 0), (.012, -.15, .01), (-.004, -.175, .012), (-.014, -.15, .004), (0, -.112, 0)], .0025, 'web_t', 5)

k.node('welder')  # beam welder with heat shield
k.tube([(0, -.07, -.01), (0, .055, .004)], .0195, 'rubber', 10); k.box((.012, .030, .012), (0, .03, .025), 'red', .003); k.box((.044, .058, .17), (0, .085, .02), 'bone', .012, 2); k.box((.046, .012, .10), (0, .117, -.005), 'graph', .004); [k.box((.049, .030, .004), (0, .088, -.045 + i * .011), 'alu', .001) for i in range(6)]
with k.at(T(0, .088, .10) @ RX): k.lathe([(.020, 0), (.022, .004), (.022, .03), (.015, .045), (.015, .09), (.010, .10), (.0075, .125), (.005, .124), (.005, .10), (0, .10)], 'ceram', 14, edge=(1, 5)); k.lathe([(.0155, .05), (.018, .052), (.018, .058), (.0155, .06)], 'copper', 14); k.lathe([(.0155, .066), (.018, .068), (.018, .074), (.0155, .076)], 'copper', 14)
k.plate([(-.05, -.02), (.05, -.02), (.055, .03), (.04, .06), (-.04, .06), (-.055, .03)], .003, 'graph', [(0, 0, .0215)], m=T(0, .088, .125)); k.loom([(0, -.07, -.012), (0, -.12, -.03), (.03, -.19, -.05), (.02, -.27, -.03)], .007, 'cable_o', fil=.04); k.decal('hot', (.0222, .083, .06), (1, 0, 0), .05); k.decal('volt', (-.0222, .083, .06), (-1, 0, 0), .05); k.box((.01, .006, .016), (0, .124, .03), 'led', .001)

k.node('scoop')
k.tube([(0, -.22, 0), (0, .30, 0)], .0115, 'alu', 10); k.tube([(0, -.06, 0), (0, .08, 0)], .0155, 'rubber', 10); k.tube([(-.045, -.235, 0), (.045, -.235, 0)], .0125, 'rubber', 8); k.cyl((0, -.235, 0), (0, -.20, 0), .015, 'graph', 10); k.cyl((0, .28, 0), (0, .33, 0), .015, 'graph', 10)
def sc(off):
    def f(u, v): a = (u - .5) * 2.6; y = .33 + v * .15; r = .052 * (1 - .15 * v ** 3) + off; w = 1 - .9 * max(0, v - .75) / .25 * abs(u - .5) * 2 * .35; return (sin(a) * r * w, y, .045 - cos(a) * r * .75)
    return f
k.grid(sc(0), 12, 8, 'steel', two=False); k.grid(lambda u, v: sc(.003)(1 - u, v), 12, 8, 'steel'); k.tube([sc(.0015)(u / 12, 1) for u in range(13)], .0024, 'steel', 5); k.tube([sc(.0015)(0, v / 8) for v in range(9)], .0024, 'steel', 5); k.tube([sc(.0015)(1, v / 8) for v in range(9)], .0024, 'steel', 5)
def bk(u, v): a = (u - .5) * 2.6; r = .053 * v; return (sin(a) * r, .332, .045 - cos(a) * r * .75 - (1 - v) * .02)
k.grid(bk, 12, 3, 'steel_2s'); 
for i in range(9): k.box((.0004 + .009, .0012, .0008), (0, .10 + i * .02, .0116), 'lime' if i % 2 else 'graph', 0)

# ------------------------------------------------------------ consumables
k.node('patch_roll')
def roll(r0, r1, w, mat, turns=3.4, n=70, m=Matrix.Identity(4)):
    P = [(cos(tau * turns * i / n) * (r0 + (r1 - r0) * i / n), sin(tau * turns * i / n) * (r0 + (r1 - r0) * i / n)) for i in range(n + 1)]; V, F = [], []
    for (a, b) in P: V += [(-w / 2, b, a), (w / 2, b, a)]
    for i in range(n): F.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    with k.at(m): k.add(V, F, mat + '_2s', 60)
roll(.012, .058, .20, 'carbon', m=T(0, .064, 0)); roll(.0600, .0615, .20, 'lime', 1.0, 28, m=T(0, .064, 0)); k.box((.20, .003, .11), (0, .0035, .075), 'carbon', .001); k.box((.20, .0035, .02), (0, .0065, .125), 'lime', .001)
k.decal('patch', (0, .064 + .0445, .0445), (0, 1, 1), .16, bend=None, off=-.0005 + .002); [k.strap([(x, .064 + cos(a) * .0635, sin(a) * .0635) for a in [tau * i / 20 for i in range(21)]], .018, .002, 'web_t', side=(1, 0, 0), fil=0) for x in (-.075, .075)]

def bag(name, dec, mat, w, h, d, fill, seed, top=True):
    k.node(name)
    def f(sgn):
        def g(u, v):
            a, b = u * 2 - 1, v; prof = min(1, (b / .10)) ** .5 * (1 - max(0, (b - .62) / .38) ** 1.4); bul = d / 2 * (1 - abs(a) ** 3.2) * prof * (1 + .10 * nz(a * 2.5 + seed, b * 4)); wr = .004 * nz(a * 9 + seed, b * 8, sgn) + .0025 * nz(a * 20, b * 22 + seed)
            return (sgn * a * w / 2 * (1 - .05 * prof), b * h, sgn * (max(.0012, bul + wr * prof)))
        return g
    k.grid(f(1), 16, 18, mat); k.grid(f(-1), 16, 18, mat); k.box((w * .99, .013, .007), (0, h - .004, 0), 'teal', .002); k.box((w * .99, .010, .005), (0, .004, 0), mat, .002)
    k.decal(dec, (0, h * .52, d * .50), (0, .12, 1), w * .62, off=.0035); k.tube([(-w * .22, h, 0), (-w * .18, h + .035, 0), (w * .18, h + .035, 0), (w * .22, h, 0)], .004, 'web', 6, fil=.02)
bag('sample_bag', 'sample', 'canvas', .16, .22, .075, 1, 1.3); bag('clay_bag', 'clay', 'canvas_t', .27, .36, .17, 1, 4.7)
bag('ration', 'ration', 'foil', .19, .25, .055, 1, 8.1)

k.node('water_can'); k.box((.17, .30, .26), (0, .152, 0), 'bone', .035, 3)
for s in (1, -1): k.plate(k.rrect(.17, .17, .03), .006, 'bone', m=T(.086 * s, .145, 0) @ R('Y', 90)); k.decal('water', (.0895 * s, .155, 0), (s, 0, 0), .15)
k.tube([(0, .29, -.10), (0, .345, -.09), (0, .345, .02), (0, .29, .035)], .0125, 'graph', 10, fil=.025); k.tube([(0, .345, -.075), (0, .345, .005)], .0165, 'rubber', 10); k.lathe([(.028, 0), (.030, .004), (.030, .02), (.026, .025), (0, .026)], 'teal', 14, T(0, .300, .085)); k.lathe([(.014, 0), (.012, .02), (.010, .02), (0, .012)], 'steel', 10, T(0, .323, .085)); k.box((.176, .015, .266), (0, .012, 0), 'rubber', .006); [k.box((.172, .012, .262), (0, .06 + i * .19, 0), 'bone', .004) for i in range(2)]

k.node('oxygen_bottle'); k.lathe([(0, .012), (.05, .012), (.070, .025), (.076, .05), (.076, .42), (.070, .455), (.048, .485), (.024, .497), (.024, .52), (0, .52)], 'teal', 22, ang=45); k.lathe([(.060, 0), (.079, .0), (.081, .006), (.081, .05), (.077, .054)], 'rubber', 22); 
for y in (.085, .40): k.lathe([(.0765, 0), (.0785, .002), (.0785, .010), (.0765, .012)], 'bone', 22, T(0, y, 0))
k.decal('oxygen', (0, .245, .076), (0, 0, 1), .15, bend=.0765); k.decal('cairn_w', (0, .345, .076), (0, 0, 1), .035, bend=.0765); k.box((.05, .045, .05), (0, .54, 0), 'steel', .006); k.cyl((.025, .54, 0), (.06, .54, 0), .011, 'steel', 8); k.lathe([(.022, 0), (.024, .003), (.024, .012), (.02, .015), (0, .015)], 'red', 12, T(.058, .54, 0) @ R('Z', -90)); k.lathe([(.024, 0), (.024, .018), (.021, .020)], 'alu', 16, T(0, .545, .025) @ RX); k.decal('gauge', (0, .545, .0445), (0, 0, 1), .042)
k.tube([(-.05, .485, 0), (-.07, .52, 0), (-.07, .60, 0), (.07, .60, 0), (.07, .56, 0), (.066, .47, 0)], .009, 'graph', 8, fil=.025); k.cyl((-.025, .54, 0), (-.045, .54, 0), .012, 'copper', 8)

k.node('battery_cell'); k.box((.16, .22, .10), (0, .115, 0), 'graph', .010, 2); k.box((.166, .03, .106), (0, .018, 0), 'rubber', .006); k.box((.150, .018, .092), (0, .232, 0), 'darksteel', .005); 
for s in (1, -1): k.lathe([(.013, 0), (.013, .010), (.008, .011), (.008, .017), (0, .018)], 'copper', 12, T(.045 * s, .240, 0)); [k.box((.004, .15, .008), (.081 * s, .125, -.036 + i * .018), 'alu', .001) for i in range(5)]
k.tube([(-.055, .23, 0), (-.055, .275, 0), (.055, .275, 0), (.055, .23, 0)], .0075, 'graph', 8, fil=.02); k.decal('cell', (0, .125, .050), (0, 0, 1), .135); [k.box((.010, .006, .003), (-.045 + i * .014, .195, .0505), 'led', .001) for i in range(4)]; k.decal('barcode', (0, .125, -.050), (0, 0, -1), .09)

k.node('circuit'); k.box((.17, .010, .12), (0, .012, 0), 'graph', .002); k.decal('pcb', (0, .017, 0), (0, 1, 0), .16, up=(0, 0, -1), h=.112, off=.0006)
for x, z, w, d, h, m in ((-.04, -.015, .032, .032, .006, 'plastic'), (.025, -.03, .022, .018, .005, 'plastic'), (.05, .015, .03, .016, .012, 'alu'), (-.055, .035, .014, .010, .004, 'plastic'), (-.02, .035, .012, .012, .004, 'plastic'), (.01, .01, .018, .026, .005, 'plastic'), (.06, -.035, .010, .02, .008, 'gold')): k.box((w, h, d), (x, .0175 + h / 2, z), m, .001)
for i in range(5): k.cyl((-.065 + i * .011, .0175, -.045), (-.065 + i * .011, .030, -.045), .0042, 'alu', 8)
for s in (1, -1): k.box((.012, .022, .125), (.086 * s, .015, 0), 'alu', .003); k.box((.018, .010, .03), (.093 * s, .022, .025), 'lime', .003)
k.box((.12, .012, .014), (0, .021, .056), 'bone', .002); [k.box((.004, .008, .004), (-.05 + i * .0125, .024, .064), 'gold', .0008) for i in range(9)]

k.node('cable_spool')
with k.at(T(0, .14, 0) @ R('Z', 90)):
    for y in (-.075, .067): k.lathe([(.035, 0), (.132, 0), (.138, .003), (.138, .007), (.132, .010), (.035, .010)], 'graph', 24, T(0, y, 0), edge=(1, 3))
    k.lathe([(.034, -.09), (.045, -.09), (.045, .09), (.034, .09)], 'alu', 16)
    for l in range(5):
        for i in range(9 - l % 2): k.ring((0, -.057 + i * .0142 + (l % 2) * .0071, 0), (0, 1, 0), .058 + l * .0125, .0068, 'cable_o' if (l < 4) else 'cable_o', 16 + l * 2, 4) if l > 2 or i in (0, 8, 7) else None
    k.loom([(.112, .03, 0), (.112, .035, .03), (.10, .05, .075)], .0066, 'cable_o', fil=.02)
    k.lathe([(0, 0), (.016, 0), (.016, .03), (0, .03)], 'copper', 10, T(.10, .05, .075) @ R('X', 70))
k.tube([(-.10, .14, 0), (-.105, .14, .02), (-.105, .0125, .12), (.105, .0125, .12), (.105, .14, .02), (.10, .14, 0)], .0085, 'graph', 8, fil=.03); k.tube([(-.105, .14, 0), (-.105, .0125, -.12), (.105, .0125, -.12), (.105, .14, 0)], .0085, 'graph', 8, fil=.03); k.tube([(-.105, .15, 0), (-.105, .31, 0), (.105, .31, 0), (.105, .15, 0)], .0085, 'graph', 8, fil=.03); k.tube([(-.05, .31, 0), (.05, .31, 0)], .0135, 'rubber', 10)
for s in (1, -1): k.lathe([(.022, 0), (.024, .004), (.020, .010), (0, .011)], 'teal', 12, T(.092 * s, .14, 0) @ R('Z', -90 * s))

k.node('seed_tray'); k.box((.36, .012, .24), (0, .008, 0), 'plastic', .004)
for s in (1, -1): k.box((.36, .062, .008), (0, .034, .120 * s), 'bone', .003); k.box((.008, .062, .24), (.180 * s, .034, 0), 'bone', .003); k.box((.03, .012, .08), (.192 * s, .058, 0), 'graph', .004)
k.grid(lambda u, v: ((u - .5) * .35, .046 + .006 * nz(u * 9, v * 7), (.5 - v) * .23), 16, 12, 'soil'); [k.box((.004, .024, .23), (-.06 + i * .12, .044, 0), 'plastic', .001) for i in range(2)]; [k.box((.35, .024, .004), (0, .044, 0), 'plastic', .001)]
for i in range(6):
    for j in range(4):
        x, z = -.147 + i * .0588, -.088 + j * .0587; q = k.rng.random(); 
        if q < .12: continue
        hgt = .018 + .03 * q; k.tube([(x, .044, z), (x + .003, .044 + hgt, z + .002)], .0011, 'leaf', 4)
        for a in range(2 + int(q * 3)):
            an = a * tau / (2 + int(q * 3)) + q * 5; L = .012 + .016 * q; c, s_ = cos(an), sin(an); b = Vector((x + .003, .043 + hgt, z + .002)); lf = lambda u, v: b + Vector((c * L * v + -s_ * (u - .5) * L * .75 * sin(pi * min(1, v * .93 + .05)), L * (.55 * v - .5 * v * v), s_ * L * v + c * (u - .5) * L * .75 * sin(pi * min(1, v * .93 + .05)))); k.grid(lf, 2, 4, 'leaf_2s')
k.decal('seeds', (0, .036, .1245), (0, 0, 1), .10)

# ------------------------------------------------------------ relay unit (hero)
def tripod_leg(L=1.05):  # along -Y from the hinge, folded straight down; two telescoping tubes + spreader foot
    k.box((.034, .06, .028), (0, -.015, 0), 'graph', .005); k.cyl((-.024, 0, 0), (.024, 0, 0), .009, 'steel', 8); k.tube([(0, -.03, 0), (0, -L * .56, 0)], .0145, 'carbon', 10); k.lathe([(.0145, 0), (.020, .004), (.020, .045), (.0145, .05)], 'graph', 10, T(0, -L * .56 - .012, 0)); k.box((.012, .034, .018), (.020, -L * .56 + .014, 0), 'lime', .003); k.tube([(0, -L * .55, 0), (0, -L * .96, 0)], .0105, 'alu', 8)
    k.lathe([(.011, .03), (.016, .02), (.016, .0), (.006, -.05), (0, -.055)], 'steel', 10, T(0, -L * .97, 0)); k.lathe([(.016, .006), (.038, .003), (.038, -.003), (.016, -.004)], 'graph', 12, T(0, -L * .965, 0))
def dish_shape(r=.36, seg=48):  # segmented petal dish facing +Z, vertex at origin
    f = .30 * r * 2; z = lambda q: q * q / (4 * f)
    P = [(0, .004)] + [(q * r, z(q * r)) for q in (.12, .3, .5, .7, .86, 1)]; k.lathe([(a, b) for a, b in reversed(P)], 'white', seg, RX, 60); k.lathe([(a, b - .006) for a, b in P], 'graph', seg, RX, 60); k.lathe([(r - .001, z(r) - .008), (r + .005, z(r) - .004), (r + .005, z(r) + .003), (r - .001, z(r) + .003)], 'teal', seg, RX, 40, edge=(1,))
    for i in range(10): a = tau * i / 10; k.tube([(cos(a) * q * r, sin(a) * q * r, z(q * r) + .0012) for q in (.16, .4, .65, .99)], .0016, 'graph', 4); k.tube([(cos(a) * q * r, sin(a) * q * r, z(q * r) - .012) for q in (.10, .4, .7, .96)], .005, 'alu', 5)
    for i in range(3): a = tau * i / 3 + .52; k.tube([(cos(a) * r * .72, sin(a) * r * .72, z(r * .72)), (cos(a) * .022, sin(a) * .022, f + .01)], .0045, 'carbon', 6)
    k.lathe([(0, f - .022), (.018, f - .02), (.030, f + .0), (.030, f + .03), (.022, f + .045), (0, f + .046)], 'bone', 14, RX, edge=(2,)); k.lathe([(.0302, f + .008), (.0315, f + .009), (.0315, f + .016), (.0302, f + .017)], 'teal', 14, RX)
    k.lathe([(.05, -.03), (.065, -.022), (.065, .006), (.045, .012)], 'graph', 16, RX)
def relay_body():  # electronics box, origin at its base centre
    k.box((.26, .30, .17), (0, .155, 0), 'bone', .014, 2); k.box((.27, .05, .18), (0, .028, 0), 'graph', .008); k.box((.27, .04, .18), (0, .295, 0), 'graph', .008); [k.box((.010, .19, .012), (.134 * s, .165, -.06 + i * .03), 'alu', .002) for i in range(5) for s in (1, -1)]
    k.decal('relay_g', (0, .195, .085), (0, 0, 1), .19); k.decal('cairn', (.085, .115, .085), (0, 0, 1), .045); k.decal('keys', (-.045, .115, .085), (0, 0, 1), .10); k.box((.012, .012, .006), (.03, .135, .087), 'led', .001); k.decal('volt', (0, .16, -.085), (0, 0, -1), .12); k.decal('hazard_t', (0, .245, .0855), (0, 0, 1), .24, h=.018)
    for x in (-.07, .0, .07): k.lathe([(.016, 0), (.016, .02), (.011, .021), (.011, .028), (0, .028)], 'steel', 10, T(x, .02, -.08) @ R('X', -90))
k.node('relay_deployed')
HY = .98; k.lathe([(.055, -.03), (.075, -.02), (.080, .0), (.080, .02), (.060, .032), (.03, .034)], 'graph', 18, T(0, HY, 0), edge=(1, 3)); k.tube([(0, HY - .02, 0), (0, HY - .26, 0)], .020, 'alu', 10); k.lathe([(.032, 0), (.036, .006), (.036, .03), (.032, .036)], 'teal', 12, T(0, HY - .25, 0))
with k.at(T(0, HY - .60, 0)): k.tube([(0, .30, 0), (0, .37, 0)], .013, 'steel', 8); relay_body()
k.loom([(0, HY - .56, -.105), (.02, HY - .50, -.16), (.03, HY - .2, -.10), (.02, HY + .02, -.075), (.02, HY + .10, -.06)], .006, 'cable', fil=.05); k.loom([(.07, HY - .56, -.105), (.12, HY - .66, -.16), (.16, .06, -.22), (.20, .008, -.30), (.34, .008, -.36)], .007, 'cable_o', fil=.06)
LEGA = 27.0
for i in range(3):
    a = 60 + i * 120; k.node(f'leg_{i}', 'relay_deployed', (sin(radians(a)) * .066, HY, cos(radians(a)) * .066), R('Y', a) @ R('X', -LEGA)); k.node(f'leg_{i}_pose', f'leg_{i}', use=True) if 0 else None; tripod_leg((HY + .0) / cos(radians(LEGA)))
k.use('relay_deployed')
for i in range(3): a = radians(60 + i * 120); k.tube([(sin(a) * .035, HY - .235, cos(a) * .035), (sin(a) * .235, HY - .335, cos(a) * .235)], .0055, 'alu', 6)
k.node('dish_az', 'relay_deployed', (0, HY + .035, 0)); k.lathe([(.055, 0), (.060, .004), (.060, .04), (.045, .05), (0, .05)], 'graph', 18, edge=(2,)); k.box((.11, .03, .07), (0, .055, 0), 'graph', .008)
for s in (1, -1): k.plate([(-.035, 0), (.035, 0), (.022, .15), (-.022, .15)], .010, 'alu', [(0, .125, .010), (0, .06, .013)], m=T(.052 * s, .055, 0) @ R('Y', 90))
k.box((.05, .06, .05), (-.085, .11, 0), 'bone', .008); k.lathe([(.0605, .012), (.062, .013), (.062, .020), (.0605, .021)], 'lime', 18)
k.node('dish_el', 'dish_az', (0, .18, 0)); k.cyl((-.075, 0, 0), (.075, 0, 0), .011, 'steel', 10); k.box((.075, .07, .06), (0, 0, .01), 'graph', .008); k.box((.05, .05, .10), (0, -.005, -.07), 'bone', .010); k.decal('n06', (.0255, -.005, -.07), (1, 0, 0), .035)
with k.at(T(0, 0, .055)): dish_shape()
k.node('relay_packed')  # origin on the wearer's pack face; load extends to -Z
with k.at(T(0, -.12, -.115)):
    k.box((.34, .52, .012), (0, .05, .098), 'graph', .005); [k.tube([(.15 * s, -.22, .095), (.15 * s, .34, .095)], .011, 'alu', 8) for s in (1, -1)]; [k.strut((-.15, y, .095), (.15, y, .095), .009, 'alu', 6) for y in (-.18, .12, .32)]
    with k.at(T(0, -.20, 0)): relay_body()
    with k.at(T(0, .23, -.06) @ R('X', 180)):  # dish carried flat against the box, face out
        pass
    with k.at(T(0, .10, -.115) @ R('Y', 180)): dish_shape(.30, 36)
    for i, x in enumerate((-.185, .185, 0)):
        with k.at(T(x, .42 if x else .40, .02 if x else .05)): tripod_leg(.80)
    [k.strap([(-.20, y, .06), (-.21, y, -.02), (-.14, y, -.10), (.14, y, -.10), (.21, y, -.02), (.20, y, .06)], .03, .003, 'web_t', side=(0, 1, 0), fil=.04) for y in (-.12, .06)]
    k.tube([(-.07, .33, .095), (-.07, .40, .08), (.07, .40, .08), (.07, .33, .095)], .009, 'rubber', 8, fil=.03); k.box((.10, .10, .09), (0, .16, .03), 'graph', .010)

# ------------------------------------------------------------ pad beacon
k.node('pad_beacon'); k.lathe([(0, 0), (.13, 0), (.145, .008), (.145, .022), (.11, .040), (.085, .048), (.085, .15), (.092, .156), (.092, .172), (.07, .180), (0, .18)], 'bone', 20, ang=40, edge=(1, 2, 3, 6, 7)); k.lathe([(.0855, .07), (.087, .072), (.087, .10), (.0855, .102)], 'teal', 20); k.lathe([(.068, .178), (.068, .20), (.066, .245), (.052, .275), (.025, .288), (0, .29)], 'beacon_light', 20, ang=60)
for i in range(4): a = tau * i / 4 + .4; k.tube([(cos(a) * .080, .172, sin(a) * .080), (cos(a) * .080, .27, sin(a) * .080), (cos(a) * .045, .312, sin(a) * .045), (0, .316, 0)], .005, 'graph', 6, fil=.03); a += .4; k.box((.05, .010, .03), (cos(a) * .15, .008, sin(a) * .15), 'graph', .003, rot=R('Y', -math.degrees(a))); k.bolt((cos(a) * .158, .013, sin(a) * .158), (0, 1, 0), .008)
k.loom([(.085, .06, 0), (.12, .06, .02), (.17, .012, .05), (.26, .008, .02), (.33, .008, .08)], .006, 'cable_o', fil=.04); k.decal('emblem', (0, .125, .0855), (0, 0, 1), .045, bend=.0855); k.box((.03, .02, .012), (0, .06, .086), 'graph', .003); k.box((.008, .008, .004), (0, .06, .093), 'red', .001)

# ------------------------------------------------------------ crate
k.node('crate'); W, H, D = .80, .46, .56
k.box((W - .02, .02, D - .02), (0, .035, 0), 'graph', .004)
for s in (1, -1): k.box((W - .04, H - .10, .016), (0, .235, (D / 2 - .012) * s), 'bone', .004); k.box((.016, H - .10, D - .04), ((W / 2 - .012) * s, .235, 0), 'bone', .004)
for sx in (1, -1):
    for sz in (1, -1): k.box((.045, H - .06, .045), ((W / 2 - .018) * sx, .225, (D / 2 - .018) * sz), 'graph', .010, 2); k.box((.07, .03, .07), ((W / 2 - .04) * sx, .015, (D / 2 - .04) * sz), 'rubber', .008)
for y in (.05, .405): [k.box((W, .035, .035), (0, y, (D / 2 - .010) * s), 'graph', .006) for s in (1, -1)]; [k.box((.035, .035, D), ((W / 2 - .010) * s, y, 0), 'graph', .006) for s in (1, -1)]
for x in (-.22, 0, .22): [k.box((.018, .32, .010), (x, .23, (D / 2 - .001) * s), 'bone', .003) for s in (1, -1)]
k.decal('cargo', (-.11, .27, D / 2 - .003), (0, 0, 1), .18); k.decal('emblem', (.11, .25, D / 2 - .003), (0, 0, 1), .13); k.decal('station', (-.11, .19, D / 2 - .003), (0, 0, 1), .18); k.decal('cargo', (0, .25, -D / 2 + .003), (0, 0, -1), .19); k.decal('barcode', (.33, .33, D / 2 - .003), (0, 0, 1), .07)
for s in (1, -1): k.tube([(W / 2 * s, .30, -.09), ((W / 2 + .045) * s, .30, -.08), ((W / 2 + .045) * s, .30, .08), (W / 2 * s, .30, .09)], .010, 'graph', 8, fil=.02); k.tube([((W / 2 + .045) * s, .30, -.055), ((W / 2 + .045) * s, .30, .055)], .0145, 'rubber', 8); k.decal('lift', (W / 2 * s - .003 * s, .20, 0), (s, 0, 0), .14)
k.box((W - .06, .03, D - .06), (0, .06, 0), 'rubber', .004)
for i, (x, z, w, h, d, m) in enumerate(((-.22, .08, .24, .22, .24, 'quilt'), (.06, .10, .22, .26, .22, 'bone'), (.26, -.02, .14, .20, .34, 'canvas_t'), (-.10, -.14, .40, .18, .16, 'canvas'))): k.box((w, h, d), (x, .075 + h / 2, z), m, .018, 2)
k.node('crate_lid', 'crate', (0, .43, -D / 2 + .01)); k.box((W, .045, D), (0, .012, D / 2 - .01), 'bone', .010, 2); k.box((W + .008, .022, D + .008), (0, -.004, D / 2 - .01), 'graph', .005); k.box((W - .16, .012, D - .16), (0, .036, D / 2 - .01), 'bone', .005); k.decal('hazard_t', (0, .035, D - .055), (0, 1, 0), .50, h=.03, up=(0, 0, -1), off=.0015); k.decal('station', (0, .042, D / 2), (0, 1, 0), .40, up=(0, 0, -1), off=.0015)
for x in (-.26, .26): k.box((.06, .06, .014), (x, -.012, D - .003), 'steel', .004); k.box((.035, .03, .012), (x, -.018, D + .008), 'lime', .003); k.cyl((x - .05, 0, 0), (x + .05, 0, 0), .010, 'steel', 8)

# ------------------------------------------------------------ cargo pod: 2.9 m tall drop pod
k.node('cargo_pod'); SG = 32; R0 = 1.02
def wall(u0, u1, r, y0, y1, mat, n, inner=False, ny=1):
    f = lambda u, v: (sin((u0 + (u1 - u0) * (u if not inner else 1 - u)) * tau) * r, y0 + (y1 - y0) * v, cos((u0 + (u1 - u0) * (u if not inner else 1 - u)) * tau) * r); k.grid(f, n, ny, mat, ang=30)
DU = .095  # half door width in turns (door centred on +Z)
DY0, DY1 = .62, 1.86
wall(DU, 1 - DU, R0, .46, 2.05, 'bone', 26, ny=1); wall(DU, 1 - DU, R0 - .05, .50, 2.05, 'graph', 26, True)
wall(-DU, DU, R0, .46, DY0, 'bone', 6); wall(-DU, DU, R0, DY1, 2.05, 'bone', 6); wall(-DU, DU, R0 - .05, .50, DY0, 'graph', 6, True); wall(-DU, DU, R0 - .05, DY1, 2.05, 'graph', 6, True)
for s in (1, -1): # door jambs
    a = DU * tau * s; p = lambda r, y: (sin(a) * r, y, cos(a) * r); k.tube([p(R0 - .022, DY0), p(R0 - .022, DY1)], .034, 'graph', 8)
for y in (DY0, DY1): k.tube([(sin(a) * (R0 - .022), y, cos(a) * (R0 - .022)) for a in [DU * tau * (i / 4 - 1) for i in range(9)]], .034, 'graph', 8)
for i in range(11): a = (DU + (1 - 2 * DU) * (i + .5) / 11) * tau; k.box((.035, 1.52, .026), (sin(a) * (R0 + .008), 1.255, cos(a) * (R0 + .008)), 'bone', .006, rot=R('Y', math.degrees(a))); [k.bolt((sin(a) * (R0 + .021), .60 + j * .165, cos(a) * (R0 + .021)), (sin(a), 0, cos(a)), .008, washer=False) for j in range(9)]
k.lathe([(R0 + .004, 0), (R0 + .03, .01), (R0 + .03, .07), (R0 + .004, .08)], 'graph', SG, T(0, 2.01, 0), edge=(1,)); k.lathe([(R0 + .003, 0), (R0 + .012, .006), (R0 + .012, .12), (R0 + .003, .126)], 'teal', SG, T(0, 1.87, 0)) if 0 else None
# shoulder + parachute can
k.lathe([(R0, 2.05), (.98, 2.16), (.80, 2.33), (.60, 2.44), (.50, 2.47)], 'bone', SG, ang=60); k.lathe([(.50, 2.44), (.52, 2.45), (.52, 2.74), (.50, 2.76), (.47, 2.76), (.46, 2.62), (0, 2.60)], 'graph', 24, edge=(1, 2)); k.lathe([(R0 * .995, 2.052), (.985, 2.158), (.978, 2.166), (R0 + .003, 2.052)], 'teal', SG, ang=60)
k.grid(lambda u, v: (cos(u * tau) * .44 * v, 2.61 + .10 * (1 - v * v) + .035 * nz(cos(u * tau) * v * 5, sin(u * tau) * v * 5, 3), -sin(u * tau) * .44 * v), 20, 6, 'canvas')
for i in range(6): a = tau * i / 6; k.box((.07, .06, .10), (sin(a) * .56, 2.50, cos(a) * .56), 'alu', .010, rot=R('Y', math.degrees(a))); k.ring((sin(a) * .60, 2.555, cos(a) * .60), (cos(a), 0, -sin(a)), .035, .010, 'steel', 12, 6)
# scorched base, crush ring, retro nozzles, four stub legs
k.lathe([(0, .30), (.55, .30), (.90, .36), (R0, .46)], 'char', SG, ang=60); k.lathe([(R0 + .004, .43), (R0 + .035, .44), (R0 + .035, .52), (R0 + .004, .53)], 'graph', SG, edge=(1,)); k.lathe([(.60, .31), (.62, .20), (.66, .20), (.70, .33)], 'ceram', 28)
for i in range(4):
    a = tau * (i + .5) / 4; c, s_ = sin(a), cos(a); q = lambda r, y: (c * r, y, s_ * r)
    k.tube([q(.98, .58), q(1.28, .10)], .034, 'graph', 8); k.tube([q(.80, .38), q(1.24, .14)], .022, 'alu', 8); k.lathe([(0, 0), (.15, 0), (.17, .012), (.17, .03), (.09, .055), (.05, .11), (0, .11)], 'graph', 16, T(*q(1.30, 0)), edge=(1, 2)); b = a + .5; k.lathe([(.035, .10), (.045, .08), (.075, .0), (.069, .0), (.04, .078), (0, .085)], 'darksteel', 14, T(sin(b) * .80, .24, cos(b) * .80)); k.box((.16, .10, .10), (sin(b) * 1.05, .62, cos(b) * 1.05), 'graph', .015, rot=R('Y', math.degrees(b)))
# inside: shelves and stowage
k.lathe([(0, .60), (.96, .60)][::-1], 'alu', 24); k.lathe([(0, 1.24), (.95, 1.24)][::-1], 'alu', 24); k.lathe([(.95, 1.22), (0, 1.22)][::-1], 'graph', 24); k.lathe([(.96, 1.90), (0, 1.90)][::-1], 'graph', 24)
for x, y, z, w, h, d, m in ((-.30, .60, .35, .36, .34, .40, 'quilt'), (.14, .60, .42, .40, .42, .36, 'bone'), (-.05, .60, -.1, .8, .5, .4, 'canvas'), (.42, .60, .15, .22, .30, .36, 'canvas_t'), (-.28, 1.24, .38, .42, .28, .34, 'canvas_t'), (.20, 1.24, .40, .34, .36, .34, 'quilt'), (0, 1.24, -.05, .9, .4, .4, 'canvas')): k.box((w, h, d), (x, y + h / 2 + .004, z), m, .03, 2)
for y in (.86, 1.46): k.strap([(-.5, y, .62), (-.2, y + .01, .66), (.2, y + .01, .66), (.5, y, .62)], .035, .004, 'web', side=(0, 1, 0), fil=.05)
# livery
for a, d_, w, y in ((.30, 'pod', .72, 1.62), (.70, 'pod', .72, 1.62), (.30, 'station', .72, 1.44), (.70, 'station', .72, 1.44), (.5, 'emblem', .50, 1.42)): k.decal(d_ if d_ != 'pod' else 'mule' if 0 else 'cargo', (sin(a * tau) * R0, y, cos(a * tau) * R0), (sin(a * tau), 0, cos(a * tau)), w, bend=R0, off=.006)
k.decal('open', (.86 * 1.02 * R0 * .92, 1.24, .62), (.80, 0, .60), .20, off=.03, bend=R0) if 0 else None
k.lathe([(R0 + .002, 0), (R0 + .006, .002), (R0 + .006, .075), (R0 + .002, .078)], 'teal', SG, T(0, .70, 0), arc=tau * (1 - 2 * DU - .01)) if 0 else None
hy = 1.24; k.node('pod_door', 'cargo_pod', (sin(DU * tau) * R0, hy, cos(DU * tau) * R0))
def dw(u, v, r): a = (DU * .985 - 2 * DU * .985 * u) * tau; return (sin(a) * r - sin(DU * tau) * R0, DY0 + .015 + (DY1 - DY0 - .03) * v - hy, cos(a) * r - cos(DU * tau) * R0)
k.grid(lambda u, v: dw(1 - u, v, R0 + .012), 8, 1, 'bone', ang=30); k.grid(lambda u, v: dw(u, v, R0 - .035), 8, 1, 'quilt', ang=30)
for v in (0, 1): k.tube([dw(i / 8, v, R0 - .012) for i in range(9)], .024, 'graph', 6)
for u in (0, 1): k.tube([dw(u, 0, R0 - .012), dw(u, 1, R0 - .012)], .024, 'graph', 6)
k.grid(lambda u, v: dw(1 - u, .80 + .09 * v, R0 + .0145), 8, 1, 'teal', ang=30); pc = dw(.5, .5, R0 + .012); k.decal('open', (pc[0], .28 - .0, pc[2]), (0, 0, 1), .34, bend=R0, off=.004); k.decal('arrow', (pc[0] - .32, .08, pc[2] - .06), (-.3, 0, 1), .14, off=.006); k.decal('hazard', (pc[0], -.52, pc[2]), (0, 0, 1), .95, h=.05, bend=R0, off=.004)
k.tube([(pc[0] - .33, -.10, pc[2] - .06), (pc[0] - .34, -.10, pc[2] + .0), (pc[0] - .34, .0, pc[2] + .0), (pc[0] - .33, .0, pc[2] - .06)], .012, 'lime', 8, fil=.015)
for y in (-.42, .42): k.cyl((0, y - .06, .02), (0, y + .06, .02), .022, 'steel', 10)
# parachute: a collapsed gored canopy spread on the ground behind, plus shroud lines
k.node('parachute', 'cargo_pod', (0, 0, 0))
CX, CZ = .7, -4.3
def canopy(u, v):  # cloth, not rock: rounded crests, tight valleys, folds combed by the wind and gathered at the crown
    a = u * tau; r = 3.3 * v ** .85 * (1 + .16 * sin(a * 2 + .7) + .10 * sin(a * 5 + 1) + .03 * abs(sin(a * 12))); x, z = cos(a) * r * 1.15, sin(a) * r * .80; env = min(1, (1 - v) * 4.5) ** .6
    warp = nz(x * .45 + 3, z * .45); ph = x * 1.0 + z * 3.6 + 5.5 * warp; amp = max(0, .55 + 1.3 * nz(x * .5, z * .6 + 9, 1)); fold = abs(sin(ph)) ** .75 * amp
    ph2 = x * 3.6 - z * 6.4 + 5 * nz(x * .8, z * .8, 4); fine = abs(sin(ph2)) ** .8 * max(0, .4 + 1.4 * nz(x * .9 + 7, z * .9, 6)); air = max(0, .25 + nz(x * .38 + 20, z * .5, 2)) ** 1.4  # air pockets
    gather = abs(sin(a * 12)) * max(0, 1 - v * 2.4) * .10; h = env * (.27 * fold + .085 * fine + .62 * air + gather + .03 * nz(x * 4, z * 4, 2)) + .014 + .035 * (1 - env) * max(0, nz(x * 2.2, z * 2.2, 5) + .35)
    return (CX + x + .10 * nz(x * 2, z * 2, 7), h, CZ - z + .10 * nz(x * 2, z * 2, 17))
def gores(u0, u1, mat, n): k.grid(lambda u, v: canvas_uv(u0 + (u1 - u0) * u, v), n, 40, mat + '_2s', ang=80)
def canvas_uv(u, v): return canopy(u, .045 + .955 * v)
for i in range(12): gores(i / 12, (i + 1) / 12, 'chute' if i % 2 else 'chute_t', 9)
for i in range(10):
    a = i / 10 * tau; e = canopy(a / tau, 1); s0 = (sin(pi + (i - 4.5) * .10) * .60, 2.55, cos(pi + (i - 4.5) * .10) * .60); mid = ((s0[0] + e[0]) / 2 + .3 * nz(i, 2), .03, -1.45 - .12 * i % .5); k.tube([s0, (s0[0] * 1.6, 1.6, -1.02), (s0[0] * 1.8, .5, -1.18), mid, (e[0], .02, e[2] + .4), e], .0055, 'cable', 4, fil=.25)

# ------------------------------------------------------------ wreckage a person can carry
def torn(name, w, h, bend, seed, front, back, ribs=2, dec=None):
    k.node(name)
    def f(u, v, off=0):
        a, b = u - .5, v - .5; j = .055 * (nz(v * 7 + seed, 1.7) + .5 * nz(v * 23, seed)) ; j2 = .055 * (nz(u * 7 + seed, 9.1) + .5 * nz(u * 21, seed + 4)); ex = 1 if abs(a) > .49 else 0; ey = 1 if abs(b) > .49 else 0; x = a * w + (j * w * 1.4 if ex and a > 0 else 0); y = b * h + (j2 * h * 1.4 if ey and b > 0 else 0)
        z = bend * (a * a * 4 * w * .3) + .05 * nz(a * 3 + seed, b * 3) * w + .03 * w * abs(nz(a * 5, b * 6 + seed)) + (.05 * w * (k_h(u, seed)) if ey and b > 0 else 0) + off; return (x, z, -y)
    k.grid(lambda u, v: f(u, v, .006), 14, 12, front, ang=35); k.grid(lambda u, v: f(1 - u, v, -.006), 14, 12, back, ang=35)
    edge = [f(i / 14, 0) for i in range(15)] + [f(1, i / 12) for i in range(1, 13)] + [f(1 - i / 14, 1) for i in range(1, 15)] + [f(0, 1 - i / 12) for i in range(1, 12)]; k.tube(edge, .0065, 'steel', 4, closed=True)
    for i in range(ribs): u = (i + 1) / (ribs + 1); k.tube([f(u, v / 10, -.022) for v in range(10)], .011, 'alu', 4, squash=(.6, 1.6)); [k.bolt(Vector(f(u, v / 6 + .08, .007)), (0, 1, 0), .006, washer=False) for v in range(5)]
    if dec: p = f(.42, .42, .010); k.decal(dec, (p[0], p[1] + .014, p[2]), (0, 1, 0), w * .42, up=(0, 0, -1), off=.004)
def k_h(u, s): return 1 + nz(u * 11, s)
def lift(name, dy):  # rest on the ground
    V = k.nodes[name]['V']; m = min(v.y for v in V); 
    for v in V: v.y += dy - m
torn('debris_0', .74, .52, .8, 2.2, 'bone', 'ti', 2, 'station'); lift('debris_0', -.01)
k.node('debris_1')  # snapped lattice boom
a_ = [(-.09, 0, 0), (.09, 0, 0), (0, .155, 0)]
for i, (x, y, z) in enumerate(a_): L = [.95, .78, .62][i]; k.tube([(x, y, -.45), (x, y, L * .5 - .1), (x + .05 * (i - 1), y - .015, L - .45), (x + .10 * (i - 1), y - .05 * (i == 2) + .03, L - .36)], .014, 'alu', 8, fil=.05); k.cyl((x, y, -.47), (x, y, -.435), .021, 'graph', 8)
for j in range(5): z = -.42 + j * .16; [k.tube([(*a_[i][:2], z), (*a_[(i + 1) % 3][:2], z + (.08 if j % 2 else -.0))], .007, 'alu', 6) for i in range(3)]; [k.tube([(*a_[i][:2], z), (*a_[(i + 1) % 3][:2], z + .16)], .006, 'alu', 5) for i in range(3) if (i + j) % 4]
k.loom([(0, .09, -.45), (.01, .06, -.1), (-.02, .08, .25), (.06, .02, .46), (.16, .012, .52)], .008, 'cable_t', fil=.08); k.loom([(.02, .09, -.45), (.0, .05, .0), (.0, .07, .3), (-.08, .02, .42)], .006, 'cable_o', fil=.08); lift('debris_1', 0)
k.node('debris_2')  # shattered solar wing corner
x0, y0, x1, y1, _ = DEC['solar']; O = [(-.34, -.30), (.33, -.30), (.34, .02), (.20, .12), (.23, .22), (.05, .17), (-.04, .31), (-.20, .24), (-.34, .29)]
def pl(p, y): return (p[0], y + .035 * p[0] + .03 * max(0, p[1]) , -p[1])
k.add([pl(p, .030) for p in O], [tuple(range(len(O)))], 'solar', uv=[[(x0 + .002 + (p[0] + .36) / .72 * (x1 - x0 - .004), y1 - .002 - (p[1] + .34) / .68 * (y1 - y0 - .004)) for p in O]]); k.add([pl(p, .018) for p in O], [tuple(reversed(range(len(O))))], 'carbon'); n = len(O); k.add([pl(p, .0295) for p in O] + [pl(p, .018) for p in O], [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], 'gold', 30)
k.tube([pl(O[8], .024), pl(O[0], .024), pl(O[1], .024), pl(O[2], .024), (.36, .07, -.10)], .013, 'alu', 6, fil=.01); k.box((.10, .035, .07), (-.18, .0, .18), 'graph', .008); k.loom([(-.18, .0, .18), (-.30, .005, .25), (-.42, .01, .16), (-.50, .01, .22)], .006, 'cable_o', fil=.06); lift('debris_2', 0)
k.node('debris_3')  # crumpled insulation around a valve block
def blob(u, v): a = u * tau; b = (v - .5) * pi * .98; r = .20 * (1 + .55 * nz(cos(a) * cos(b) * 2.2 + 4, sin(b) * 2.2, sin(a) * cos(b) * 2.2) + .22 * abs(nz(cos(a) * cos(b) * 6, sin(b) * 6, sin(a) * cos(b) * 6))); return (cos(a) * cos(b) * r * 1.35, sin(b) * r * .72, -sin(a) * cos(b) * r)
k.grid(blob, 26, 16, 'gold', ang=35); k.lathe([(0, 0), (.05, 0), (.055, .006), (.055, .05), (.04, .06), (.04, .12), (0, .12)], 'steel', 14, T(.12, .06, .02) @ R('Z', -55), edge=(1, 2)); k.tube([(-.18, .02, .04), (-.30, .05, .06), (-.36, -.03, .10), (-.46, -.06, .08)], .013, 'ti', 8, fil=.05); k.box((.10, .08, .09), (.04, .10, -.06), 'graph', .010, rot=R('Z', 20)); lift('debris_3', -.012)
torn('debris_4', .52, .62, -.9, 7.9, 'teal', 'graph', 1, 'n06_w'); k.tube([(.05, -.03, -.1), (.12, -.06, .1), (.30, -.05, .22), (.42, -.07, .2)], .008, 'cable', 6, fil=.06); lift('debris_4', -.01)

k.build()
bk = f'{TMP}/props_bake.png'
def iso(objs):  # bake each prop alone (they all sit at the origin)
    top = {}
    for o in objs:
        p = o.parent
        while p.parent: p = p.parent
        top.setdefault(p.name, []).append(o)
    return list(top.values())
if not FAST: k.bake(bk, 2048, dist=.22, tight=.015, samples=int(os.environ.get('SPP', 40)), skydist=.6, isolate=iso)
k.export(f'{ROOT}/assets/models/props_kit.glb', bk if not FAST else None)
