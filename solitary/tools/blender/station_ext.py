"""Cairn Station exterior kit: solar arrays, mast, water oven, landing pad, cairn, poles, crates, berm, cable runs."""
from station_rooms import *

def bags(sc):
    """sintered-regolith berm blocks round the drum foot, gaps at the doors. One shared mesh, instanced by world.js"""
    sc.pivot['bag'] = (0, 0, 0); K(sc, 'bag').put(blob(.62, .22, .40, .42, 12, 7, np.random.default_rng(1), .05, .2), '#8e6a4c', mat='bagfab', rough=.95, chart=False)
    sc.pivot['bag2'] = (0, 0, 0); K(sc, 'bag2').put(blob(.58, .21, .42, .40, 12, 7, np.random.default_rng(5), .07, .15), '#8a6548', mat='bagfab', rough=.95, chart=False)
    rng = np.random.default_rng(2); tr = []
    for row in range(3):
        for ring_ in range(2-(row == 2)):
            r = 5.45+.42*ring_+.06*row+(.12 if row else 0)-row*.10; n = int(TAU*r/.60)
            for c in range(n):
                a = (c+.5*(row % 2)+.25*ring_)*360/n; d = [abs((a-q+180) % 360-180) for q in (0, 90, 270)]
                if d[0] < math.degrees(1.95/r) or min(d[1:]) < math.degrees(1.75/r): continue
                if row == 2 and rng.random() < .22: continue
                an = math.radians(a); tr.append([r*math.sin(an)+rng.normal(0, .02), .10+row*.185+rng.normal(0, .008), r*math.cos(an)+rng.normal(0, .02), math.radians(a)+rng.normal(0, .07), rng.uniform(.93, 1.07), int(rng.random() < .5)])
    for (x0, x1, z, yaw) in ((-12.1, -6.7, 2.95, 0), (-12.1, -6.7, -2.95, 0)):
        for row in range(2):
            for c in range(9): tr.append([x0+.3+.61*c+(.3 if row else 0)+rng.normal(0, .02), .10+row*.185, z+rng.normal(0, .03), yaw+rng.normal(0, .07), rng.uniform(.93, 1.07), int(rng.random() < .5)]) if x0+.3+.61*c < -9.6 or abs(z) > 0 and rng.random() < .8 else None
    for s in (-1, 1):
        for row in range(2):
            for c in range(19): tr.append([6.7+.62*c+(.3 if row else 0)+rng.normal(0, .02), .10+row*.18, s*(3.22-row*.04)+rng.normal(0, .025), rng.normal(0, .07), rng.uniform(.93, 1.07), int(rng.random() < .5)])
    sc.meta['bags'] = [[round(float(v), 3) for v in t] for t in tr]

