"""Wayfarer, the crew lander: 14 m, four legs, four engines.  python3 tools/blender/props_wayfarer.py [--fast]"""
import os; os.environ.setdefault('BAKESIZE', '1024')
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props_lib import *
FAST = '--fast' in sys.argv; reset(); k = Kit(23); RX = R('X', 90); RZ = R('Z', -90)
def P(a, r, y): return (sin(a) * r, y, cos(a) * r)
SG = 40; k.node('hull')
# ---- propulsion module: octagonal frame around four tanks
Y0, Y1 = 2.6, 6.4
oct_ = [tau * (i + .5) / 8 for i in range(8)]
for y in (Y0, 4.5, Y1): k.tube([P(a, 2.75, y) for a in oct_], .085, 'graph', 8, closed=True)
for i, a in enumerate(oct_):
    b = oct_[(i + 1) % 8]; k.tube([P(a, 2.75, Y0), P(a, 2.75, Y1)], .080, 'graph', 8); m = (a + (b if b > a else b + tau)) / 2
    if i % 2 == 0:  # tank bays: open, showing foil wrapped tanks and struts
        k.strut(P(a, 2.75, Y0 + .1), P(b, 2.75, 4.4), .045, 'graph', 6, collar=False); k.strut(P(b, 2.75, 4.6), P(a, 2.75, Y1 - .1), .045, 'graph', 6, collar=False)
        with k.at(T(*P(m, 1.62, 0))): k.lathe([(0, 2.85), (.45, 2.92), (.80, 3.18), (.93, 3.55), (.93, 5.45), (.80, 5.82), (.45, 6.08), (0, 6.15)], 'foil' if i % 4 else 'gold', 22, ang=60); [k.lathe([(.935, y), (.96, y + .01), (.96, y + .07), (.935, y + .08)], 'graph', 22) for y in (3.7, 5.2)]
        for dx in (-.35, 0, .4): q = m + dx * .22; k.tube([P(q, 2.55, Y0 + .05), P(q, 2.62, 4.0 + dx), P(q + .04, 2.55, Y1 - .1)], .028, 'steel' if dx else 'copper', 6, fil=.2)
    else:  # panelled bays
        w = 2 * 2.75 * sin(pi / 8) - .20
        for y, h in ((3.55, 1.72), (5.45, 1.72)):
            with k.at(T(*P(m, 2.62, y)) @ R('Y', math.degrees(m))): k.box((w, h, .07), (0, 0, 0), 'bone', .03, 2); [k.box((w * .28, h * .88, .03), ((j - 1) * w * .32, 0, .045), 'bone', .012) for j in range(3)]; k.bolts((-w * .47, -h * .46, .05), (w * .47, -h * .46, .05), 8, (0, 0, 1), .022, washer=False); k.bolts((-w * .47, h * .46, .05), (w * .47, h * .46, .05), 8, (0, 0, 1), .022, washer=False)