def panel(sc):
    """deployable array wing: two hinged leaves on a tilting A-frame. origin = ground centre, faces +Z (south)"""
    sc.pivot['panel'] = (0, 0, 0); k = K(sc, 'panel'); W, H = 3.6, 2.2; tilt = 28; hinge = T(0, .95, 0) @ R('x', -90+tilt)
    f = k.at(hinge)
    for sx in (-1, 1):
        q = f.at(T(sx*(W/4+.012), 0, 0)); w, h = W/2, H
        q.put(plate(rrect(w-.05, h-.05, .01), .012, 0, sides=False, uvrect=(0, 0, 1, 1)).x(T(0, 0, .012)), '#ffffff', mat='solar', rough=.2, chart=False)
        q.put(plate(rrect(w-.03, h-.03, .01), .018, .002, back=True).x(T(0, 0, .0)), '#c9c6bc', rough=.6)
        lo = rrect(w, h, .02); q.put(ring(lo, [(0, -.03), (0, .03), (-.006, .036), (-.03, .036), (-.03, .02)]), '#b9bbbd', metal=.75, rough=.38); q.put(ring(lo, [(-.04, -.03), (0, -.03)]), '#b9bbbd', metal=.75, rough=.4)
        for y in (-.55, .55): q.box(w-.06, .045, .035, 0, y, -.02, col='#a9abad', metal=.7, b=.005)
        q.box(.16, .10, .05, .3*sx, .2, -.04, col=GRAPH, b=.01)
    f.cyl(.035, W*.96, -W*.48, 0, -.06, ax='x', col=ALU, metal=.8, rough=.35)
    for y in (-.8, 0, .8): f.box(.09, .06, .05, 0, y, -.01, col=GRAPH, b=.008)
    for sx in (-1, 1):
        x = sx*1.25; ax = (hinge @ np.array([x, 0, -.06, 1]))[:3]
        k.tube([(x, .05, .75), ax], .025, ALU, metal=.75, rough=.4); k.tube([(x, .05, -.75), ax], .025, ALU, metal=.75, rough=.4); k.tube([(x, .06, .75), (x, .06, -.75)], .018, ALU, metal=.75, rough=.4)
        for z in (-.75, .75): k.cyl(.12, .03, x, .0, z, col=GRAPH, b=.008); k.cyl(.014, .10, x, .02, z, col=ALU, metal=.8, seg=8)
        k.box(.10, .14, .10, *ax, col=GRAPH, b=.015); k.tube([(x, .35, -.52), (x, .82, -.52+.0)], .014, '#c9cacb', metal=.9, rough=.2, seg=8)
    k.tube([(-1.25, .3, -.62), (1.25, .3, -.62)], .014, ALU, metal=.75, seg=8); k.box(.34, .26, .14, .55, .24, -.70, col='#c9c1b2', b=.02); k.tube([(.45, .12, -.70), (.45, .03, -.72), (.40, .02, -1.2)], .014, RUB, pat=.5); f.cable((.2, .2, -.05), (.55, -.55, -.25), .1, .008)

def mast(sc):
    """7.6 m lattice comms mast. origin = base hinge; built vertical, code lays it down"""
    sc.pivot['mast'] = (0, 0, 0); k = K(sc, 'mast'); H = 7.2; w = lambda y: .30-.13*y/H; nb = 12; ys = np.linspace(.1, H, nb+1); c3 = lambda y, a: (w(y)*math.sin(math.radians(a)), y, w(y)*math.cos(math.radians(a)))
    for a in (0, 120, 240): k.tube([c3(.1, a), c3(H, a)], .021, '#cfcac0', rough=.45, metal=.3, seg=8)
    for n in range(nb):
        for a in (0, 120, 240): k.tube([c3(ys[n], a), c3(ys[n+1], a+120)], .009, '#b9b5ab', metal=.5, seg=5); k.tube([c3(ys[n+1], a), c3(ys[n+1], a+120)], .009, '#b9b5ab', metal=.5, seg=5)
    k.box(.5, .05, .5, 0, .09, 0, col=GRAPH, b=.01, metal=.4)
    # top cluster: dish, whips, patch arrays
    q = k.at(T(0, H, 0)); q.cyl(.05, .5, col=GRAPH); q.at(T(0, .35, .16), R('x', 62)).put(lathe([(0, 0), (.16, .02), (.32, .085), (.46, .19), (.47, .19), (.33, .07), (.17, .005), (0, -.015)], 36, crease=50, edge={3}), '#ddd8cc', rough=.45)
    d = q.at(T(0, .35, .16), R('x', 62)); 
    for a in (0, 120, 240): d.at(R('y', a)).tube([(.38, .13, 0), (0, .40, 0)], .007, ALU, metal=.8, seg=6)
    d.cyl(.04, .07, 0, .36, 0, col=GRAPH); d.cyl(.09, .10, 0, -.12, 0, col=GRAPH)
    q.cyl(.014, 1.5, .10, .45, -.06, r2=.006, col='#d9d6cf', seg=8, rough=.4); q.cyl(.010, .9, -.12, .45, -.04, r2=.005, col='#d9d6cf', seg=8)
    for s in (-1, 1): q.box(.16, .52, .07, s*.30, -.30, .02, col='#d6d1c5', b=.02); q.tube([(s*.24, -.3, 0), (s*.10, -.3, 0)], .014, ALU, metal=.8, seg=6)
    q.glow(lathe([(.03, 0), (.03, .04), (0, .06)], 12).x(T(.10, 1.95, -.06)), '#ff4636', CH['beacon'], 1.); k.tube([(.05, .1, .1), (.06, H*.5, .06), (.05, H, .04)], .016, RUB, pat=.5, seg=6)
    sc.pivot['mast_base'] = (0, 0, 0); b = K(sc, 'mast_base'); b.box(1.3, .14, 1.3, 0, .06, 0, col='#8a8378', b=.03, rough=.85); b.box(.7, .05, .7, 0, .15, 0, col=GRAPH, metal=.4, b=.01)
    for sx in (-1, 1): b.box(.06, .30, .10, sx*.30, .26, -.26, col=GRAPH, metal=.4, b=.012)
    for sx in (-1, 1):
        for sz in (-1, 1): b.at(T(sx*.52, .13, sz*.52)).put(bolt(.03, .04), ALU, metal=.8)
    b.box(.55, .7, .34, 1.05, .37, -.2, col='#c9c1b2', b=.025); b.plate(.45, .6, 1.05, .37, -.03, .012, .02, col='#cfc8ba', mat='panelE', uvr=sub(X('equipA'), 0, 0, .45, 1)); b.tube([(.8, .2, -.2), (.6, .16, -.1), (.3, .2, 0)], .02, RUB, pat=.5)
    b.anchor('anchor_mast', 0, .9, .8)
    sc.pivot['mast_guys'] = (0, 0, 0); g = K(sc, 'mast_guys')
    for a in (60, 180, 300):
        e_ = (4.4*math.sin(math.radians(a)), .06, 4.4*math.cos(math.radians(a)))
        for y in (H*.62, H*.95): g.tube([(w(y)*math.sin(math.radians(a)), y, w(y)*math.cos(math.radians(a))), e_], .006, '#8f918f', metal=.8, seg=4)
        b.at(T(*e_)).cyl(.05, .22, 0, -.14, 0, col=GRAPH); b.at(T(*e_)).tube([(-.06, .05, 0), (0, .12, 0), (.06, .05, 0)], .01, ALU, metal=.8, seg=6)