k.lathe([(0, Y0 - .05), (2.35, Y0 - .05), (2.72, Y0 + .1)], 'char', SG, ang=60); k.lathe([(2.70, Y1), (2.55, Y1 + .12), (0, Y1 + .12)], 'graph', SG, ang=30)
k.lathe([(0, 2.62), (1.6, 2.62), (1.6, 6.3), (0, 6.3)], 'graph', 16)
# ---- crew module: faceted drum with sloped shoulder
C0 = 6.65; prof = [(2.25, C0), (2.62, C0 + .35), (2.62, C0 + 2.55), (2.30, C0 + 3.55), (1.45, C0 + 4.9), (.95, C0 + 5.25)]
k.lathe(prof, 'bone', SG, ang=26, edge=(1, 3)); k.lathe([(2.0, C0 - .25), (2.25, C0)], 'graph', SG); k.lathe([(1.9, 6.45), (2.0, C0 - .25)], 'alu', SG)
for y, t in ((C0 + .36, .05), (C0 + 1.45, .03), (C0 + 2.50, .05)): k.lathe([(2.622, y), (2.65, y + .01), (2.65, y + t), (2.622, y + t + .01)], 'graph', SG, edge=(1,))
k.lathe([(2.625, C0 + .60), (2.632, C0 + .602), (2.632, C0 + .92), (2.625, C0 + .922)], 'teal', SG)
for i in range(20): a = tau * i / 20; k.box((.05, 1.02, .035), P(a, 2.632, C0 + 1.97), 'bone', .012, rot=R('Y', math.degrees(a))) if i % 5 else None
for a, d, w, y in ((.25, 'wayfarer', 2.7, C0 + 1.98), (.75, 'wayfarer', 2.7, C0 + 1.98), (.5, 'wayfarer', 2.5, C0 + 1.98), (0.11, 'wayfarer_v', .7, C0 + 1.2)): k.decal(d, P(a * tau, 2.63, y), P(a * tau, 1, 0), w, bend=2.63, off=.045 if w > 1 else .02)
# windows on the shoulder: two big forward panes, one each side
def pane(a, y, w, h, tilt):
    with k.at(T(*P(a, 2.47, y)) @ R('Y', math.degrees(a)) @ R('X', -tilt)): k.plate(k.rrect(w + .16, h + .16, .14), .10, 'graph', [k.rrect(w, h, .10)], bev=.02); k.plate(k.rrect(w, h, .10), .02, 'lens', m=T(0, 0, -.01), bev=.003); k.bolts((-w / 2, h / 2 + .045, .05), (w / 2, h / 2 + .045, .05), 5, (0, 0, 1), .016, washer=False); k.bolts((-w / 2, -h / 2 - .045, .05), (w / 2, -h / 2 - .045, .05), 5, (0, 0, 1), .016, washer=False)
for a in (-.30, .30, pi / 2, -pi / 2): pane(a, C0 + 3.05, .78, .62, 18)
# nose: docking ring, parachute/nav bays, antennas
k.lathe([(.95, C0 + 5.25), (.98, C0 + 5.30), (.98, C0 + 5.55), (.82, C0 + 5.62), (.70, C0 + 5.62), (.68, C0 + 5.45), (0, C0 + 5.45)], 'graph', 28, edge=(1, 2)); [k.box((.16, .10, .10), P(tau * i / 6, .84, C0 + 5.66), 'alu', .02, rot=R('Y', 60 * i)) for i in range(6)]
for i in range(4):
    a = tau * (i + .5) / 4
    with k.at(T(*P(a, 2.05, C0 + 4.05)) @ R('Y', math.degrees(a)) @ R('X', -34)):  # RCS quads
        k.box((.62, .46, .30), (0, 0, .02), 'bone', .06, 2); k.box((.50, .34, .02), (0, 0, .175), 'graph', .008)
        for d in ((1, 0, .2), (-1, 0, .2), (0, 1, .25), (0, -1, .25)): f = T(d[0] * .20, d[1] * .13, .20) @ frame(d, (0, 0, 1)) @ RX; k.lathe([(.03, 0), (.05, .06), (.085, .17), (.078, .17), (.04, .05), (0, .04)], 'darksteel', 12, f)
for a, h in ((.9, 1.5), (2.4, 1.1), (4.2, 1.8)): k.tube([P(a, 1.15, C0 + 5.05), P(a, 1.2, C0 + 5.05 + h)], [.022, .008], 'graph', 6); k.lathe([(.05, 0), (.05, .06), (.03, .08)], 'graph', 10, T(*P(a, 1.15, C0 + 5.0)))
with k.at(T(*P(2.9, 1.5, C0 + 5.0)) @ R('Y', 166) @ R('X', -35)): k.lathe([(0, .02), (.2, .05), (.38, .15), (.40, .16), (.37, .13), (.2, .03), (0, .0)], 'white', 22, RX, 60); k.tube([(0, 0, -.35), (0, 0, .28)], .03, 'graph', 8)
# radiators folded on the sides
for a in (pi / 2, -pi / 2):
    with k.at(T(*P(a, 2.75, C0 + 1.35)) @ R('Y', math.degrees(a))): pass
# ---- hatch, porch, ladder (front, +Z)
HYT = C0 + .95; k.plate(k.rrect(1.36, 1.92, .30), .16, 'graph', [k.rrect(1.08, 1.64, .22)], m=T(0, HYT + .16, 2.62), bev=.03); k.box((1.1, 1.66, .02), (0, HYT + .16, 2.55), 'char', .004)
k.box((1.7, .08, .92), (0, HYT - .82, 3.05), 'alu', .02); [k.box((1.62, .02, .03), (0, HYT - .775, 2.68 + j * .082), 'graph', .006) for j in range(10)]
for s in (1, -1): k.tube([(.82 * s, HYT - .8, 2.75), (.82 * s, HYT + .25, 2.75), (.82 * s, HYT + .25, 3.45), (.82 * s, HYT - .8, 3.48)], .030, 'lime', 8, fil=.12); k.strut((.75 * s, HYT - .86, 3.4), (.75 * s, Y1 - .1, 2.72), .035, 'graph', 8); k.strut((.82 * s, HYT - .28, 2.75), (.82 * s, HYT - .28, 3.46), .018, 'lime', 6, collar=False)
LT = HYT - .80; top = Vector((0, LT + .55, 3.52)); bot = Vector((0, .42, 4.05))
for s in (1, -1): d = Vector((.24 * s, 0, 0)); k.tube([top + d + Vector((0, .35, -.12)), top + d, bot + d], .028, 'alu', 8, fil=.1)
n = 21
for i in range(n): c = top.lerp(bot, (i + .5) / n); k.tube([c + Vector((-.24, 0, 0)), c + Vector((.24, 0, 0))], .016, 'alu', 6)
for t in (.45, .8): c = top.lerp(bot, t); [k.strut(c + Vector((.24 * s, 0, 0)), (.35 * s, c.y, 2.58), .02, 'graph', 6) for s in (1, -1)]
k.decal('arrow', (.86, HYT + .2, 2.66), (.3, 0, 1), .30, off=.03); k.decal('open', (.95, HYT + .02, 2.63), (.3, 0, 1), .32, off=.04); k.decal('hazard', (0, HYT - .82, 3.515), (0, 0, 1), 1.6, h=.07, off=.004)
k.node('hatch', pos=(-.52, HYT + .16, 2.66)); k.plate(k.rrect(1.04, 1.60, .20, cx=.52), .10, 'bone', m=T(0, 0, 0), bev=.025); k.plate(k.rrect(.40, .34, .10, cx=.52, cy=.38), .05, 'graph', m=T(0, 0, .05)); k.plate(k.rrect(.30, .24, .07, cx=.52, cy=.38), .02, 'lens', m=T(0, 0, .072)); k.ring((.52, -.15, .11), (0, 0, 1), .15, .018, 'red', 18, 8); [k.tube([(.52, -.15, .11), (.52 + cos(tau * i / 3) * .15, -.15 + sin(tau * i / 3) * .15, .11)], .011, 'red', 6) for i in range(3)]; k.cyl((.52, -.15, .04), (.52, -.15, .12), .035, 'steel', 10); k.decal('emblem', (.52, -.52, .052), (0, 0, 1), .30, off=.003); k.cyl((0, -.6, .03), (0, -.35, .03), .035, 'steel', 8); k.cyl((0, .35, .03), (0, .6, .03), .035, 'steel', 8)
# landing lights and nav lights
k.node('window_all'); 
k.node('lamp_all'); [k.lathe([(.13, 0), (.10, -.03), (0, -.05)], 'lamp', 14, T(*P(a, 2.5, Y0 - .10))) for a in (0, pi / 2, pi, -pi / 2)]
k.use('hull'); [k.lathe([(.10, .12), (.15, .06), (.16, -.04), (.13, -.04), (.12, .0)], 'graph', 14, T(*P(a, 2.5, Y0 - .06))) for a in (0, pi / 2, pi, -pi / 2)]
k.node('led_all'); [k.lathe([(.05, 0), (.05, .06), (0, .09)], 'led', 10, T(*P(a, 2.68, C0 + 2.7))) for a in (.8, 2.35, 3.93, 5.5)]
# ---- engines (exit plane at the node, thrust along -Y)
def engine():
    k.lathe([(.16, 1.35), (.15, 1.22), (.115, 1.10), (.16, .96), (.30, .62), (.42, .28), (.50, 0), (.475, 0), (.39, .30), (.27, .64), (.12, .98)], 'darksteel', 26, ang=60, edge=(6,)); [k.lathe([(r0, y), (r0 + .022, y + .01), (r0 + .022, y + .04), (r0, y + .05)], 'steel', 26) for r0, y in ((.255, .70), (.36, .42), (.45, .14))]
    k.lathe([(.16, 1.30), (.26, 1.33), (.28, 1.45), (.20, 1.62), (0, 1.66)], 'graph', 18); k.tube([(.20, 1.45, 0), (.36, 1.35, .05), (.34, 1.05, .10), (.24, .86, .06)], .035, 'steel', 8, fil=.1); k.box((.16, .24, .16), (-.28, 1.36, .05), 'alu', .02); k.lathe([(.09, 0), (.09, .22), (0, .24)], 'copper', 12, T(-.14, 1.42, -.24))
    k.lathe([(.12, .97), (.27, .63), (.385, .30), (.46, .02)], 'engine_glow', 26, ang=70); k.lathe([(0, .96), (.12, .975)], 'engine_glow', 20)