def oven(sc):
    """water oven: hopper -> auger -> heated drum -> condenser. origin ground centre"""
    sc.pivot['oven'] = (0, 0, 0); k = K(sc, 'oven'); k.box(3.4, .14, 1.9, 0, .28, 0, col='#5b5e60', b=.02, metal=.3)
    for sx in (-1.45, 0, 1.45):
        for sz in (-.75, .75): k.box(.12, .26, .12, sx, .13, sz, col=GRAPH, b=.012); k.box(.28, .03, .28, sx, .015, sz, col=GRAPH, b=.008)
    k.put(plate(rrect(3.3, 1.8, .02), .012, .003, uvrect=X('ramp')).x(T(0, .35, 0), R('x', -90)), '#9a9a94', mat='panelE', chart=False)
    # drum
    d = k.at(T(.15, 1.05, 0), R('z', 90)); d.put(lathe([(0, -.85), (.30, -.84), (.46, -.76), (.50, -.64), (.50, .64), (.46, .76), (.30, .84), (0, .85)], 40, crease=50), '#c4beb2', rough=.45, metal=.25)
    for y in (-.6, -.2, .2, .6): d.put(lathe([(.50, y-.05), (.525, y-.04), (.525, y+.04), (.50, y+.05)], 40, edge={0, 2}), GRAPH, rough=.5, metal=.4)
    d.put(lathe([(.505, -.16), (.506, .16)], 40), '#8a4a2c', rough=.6, metal=.5)
    for sx in (-.45, .75): k.box(.10, .5, .9, sx, .60, 0, col='#7f8180', b=.015, metal=.4)
    # hopper
    q = k.at(T(-1.25, 1.35, 0)); a = np.array
    def frustum(w0, w1, h, t, c):
        for r_ in range(4): m = q.at(R('y', 90*r_)); sl = math.hypot(h, (w1-w0)/2); an = math.degrees(math.atan2((w1-w0)/2, h)); m.at(T(0, 0, w0/2), R('x', an)).put(plate(np.array([(-w0/2, 0), (w0/2, 0), (w1/2, sl), (-w1/2, sl)]), t, .004, back=True), c, rough=.5, metal=.2)
    frustum(.30, 1.05, .62, .02, '#c9a63a'); q.put(ring(rrect(1.07, 1.07, .03), [(0, -.02), (.035, -.02), (.035, .03), (0, .03)]).x(T(0, .63, 0), R('x', -90)), GRAPH, rough=.5)
    q.put(blob(.92, .34, .92, .6, 14, 8, np.random.default_rng(3), .06).x(T(0, .50, 0)), '#9a6a47', mat='soil', rough=.98, chart=False); q.box(.32, .42, .32, 0, -.20, 0, col='#7f8180', b=.02, metal=.4); q.box(.10, 1.2, .10, -.42, -.40, .42, col=GRAPH); q.box(.10, 1.2, .10, -.42, -.40, -.42, col=GRAPH); q.cyl(.12, .6, .1, -.33, 0, ax='x', col='#7f8180', metal=.6)
    for n in range(4): q.tube([(-.5+n*.33, .66, -.52), (-.5+n*.33, .66, .52)], .012, ALU, metal=.8, seg=6)
    # condenser stack, tanks, pipes, vent
    q = k.at(T(1.25, .36, -.42)); q.put(lathe([(0, 0), (.22, 0), (.24, .02), (.24, .95), (.20, 1.05), (.09, 1.10), (.09, 1.55), (.12, 1.57), (.12, 1.62), (.075, 1.62), (.075, 1.2)], 28, crease=40), '#d6d1c5', rough=.4)
    for n in range(7): q.put(lathe([(.24, .22+n*.09), (.31, .225+n*.09), (.31, .235+n*.09), (.24, .24+n*.09)], 28), ALU, metal=.8, rough=.35)
    q = k.at(T(1.25, .36, .38)); q.put(lathe([(0, 0), (.25, 0), (.28, .03), (.28, .62), (.24, .72), (.10, .77), (0, .77)], 28, crease=50), '#3c6f8a', rough=.4); q.at(T(0, .36, .283)).decal('h2o', .26, .124)
    k.tube([(.95, 1.35, 0), (1.05, 1.75, 0), (1.25, 1.75, -.2), (1.25, 1.45, -.42)], .045, '#a8623a', metal=.8, rough=.35, rad=.12); k.tube([(1.25, .52, -.16), (1.25, .52, .1)], .03, ALU, metal=.8); k.tube([(1.25, 1.13, .38), (1.25, 1.25, .38), (.6, 1.28, .62), (.6, .5, .62), (.6, .42, .95), (.6, .05, 1.1)], .022, ALU, metal=.8, rad=.08)
    q = k.at(T(.15, .36, .86)); q.box(.70, .85, .16, 0, .48, 0, col='#c9c1b2', b=.02); q.plate(.62, .76, 0, .48, .08, .012, .02, col='#d5cfc2', mat='panelE', uvr=sub(X('equipB'), .3, 0, .85, 1)); q.decal('warn2', .22, .11, -.15, .98, .083); q.glow(box(.16, .05, .006, .002).x(T(.12, .72, .098)), '#ff8a3c', CH['lamp'], .8); q.glow(lathe([(.022, 0), (0, .02)], 10).x(T(.24, .85, .09), R('x', 90)), '#46e39a', CH['ok'], 1.)
    k.anchor('anchor_oven', .15, 1., 1.0); k.anchor('anchor_oven_vent', 1.25, 2.0, -.42)
    k.decal('hazard', 3.3, .12, 0, .28, .953)
    # tailings heap
    rng = np.random.default_rng(3)
    k.put(blob(1.9, .9, 1.6, .85, 22, 10, rng, .07).x(T(-.5, 0, -1.75)), '#7a5236', mat='soil', rough=.98, chart=False)