for i in range(4):
    a = tau * (i + .5) / 4; p = P(a, 1.45, 1.35)
    if i == 0: k.node('engine_0', None, p); engine()
    else: k.instance(f'engine_{i}', 'engine_0', None, p, rot=R('Y', 90 * i))
# ---- legs: hinge high on the frame, pointing out along local +Z; foot_n slides on the strut
HG = (2.72, 4.30); FT = (5.35, .24)  # (radius, height): hinge, foot pivot
dr, dy = FT[0] - HG[0], FT[1] - HG[1]
LE = (.66 * dy, .66 * dr)
def leg():
    k.tube([(0, 0, 0), (0, *LE)], .135, 'bone', 12); k.lathe([(.16, 0), (.19, .02), (.19, .20), (.15, .26)], 'graph', 14, T(0, LE[0] * .98, LE[1] * .98) @ frame((0, *LE)) @ RX); k.lathe([(.139, 0), (.145, .01), (.145, .3), (.139, .31)], 'teal', 14, T(0, LE[0] * .24, LE[1] * .24) @ frame((0, *LE)) @ RX)
    k.cyl((-.28, 0, 0), (.28, 0, 0), .11, 'steel', 14); k.box((.46, .26, .24), (0, -.05, -.02), 'graph', .04)
    for s in (1, -1): k.strut((.95 * s, -2.15, -.42), (.13 * s, LE[0] * .95, LE[1] * .95), .065, 'graph', 8); k.strut((.95 * s, -2.15, -.42), (.12 * s, LE[0] * .37, LE[1] * .37), .045, 'graph', 8)
    k.loom([(.10, -.1, .02), (.17, LE[0] * .47, LE[1] * .47 + .03), (.17, LE[0] * .95, LE[1] * .95 + .02)], .022, 'cable_o', fil=.1)
def foot():
    k.tube([(0, -dy * .42, -dr * .42), (0, .10, -.073)], .092, 'alu', 12); k.lathe([(0, .16), (.12, .14), (.14, .02), (.10, -.02)], 'steel', 14)
    k.lathe([(.10, .06), (.34, -.04), (.60, -.14), (.66, -.12), (.68, -.15), (.62, -.21), (0, -.24)], 'graph', 26, ang=35, edge=(3,)); [k.tube([(cos(tau * i / 6) * .12, .05, sin(tau * i / 6) * .12), (cos(tau * i / 6) * .56, -.105, sin(tau * i / 6) * .56)], .028, 'alu', 6) for i in range(6)]
for i in range(4):
    a = tau * (i + .5) / 4; rm = R('Y', math.degrees(a))
    if i == 0: k.node('leg_0', None, P(a, HG[0], HG[1]), rm); 
    else: k.node(f'leg_{i}', None, P(a, HG[0], HG[1]), rm, use=False)
    if i == 0: leg()
    else: k.inst.append((f'leg_{i}', 'leg_0', (1, 1, 1), None))
    if i == 0: k.node('foot_0', 'leg_0', (0, dy, dr)); foot()
    else: k.instance(f'foot_{i}', 'foot_0', f'leg_{i}', (0, dy, dr))
k.build(); bk = f'{TMP}/wayfarer_bake.png'
if not FAST: k.bake(bk, 1024, dist=1.6, tight=.12, samples=int(os.environ.get('SPP', 48)), skydist=4)
k.export(f'{ROOT}/assets/models/wayfarer.glb', bk if not FAST else None)