def pad(sc):
    """landing pad, own origin. y=0 top of the sintered plates"""
    sc.pivot['pad'] = (0, 0, 0); k = K(sc, 'pad')
    def pm(rm, a, sp):
        def f(x, y, d): r = rm+y; an = np.radians(a)+x/rm; return np.c_[r*np.sin(an), d-.04, r*np.cos(an)]
        return f
    cols = ['#6d5a4b', '#75614f', '#665446', '#7b6653']
    k.put(plate(circle2(1.96, 36), .04, .01).x(T(0, -.04, 0), R('x', -90)), cols[0], mat='panelP', chart=False)
    for r0, r1, n in ((2.0, 5.0, 12), (5.0, 8.4, 20), (8.4, 12.0, 28)):
        for c in range(n): rm = (r0+r1)/2; w = rm*math.radians(360/n); k.put(plate(rrect(w-.05*rm/r1, r1-r0-.05, .05), .04, .012, (), .8, pm(rm, c*360/n, 360/n)), cols[(c*7+n) % 4], mat='panelP', chart=False)
    ann = lambda r0, r1, c, y=.006, seg=72, a0=0, a1=360: k.put(lathe([(r1, y), (r0, y)], seg, a0, a1), c, mat='paint', rough=.8, chart=False)
    ann(9.6, 9.85, '#d8d2c2'); ann(10.05, 10.12, '#d8d2c2'); 
    for q in range(8): ann(6.2, 6.7, TEAL if q % 2 else '#d8d2c2', .006, 8, q*45+6, q*45+39)
    k.decal('emblem', 5.2, 5.2, 0, .008, 0, ('x', -90)); k.decal('n01', 1.6, 1.6, 0, .008, 7.9, ('x', -90))
    for c in range(16):
        q = k.at(azi(c*22.5, 11.35, 0)); q.put(lathe([(.17, -.02), (.17, .03), (.12, .07), (.10, .07)], 20, edge={1}), GRAPH, rough=.5, metal=.3); q.glow(lathe([(.10, .065), (.085, .10), (0, .115)], 16), '#bff5e8' if c % 4 else '#e9f27a', CH['pad'], 1.)
    k.put(lathe([(12.0, -.35), (12.3, -.30), (12.25, .0), (12.0, .02)], 72, crease=30), '#6d5a4b', mat='paint', rough=.95, chart=False)
    # low blast berm segments on the station side
    rng = np.random.default_rng(9); sc.meta['padbags'] = []
    for row in range(2):
        for c in range(46): a = 18+c*2.2+row; sc.meta['padbags'].append([round(float(v), 3) for v in (13.6*math.sin(math.radians(a))+rng.normal(0, .03), .08+row*.18, 13.6*math.cos(math.radians(a))+rng.normal(0, .03), math.radians(a)+rng.normal(0, .06), rng.uniform(.95, 1.1), int(rng.random() < .5))])

def misc(sc):
    k = K(sc, 'ext_kit')
    # the cairn by the ramp: stacked stones
    rng = np.random.default_rng(12); y = 0; q = k.at(T(3.35, 0, 11.6))
    for n, (w, h, d, c) in enumerate(((1.05, .34, .95, '#6b5344'), (.82, .27, .76, '#7d6552'), (.86, .20, .60, '#5a4f49'), (.58, .24, .52, '#8a6d55'), (.50, .15, .42, '#6d5a4e'), (.33, .20, .30, '#94775c'), (.24, .10, .2, '#5d534e'), (.13, .11, .12, '#a0805f'))):
        q.at(T(rng.normal(0, .03), y+h*.46, rng.normal(0, .03)), R('y', rng.uniform(0, 360)), R('x', rng.normal(0, 3))).put(blob(w, h, d, .78, 22, 14, rng, .085), c, mat='stone', rough=.95, chart=False); y += h*.86
    for n in range(7): a = n*.9+.4; s = rng.uniform(.12, .3); q.at(T(.75*math.sin(a), s*.2, .75*math.cos(a)), R('y', a*70)).put(blob(s, s*.6, s*.8, .8, 12, 8, rng, .1), '#6b5344', mat='stone', rough=.95, chart=False)
    q.at(T(0, .30, .56), R('x', -14)).plate(.42, .18, d=.012, r=.012, col=ALU, metal=.8, rough=.35); q.at(T(0, .30, .575), R('x', -14)).decal('cairn', .36, .088)
    # floodlight poles
    sc.meta['floods'] = []
    for (x, z, yaw, h) in ((-3.6, 12.6, 150, 3.6), (20.2, 17.4, 60, 3.4), (-11.8, -15., 200, 3.6), (9.4, 10.6, 40, 3.0)):
        q = k.at(T(x, 0, z), R('y', yaw)); 
        for a in (0, 120, 240): q.at(R('y', a)).tube([(0, .75, .03), (0, .03, .62)], .018, ALU, metal=.7, rough=.45, seg=7); q.at(R('y', a)).cyl(.06, .02, 0, 0, .62, col=GRAPH, seg=12)
        q.cyl(.032, h, 0, .1, 0, col='#b9b5ab', metal=.5, rough=.45, seg=12); q.cyl(.045, .16, 0, .7, 0, col=GRAPH, seg=12); q.box(.86, .06, .06, 0, h+.05, 0, col=GRAPH, b=.01)
        for s in (-1, 1): m = q.at(T(s*.25, h+.13, .05), R('x', 28)); m.box(.40, .26, .11, 0, 0, 0, col=GRAPH, b=.018); m.glow(box(.34, .20, .008, .003).x(T(0, 0, .058)), '#fff3dd', CH['flood'], 1.); [m.box(.36, .008, .05, 0, yy, -.075, col='#3a3d40', b=.002) for yy in np.linspace(-.1, .1, 6)]
        p = q.M @ np.array([0, h+.1, .1, 1]); f = q.M[:3, :3] @ np.array([0, -math.sin(math.radians(28)), math.cos(math.radians(28))]); sc.meta['floods'].append([round(float(v), 3) for v in (*p[:3], *f)]); q.box(.3, .36, .2, .0, .2, -.02, col='#c9c1b2', b=.02)
    # anemometer mast + wind sock hoop (rotor is separate)
    q = k.at(T(8.3, 0, 8.6)); q.cyl(.035, 4.2, col='#b9b5ab', metal=.5, seg=12); q.box(.6, .06, .6, 0, .02, 0, col=GRAPH, b=.015)
    for a in (45, 165, 285): q.at(R('y', a)).tube([(0, 2.6, .02), (0, .05, 1.3)], .005, '#8f918f', metal=.8, seg=4)
    q.box(.7, .035, .035, .25, 3.9, 0, col=ALU, metal=.7); q.box(.22, .30, .14, 0, 1.4, .09, col='#d6d1c5', b=.02); [q.put(lathe([(.02, .0), (.075, .01), (.075, .018), (.02, .03)], 16).x(T(.55, 3.92+n*.028, 0)), '#e4e0d6') for n in range(7)]
    sc.pivot['anemo'] = (8.3, 4.22, 8.6); r_ = K(sc, 'anemo'); r_.cyl(.02, .08, col=GRAPH, seg=10)
    for a in (0, 120, 240): m = r_.at(R('y', a)); m.tube([(0, .05, 0), (0, .05, .20)], .005, ALU, metal=.8, seg=5); m.at(T(0, .05, .22), R('z', 90)).put(lathe([(0, 0), (.03, .008), (.045, .035), (.043, .035), (.028, .012), (0, .004)], 12, crease=60), GRAPH, rough=.5)
    # tanks and crates beside the workshop / airlock
    q = k.at(T(-8.3, 0, 4.4), R('y', 8))
    for n in range(3): m = q.at(T(-.78*n, 0, 0)); m.put(lathe([(0, .16), (.18, .17), (.29, .24), (.33, .36), (.33, 1.30), (.29, 1.42), (.18, 1.49), (.07, 1.50), (.07, 1.58), (0, 1.58)], 28, crease=50), ['#d6d1c5', '#cfc8ba', TEAL][n], rough=.42); [m.put(lathe([(.333, y-.025), (.343, y-.018), (.343, y+.018), (.333, y+.025)], 28), GRAPH) for y in (.45, 1.2)]; m.at(T(0, .84, .334)).decal(['o2', 'o2', 'h2o'][n], .30, .143); m.tube([(0, 1.58, 0), (0, 1.68, 0), (.25, 1.70, -.2)], .014, ALU, metal=.8)
    q.box(2.6, .10, .85, -.78, .10, 0, col=GRAPH, b=.02); q.tube([(-1.95, .5, .42), (.40, .5, .42)], .018, ALU, metal=.7); q.tube([(-1.95, 1.15, .42), (.40, 1.15, .42)], .018, ALU, metal=.7); [q.box(.05, 1.25, .05, x, .66, .42, col=ALU, metal=.7) for x in (-1.95, .40)]
    for (w, h, d, x, y_, z, c, yw, lb) in ((1.1, .62, .72, -3.6, 0, 9.0, '#c8c0ae', 12, 'label'), (.9, .5, .62, -3.55, .63, 9.02, '#2f6a6d', 4, 'label2'), (.8, .45, .6, -4.7, 0, 9.6, '#8d8f8b', -22, 'label'), (1.2, .7, .8, 4.9, 0, 8.4, '#c8c0ae', -8, 'pwr'), (.7, .4, .5, 5.0, .71, 8.4, '#c8c0ae', 14, 'o2'), (1.0, .55, .7, 21.4, 0, 21.6, '#8d8f8b', 30, 'h2o'), (.7, .42, .5, -13.4, 0, -10.2, '#c8c0ae', 50, 'label')): crate(k, w, h, d, x, y_, z, c, yw, label=lb)
    # battery cabinets north of the hab feeding from the solar field
    q = k.at(T(3.2, 0, -7.6), R('y', 180)); 
    for n in range(3): q.box(.86, 1.25, .62, -1+n*.95, .72, 0, col='#d0c9bb', b=.025); q.plate(.78, 1.14, -1+n*.95, .72, .31, .012, .02, col='#d6cfc0', mat='panelE', uvr=sub(X('equipB' if n % 2 else 'equipA'), .1, 0, .6, 1)); q.glow(box(.10, .02, .006, .002).x(T(-1+n*.95+.2, 1.2, .325)), '#46e39a', CH['ok'], 1.)
    q.box(3.0, .12, .8, -.05, .05, 0, col=GRAPH, b=.02); q.decal('pwr', .34, .162, -1, 1.02, .326); q.decal('warn2', .24, .12, .9, .9, .326)
    # cable runs: draped on terrain by world.js
    sc.pivot['cables'] = (0, 0, 0); c = K(sc, 'cables'); rng = np.random.default_rng(8)
    def run(pts, r, col, wob=.18):
        p = smooth_path(pts, .35); n = len(p); w_ = np.cumsum(rng.normal(0, 1, (n, 2)), 0); w_ -= np.linspace(0, 1, n)[:, None]*w_[-1]; w_ = w_/max(1e-6, np.abs(w_).max())*wob; p[:, 0] += w_[:, 0]; p[:, 2] += w_[:, 1]; p[:, 1] = p[:, 1]+r*.6; c.put(tube(p, r, 6), col, rough=.75, pat=.5)
    run([(2.6, .0, -8.2), (1.5, 0, -12), (.6, 0, -18), (0, 0, -24), (0, 0, -32), (.2, 0, -40)], .032, RUB); run([(3.0, .0, -8.2), (2.2, 0, -13), (1.3, 0, -20), (.7, 0, -30), (.9, 0, -39)], .024, '#a8571f')
    for row, z in ((0, -28), (1, -36)):
        for x in (-12, -4, 4, 12): run([(x+.4, 0, z-1.2), (x*.8, 0, z-2.1), (x*.4, 0, z-2.2), (0.2, 0, z-1.8)], .015, RUB, .22)
    run([(-3.2, 0, -3.8), (-7, 0, -5), (-12, 0, -6.6), (-15.0, 0, -8.2)], .022, RUB); run([(4.2, 0, 5.6), (9, 0, 9), (16, 0, 15.4), (24.6, 0, 21.2)], .03, '#3c6f8a', .3); run([(3.9, 0, 5.4), (10, 0, 10), (17, 0, 14.2), (24, 0, 19.0)], .022, RUB, .35)
    run([(-2.0, 0, 5.4), (-3.2, 0, 9), (-3.6, 0, 12.4)], .014, RUB); run([(2.0, 0, 5.4), (5.6, 0, 7.6), (9.4, 0, 10.4)], .014, RUB); run([(-3.4, 0, 4.6), (-14, 0, 14), (-34, 0, 32), (-58, 0, 52)], .02, RUB, .8)
