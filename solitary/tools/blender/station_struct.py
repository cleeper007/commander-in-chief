"""Cairn Station: structural shell (hab drum, airlock, corridors, workshop box, greenhouse tunnel), outside and inside."""
from station_kit import *
from station_cells import INT, EXT, DEC, DEC_W, DEC_H, uv
BONE, BONE2, GRAPH, MID, TEAL, LIME, ALU, WARM = '#d6cfc0', '#e3ddd0', '#2b2d30', '#7f8180', '#0f5e63', '#d7e04a', '#b4b6b8', '#a97f50'
RUB = '#1b1c1e'; FL = 0.70
def I(n): return uv(INT[n])
def X(n): return uv(EXT[n])
def D(n): return uv(DEC[n], DEC_W, DEC_H)
def sub(r, a, b, c, d): return (r[0]+a*(r[2]-r[0]), r[1]+b*(r[3]-r[1]), r[0]+c*(r[2]-r[0]), r[1]+d*(r[3]-r[1]))
def inw(a, r, y=FL):
    m = azi(a, r, y); return m @ R('y', 180)

class K:
    """drawing cursor: group + local frame"""
    def __init__(s, sc, g, M=np.eye(4), L=''): s.sc, s.g, s.M, s.sfx = sc, g, M, L
    def at(s, *ms):
        M = s.M
        for m in ms: M = M @ m
        return K(s.sc, s.g, M, s.sfx)
    def put(s, part, col=BONE, rough=.55, metal=0., mat='solid', pat=0., dust=1., **k): s.sc.add(s.g, mat, part.x(s.M), col, rough, metal, pat, dust, **k); return s
    def box(s, w, h, d, x=0, y=0, z=0, col=BONE, b=.008, rot=None, base=False, **k):
        """y is centre unless base=True"""
        m = T(x, y+(h/2 if base else 0), z)
        if rot: m = m @ R(*rot)
        return s.put(box(w, h, d, b).x(m), col, **k)
    def cyl(s, r, h, x=0, y=0, z=0, col=BONE, ax='y', seg=20, b=.006, r2=None, caps='both', **k):
        m = T(x, y, z) @ {'y': np.eye(4), 'x': R('z', -90), 'z': R('x', 90)}[ax]; return s.put(cyl(r, h, seg, b, r2, caps).x(m), col, **k)
    def tube(s, pts, r=.015, col=GRAPH, seg=8, rad=.06, smooth=False, **k):
        p = smooth_path(pts) if smooth else (round_path(pts, rad) if len(pts) > 2 else np.array(pts, float)); return s.put(tube(p, r, seg), col, **k)
    def cable(s, a, b, sag=.12, r=.007, col=RUB, side=(0, 0, 0), n=9, **k): return s.put(cable(a, b, sag, r, 5, n, side), col, rough=.6, pat=.5, **k)
    def plate(s, w, h, x=0, y=0, z=0, d=.02, r=.02, b=.004, col=BONE, holes=(), mat='solid', rot=None, uvr=None, pre=None, chart=False, **k):
        """rounded plate in XY plane facing +Z with centre x,y and back at z"""
        m = T(x, y, z)
        if rot: m = m @ R(*rot)
        return s.put(plate(rrect(w, h, r), d, b, holes=holes, uvrect=uvr).x(m), col, mat=mat, chart=chart, **k)
    def top(s, w, dd, x=0, y=0, z=0, t=.04, r=.03, col=BONE, chart=True, mat='solidL', **k):
        """horizontal slab with top surface at y, lightmapped"""
        return s.put(plate(rrect(w, dd, r), t, .006, back=True).x(T(x, y-t, z), R('x', -90)), col, mat=mat, chart=chart, **k)
    def decal(s, name, w, h, x=0, y=0, z=0, rot=None, col='#ffffff', alpha=1., **k):
        m = T(x, y, z)
        if rot: m = m @ R(*rot)
        return s.put(quadgrid(w, h, uvrect=D(name)).x(m), col, mat='decal', rough=.7, metal=alpha, chart=False, **k)
    def glow(s, part, col, ch, power=1.): s.sc.add(s.g, 'glow', part.x(s.M), col, power, 0, ch/16, 0, chart=False); return s
    def anchor(s, name, x=0, y=0, z=0, face=(0, 0, 1)):
        p = s.M @ np.array([x, y, z, 1]); f = s.M[:3, :3] @ np.array(face, float); s.sc.anchors[name] = dict(p=[round(float(v), 4) for v in p[:3]], yaw=round(float(math.atan2(f[0], f[2])), 4)); return s
# glow channels: 0 hab ceiling, 1 workshop, 2 airlock, 3 grow, 4 status green, 5 status amber, 6 status red, 7 teal strip, 8 floodlights, 9 pad ring, 10 warm lamps, 11 beacon
CH = dict(hab=0, ws=1, air=2, grow=3, ok=4, amber=5, red=6, teal=7, flood=8, pad=9, lamp=10, beacon=11)

WIN = [60, 120, 180, 240, 300]  # drum windows
def win_size(a): return (1.5, .82, .22) if a == 180 else (.74, .74, .24)
WY = 2.18   # window centre height

def drum(sc):
    e, i = K(sc, 'ext_main'), K(sc, 'int_hab')
    Ro = 4.85; seam = .022
    # ---- outside panels: 12 columns
    for c in range(12):
        a = c*30; w = Ro*math.radians(30)-seam; door = a in (0, 90, 270)
        ce = cylmap(Ro-.045, a, 0); hole = []
        if a in WIN:
            ww, wh, wr = win_size(a); hole = [rrect(ww+.1, wh+.1, wr+.04, 0, WY)]
        var = ['panA', 'panB'][(c*7 % 3) == 1]; tint = [BONE, '#cfc7b7', '#dbd5c8', '#d2c9ba'][(c*5) % 4]
        if not door:
            e.put(plate(rrect(w, 1.36, .03, 0, 2.18), .045, .008, hole, .28, ce, X(var)), tint, mat='panelE', chart=False)
            e.put(plate(rrect(w, .72, .03, 0, 1.11), .045, .008, (), .28, ce, X('skirt')), '#c4bcad', mat='panelE', chart=False)
            e.put(plate(rrect(w, .50, .02, 0, .44), .02, .008, (), .28, ce, sub(X('louvre'), 0, 0, 1, 1)), '#45474a', mat='panelE', chart=False)
        else:
            e.put(plate(rrect(w, .16, .02, 0, 3.0), .045, .006, (), .28, ce), tint)
        e.put(plate(rrect(w, .22, .02, 0, 2.99+.02), .05, .006, (), .28, ce), TEAL if c % 12 not in (4, 8) else BONE, rough=.5)
        e.put(plate(rrect(w, .24, .02, 0, 3.27), .045, .006, (), .28, ce), BONE, rough=.6)
        # backing shell (blocks light)
        cb = cylmap(Ro-.075, a, 0); fullw = (Ro-.075)*math.radians(30)+.01
        h2 = [rrect(1.9, 2.3, .1, 0, FL+1.13)] if door else hole
        e.put(plate(rrect(fullw, 3.5, 0, 0, 1.72), .02, 0, h2, .3, cb, sides=False), '#17181a', rough=.9, dust=.3)
        # roof segment
        prof = lambda t: 3.40+.98*(1-(1-t)**1.7)
        def roof(x, y, d, a=a): 
            t = (y+1.8)/3.6; r = 4.92-t*3.72; an = np.radians(a+x/2.4*30*(1-.018/np.maximum(r, .3)*0)); return np.c_[(r)*np.sin(an), prof(t)+d, r*np.cos(an)]
        e.put(plate(rrect(2.37, 3.56, .04), .05, .01, (), .3, roof, X('roof')), ['#cdc5b6', '#d6cfc0', '#c6beb0'][c % 3], mat='panelE', chart=False)
        # rib over roof seams
        an = a+15; e.put(tube([azi(an, 4.93-t*3.7, prof(t)+.055)[:3, 3] for t in np.linspace(0, 1, 9)], .022, 6), '#9a968c', metal=.6, rough=.45)
        # vertical seam battens with bolts
        if not (a in (0, 90, 270) or (a+30) % 360 in (0, 90, 270)):
            m = azi(an, Ro-.01); e.at(m).box(.05, 2.62, .03, 0, 2.03, 0, col='#aaa496', b=.006, metal=.3)
            for y in np.arange(.85, 3.3, .3): e.at(m, T(0, y, .015), R('x', 90)).put(bolt(.011, .008), ALU, metal=.9, rough=.4)
    # rings: base flange, eave gutter, crown
    e.put(lathe([(4.98, .02), (4.98, .16), (4.90, .20), (4.84, .20)], 72, edge={1}), GRAPH, rough=.6)
    e.put(lathe([(4.80, 3.36), (4.94, 3.36), (4.99, 3.40), (4.99, 3.46), (4.94, 3.49), (4.86, 3.49)], 72, edge={1, 3}), '#b9b2a4', rough=.5, metal=.2)
    e.put(lathe([(4.8, .70), (4.88, .70), (4.88, .735), (4.8, .735)], 72), GRAPH, metal=.4)
    e.put(lathe([(1.34, 4.36), (1.34, 4.46), (1.28, 4.50), (.62, 4.52), (.62, 4.62), (.58, 4.65), (0, 4.67)], 40, edge={1, 4}), BONE, rough=.5)
    e.put(lathe([(4.78, 3.33), (3.0, 3.80), (1.25, 4.30), (0, 4.35)], 36, crease=80), '#17181a', rough=.9)
    for k in range(12): e.at(azi(k*30, 1.18, 4.49)).put(bolt(.018, .014), ALU, metal=.9, rough=.4)
    # roof hatch wheel, antenna stubs, vents
    h = e.at(T(0, 4.66, 0)); h.put(lathe([(.20, .06), (.225, .08), (.20, .10), (.175, .08), (.20, .06)], 24), MID, metal=.7, rough=.4); h.cyl(.03, .09, col=MID, metal=.7)
    for k in range(3): h.at(R('y', k*120)).tube([(0, .08, 0), (0, .08, .2)], .01, MID, metal=.7)
    for (a, r, ht) in ((200, 1.9, 1.55), (212, 1.75, .95), (225, 2.1, 1.2)):
        y0 = 4.05; m = e.at(azi(a, r, y0)); m.cyl(.07, .12, col=GRAPH); m.cyl(.035, .18, y=.1, col=BONE); m.cyl(.012, ht, y=.2, r2=.006, col='#c9c9c4', metal=.5, rough=.35, seg=8)
        if ht > 1: 
            for q in (.55, .7, .82): m.at(T(0, .2+ht*q, 0), R('y', a*3+q*100)).cyl(.005, .5-q*.3, -(.5-q*.3)/2, 0, 0, ax='x', seg=6, col=ALU, metal=.8)
    m = e.at(azi(150, 2.5, 3.92)); m.cyl(.16, .34, col=BONE); m.put(lathe([(.17, .30), (.26, .36), (.27, .40), (.20, .47), (0, .49)], 24, edge={1, 2}), GRAPH, rough=.5)
    m = e.at(azi(330, 2.6, 3.88)); m.cyl(.13, .3, col=BONE); m.put(lathe([(.14, .26), (.22, .32), (.22, .36), (0, .42)], 24, edge={1}), GRAPH, rough=.5)
    # white dome radome
    m = e.at(azi(35, 2.9, 3.80)); m.cyl(.24, .1, col=GRAPH); m.put(lathe([(.25, .10), (.25, .22), (.215, .33), (.13, .42), (0, .46)], 24, crease=60), '#e2ddd2', rough=.45)
    # radiator rack on the roof north side + conduits
    m = e.at(azi(180, 3.35, 4.0), R('x', 12)); 
    for k in range(3):
        q = m.at(T((k-1)*.92, .28, 0), R('x', -72)); q.put(plate(rrect(.86, 1.5, .02), .04, .006, uvrect=X('radiator'), back=True), '#cfccc4', mat='panelE', chart=False)
        q.tube([(-.35, -.75, -.03), (-.35, -.95, -.10)], .015, ALU, metal=.8); q.tube([(.35, -.75, -.03), (.35, -.95, -.1)], .015, ALU, metal=.8)
    m.tube([(-1.4, .05, .3), (1.4, .05, .3)], .03, ALU, metal=.8, rough=.35)
    # external cable tray running round the drum below the teal band, only between openings
    for a0, a1 in ((104, 256), (18, 76), (284, 342)):
        def arc(r, y, n=26): return [azi(t, r, y)[:3, 3] for t in np.linspace(a0, a1, n)]
        for q, (dy, rr, col) in enumerate(((0, .02, RUB), (.045, .014, '#a8571f'), (.085, .02, '#3a3c40'))): e.put(tube(arc(Ro+.055, 1.505+dy-.03), rr, 6), col, rough=.6, pat=.5)
        for t in np.arange(a0+4, a1, 11): e.at(azi(t, Ro+.03, 1.515)).box(.035, .20, .10, col='#8d897f', metal=.5, b=.005)
    # ladder at azimuth 205..: next to the N window
    m = e.at(azi(210, Ro+.02, 0))
    for sx in (-.2, .2): m.tube([(sx, .35, .14), (sx, 3.52, .14), (sx, 4.05, -.15), (sx, 3.95, -.6)], .018, '#b7ae3b', metal=.1, rough=.5, seg=8)
    for y in np.arange(.5, 3.5, .29): m.cyl(.013, .4, -.2, y, .14, ax='x', col='#a9a9a2', metal=.7, rough=.45, seg=8)
    for y in (.8, 1.9, 3.0):
        for sx in (-.2, .2): m.box(.03, .03, .15, sx, y, .07, col=GRAPH, b=.004)
    # external equipment boxes
    m = e.at(azi(30, Ro, 0)); m.box(.8, .62, .3, 0, 1.12, .15, col='#c9c1b2', b=.02); m.plate(.7, .5, 0, 1.12, .30, .015, .02, col='#c9c1b2', mat='panelE', uvr=sub(X('equipA'), 0, 0, .5, .75)); m.tube([(-.25, .8, .15), (-.25, .1, .15), (-.25, .06, .9)], .025, RUB, pat=.5); m.tube([(.1, .8, .15), (.1, .12, .15), (.1, .05, 1.3)], .035, '#6e6a62', metal=.4)
    m = e.at(azi(330, Ro, 0)); m.box(.95, .8, .34, 0, 1.15, .17, col='#c9c1b2', b=.02); m.plate(.86, .7, 0, 1.15, .34, .015, .02, col='#cfc8ba', mat='panelE', uvr=sub(X('equipB'), 0, 0, .7, 1)); m.tube([(.2, 1.55, .17), (.2, 2.9, .1), (.2, 3.5, .12), (.2, 3.7, -.3)], .03, ALU, metal=.7, rough=.4)
    m = e.at(azi(150, Ro, 0)); m.box(.6, 1.0, .3, .2, 1.2, .15, col=GRAPH, b=.02); m.plate(.52, .9, .2, 1.2, .30, .012, .02, col='#55585b', mat='panelE', uvr=sub(X('louvre'), 0, 0, .45, 1)); 
    for k in range(4): m.cyl(.022, .5, -.45+.09*k, 1.65, .1, col=ALU, metal=.8, rough=.35, seg=10); m.tube([(-.45+.09*k, 1.65, .1), (-.45+.09*k, .9, .1), (0, .82-.0*k, .14)], .014, ALU, metal=.8, rough=.35)
    # windows
    for a in WIN: window(sc, e.at(azi(a, 0)), i.at(azi(a, 0)), *win_size(a), Ro)
    # lettering and stripes
    dc = lambda a, y, nm, w, h, n=10, col='#ffffff': e.put(quadgrid(w, h, n, 1, cylmap(Ro+.006, a, y), 0, D(nm)), col, mat='decal', metal=1., rough=.7, chart=False)
    dc(29, 2.45, 'cairn', 1.9, .465); dc(331, 2.35, 'emblem', .8, .8, 6); dc(210-30+32, 2.4, 'n01', .4, .4, 4)
    dc(150, 2.42, 'cairn', 1.9, .465); dc(120+17, 1.05, 'warn1', .3, .15, 3)
    for a, nm, y, s in ((61+9, 'scorchA', 1.6, .8), (38, 'scorchB', 1.35, .55), (52, 'scorchA', 2.78, .45), (155, 'scorchB', 1.9, .6)): dc(a, y, nm, s, s, 5)
    for a, y, nm in ((70, 1.62, 'punct'), (38.4, 1.36, 'punct2'), (52, 2.79, 'punct')): dc(a, y, nm, .16, .16, 2)
    for k, a in enumerate((45, 75, 135, 165, 195, 225, 255, 285, 315, 344, 16)): dc(a+3, 2.86-.75, ['streakA', 'streakB'][k % 2], 1.1, 1.5, 6)

    # ================= interior
    Ri = 4.56; wc = lambda a, y=0: cylmap(Ri, a, y, True)
    for c in range(12):
        a = c*30; door = a in (0, 90, 270); cm = wc(a); w = Ri*math.radians(30)-.02
        # structural rib at each seam
        rb = i.at(inw(a+15, Ri-.02, 0)); near = (a in (0, 60, 90, 240, 270, 330))
        rb.box(.11, 2.62, .12, 0, FL+1.31, .03, col='#8f918f', b=.018, metal=.35, rough=.45); rb.box(.04, 2.5, .03, 0, FL+1.31, .095, col=GRAPH, b=.006)
        if door: 
            i.put(plate(rrect(w, .34, .01, 0, 3.13), .03, .006, (), .3, cm), BONE2, mat='solidL'); continue
        i.put(plate(rrect(w, .47, .02, 0, FL+.37), .04, .008, (), .3, cm), '#a9aba8', mat='solidL', rough=.6)
        i.put(plate(rrect(w, .12, .01, 0, FL+.07), .06, .01, (), .3, cm), GRAPH, rough=.7, pat=.5)
        if a in WIN:
            ww, wh, wr = win_size(a); mw = ww+.34; sw = (w-mw)/2-.02
            i.put(plate(rrect(mw, 1.52, .05, 0, FL+1.39), .06, .012, [rrect(ww+.04, wh+.04, wr, 0, WY)], .25, cm), BONE2, mat='solidL', rough=.5)
            for s in (-1, 1): 
                if sw > .15: i.put(plate(rrect(sw, 1.5, .02, s*(mw/2+.02+sw/2), FL+1.39), .035, .008, (), .3, cm, sub(I('wallA'), *((.0, 0, .5, 1) if s < 0 else (.5, 0, 1, 1)))), '#f2eee6', mat='panelI')
        else:
            for s in (-1, 1): i.put(plate(rrect(w/2-.012, 1.5, .02, s*w/4, FL+1.39), .035, .008, (), .3, cm, I('wallA' if (c+(s > 0)) % 2 else 'wallB')), '#f2eee6', mat='panelI')
        i.put(plate(rrect(w, .36, .02, 0, FL+2.36), .03, .006, (), .3, cm), '#c9c7bf', mat='solidL', rough=.6)
        i.put(plate(rrect(Ri*math.radians(30)+.02, 2.9, 0, 0, FL+1.25), .004, 0, [rrect(*win_size(a), 0, WY)] if a in WIN else (), .3, wc(a), sides=False), '#1c1d1f', rough=.9)
    # service band: handrail, ducts and cable looms round the top of the wall
    for a0, a1 in ((18, 73), (107, 253), (287, 342)):
        arc = lambda r, y, n=30: [azi(t, r, y)[:3, 3] for t in np.linspace(a0, a1, n)]
        i.put(tube(arc(4.36, 3.13), .055, 10), '#c3c1b8', rough=.5); i.put(tube(arc(4.42, 3.02), .018, 6), TEAL, rough=.4); i.put(tube(arc(4.42, 2.97), .014, 6), '#a8571f', rough=.5, pat=.5); i.put(tube(arc(4.43, 2.93), .012, 6), RUB, pat=.5)
        for t in np.arange(a0+2, a1, 14): i.at(azi(t, 4.42, 3.05)).box(.03, .3, .12, col=GRAPH, b=.004)
    # ceiling: 12 segments x 2 rings with ribs, hub, ring light
    cy = lambda r: 3.30+.46*(1-(r/4.5)**2)
    for c in range(12):
        a = c*30
        for r0, r1, u in ((4.44, 3.05, 1), (2.45, .95, 0)):
            rm = (r0+r1)/2; wa = rm*math.radians(30)
            def cm(x, y, d, a=a, r0=r0, r1=r1, wa=wa): t = y/(r0-r1)+.5; r = r0+(r1-r0)*t; an = np.radians(a)-x/wa*math.radians(30)*.965; return np.c_[r*np.sin(an), cy(r)-d, r*np.cos(an)]
            n = 1
            for s in ((-.25, .5), (.25, .5)) if u else ((0, 1),): i.put(plate(rrect(wa*s[1]-.02, r0-r1-.02, .02, wa*s[0], 0), .03, .008, (), .25, cm, I('ceil')), '#eeeae2', mat='panelI')
        def lm(x, y, d, a=a): r = 2.75-y; an = np.radians(a)-x/(2.75*math.radians(30))*math.radians(30); return np.c_[r*np.sin(an), cy(r)-d, r*np.cos(an)]
        if c % 2 == 0: 
            i.put(plate(rrect(1.3, .44, .06), .045, .012, [rrect(1.16, .3, .04)], .2, lm), GRAPH, mat='solid'); i.glow(plate(rrect(1.18, .32, .04), .022, 0, (), .2, lm, sides=False), '#fff1dc', CH['hab'], 1.)
        else: i.put(plate(rrect(1.38, .52, .03), .03, .008, (), .2, lm, sub(I('vent'), .02, .02, .98, .98)), '#cfccc4', mat='panelI')
        an = a+15; i.put(tube([azi(an, r, cy(r)-.05)[:3, 3] for r in np.linspace(4.5, .85, 10)], .045, 8), '#8f918f', metal=.35, rough=.45)
    i.put(lathe([(r, cy(r)+.06) for r in (0, 1., 2., 3., 3.8, 4.6)], 36), '#3a3a39', rough=.95)
    i.put(lathe([(.0, 3.56), (.5, 3.56), (.56, 3.58), (.62, 3.66), (.95, 3.68), (.97, 3.80)], 36, edge={1}), '#d8d4ca', rough=.5)
    i.glow(lathe([(.66, 3.652), (.90, 3.672)], 36), '#fff1dc', CH['hab'], 1.0)
    for k in range(6): i.at(R('y', k*60), T(0, 3.55, .34)).box(.035, .012, .2, col=GRAPH, b=.003)
    # floor: polar plates
    def fm(rm, a, span):
        def f(x, y, d): r = rm+y; an = np.radians(a)+x/(rm*math.radians(span))*math.radians(span); return np.c_[r*np.sin(an), FL-.02+d, r*np.cos(an)]
        return f
    for r0, r1, n in ((.62, 1.6, 6), (1.6, 3.0, 12), (3.0, 4.48, 20)):
        sp = 360/n; rm = (r0+r1)/2; w = rm*math.radians(sp)
        for c in range(n): i.put(plate(rrect(w-.012, r1-r0-.012, .015), .02, .004, (), .3, fm(rm, c*sp+(sp/2 if n == 12 else 0), sp), I('floor')), ['#b9b8b2', '#adaca7', '#b4b3ad'][(c*5) % 3], mat='panelI')
    i.put(lathe([(.60, FL-.02), (.60, FL-.004), (.585, FL+.002), (0, FL+.002)], 36), TEAL, rough=.55, mat='solid'); i.at(T(0, FL+.0045, 0)).decal('emblem', .92, .92, rot=('x', -90), alpha=.75)
    i.put(lathe([(4.7, FL-.03), (0, FL-.03)], 48), '#131415', rough=.95)

def window(sc, e, i, w, h, r, Ro):
    """thick two-pane port in the drum wall; frames face local +Z at radius"""
    y = WY; lo = rrect(w, h, r, 0, y, 7)
    def fe(x, yy, d): return np.c_[x, yy, 4.80*np.cos(np.clip(x/4.85, -1, 1))*0+4.79-.0*x+d-(x*x)/9.7]
    e.put(ring(lo, [(.075, .02), (.075, .085), (.06, .10), (.012, .10), (0, .088), (0, -.24)], fe), '#8d8f8f', metal=.5, rough=.4)
    e.put(ring(lo, [(0, .02), (-.028, .02), (-.028, -.02), (0, -.02)], fe), RUB, rough=.8, pat=.5)
    for k in range(0, len(lo), 3):
        p = offset(lo, -.042)[k]; q = fe(np.array([p[0]]), np.array([p[1]]), np.array([.098]))[0]; e.at(T(*q), R('x', 90)).put(bolt(.011, .007), ALU, metal=.9, rough=.35)
    g = plate(rrect(w-.03, h-.03, r-.015, 0, y), .0, 0, (), .2, fe, sides=False); e.put(g, '#9fb0ae', mat='glass', rough=.08, chart=False)
    fi = lambda x, yy, d: np.c_[x, yy, 4.50-d-(x*x)/9.1]
    i.put(ring(lo, [(.07, -.02), (.07, .03), (.055, .045), (.01, .045), (0, .035), (0, -.10), (0, -.30)], fi), '#e9e4d8', rough=.45)
    i.put(ring(lo, [(-.0, -.06), (-.022, -.06), (-.022, -.085), (0, -.085)], fi), RUB, rough=.8, pat=.5)
    i.put(plate(rrect(w-.02, h-.02, r-.01, 0, y), .0, 0, (), .2, lambda x, yy, d: fi(x, yy, d-.07), sides=False), '#a9b8b6', mat='glass', rough=.05, chart=False)
    # little shade roll above
    i.at(T(0, 0, 0)).put(cyl(.028, w*.92, 10, .004, center=True).x(T(0, y+h/2+.13, 4.415), R('z', 90)), TEAL, rough=.6)

def door_leaf(sc, g, pivot, side, outer=True):
    """bi-parting pressure door leaf .68 x 2.08, origin at closed centre; side -1 left (x<0)"""
    sc.pivot[g] = pivot; k = K(sc, g); s = side; w, h = .665, 2.08; wn = rrect(.17, .62, .08, s*.02, .38, 6)
    for f in (1, -1):
        q = k.at(R('y', 0 if f > 0 else 180)); wf = rrect(.17, .62, .08, s*.02*f, .38, 6)
        q.put(plate(rrect(w, h, .03), .06, .012, [wf]), BONE if f > 0 else BONE2, rough=.5)
        q.put(plate(rrect(w-.12, .52, .03, 0, -.62), .075, .008), '#c5bfb2', rough=.5)
        q.put(plate(rrect(w-.12, .30, .03, 0, -.12), .072, .008), TEAL if outer else '#c5bfb2', rough=.45)
        q.put(ring(wf, [(.035, .05), (.035, .075), (.02, .082), (0, .082), (0, 0)]), '#6f7274', metal=.6, rough=.35)
        q.put(plate(rrect(.17, .62, .08, s*.02*f, .38), .02, 0, sides=False), '#8fa3a1', mat='glass', rough=.06, chart=False)
        q.tube([(-s*f*.20, -.30, .07), (-s*f*.20, -.30, .13), (-s*f*.20, .06, .13), (-s*f*.20, .06, .07)], .014, LIME if outer else ALU, rad=.03, rough=.5)
        for yy in (-.92, .92):
            for xx in (-.27, .27): q.at(T(xx, yy, .06), R('x', 90)).put(bolt(.013, .008), ALU, metal=.9, rough=.35)
        q.put(quadgrid(w-.03, .055, uvrect=sub(D('hazard'), 0, 0, .37, 1)).x(T(0, -.955, .0625)), '#ffffff', mat='decal', metal=1, rough=.7, chart=False)
    # interlock seal on the meeting edge
    k.box(.02, h-.02, .10, -s*(w/2-.004), 0, 0, col=RUB, rough=.85, pat=.5, b=.008)

def portal(k, w, h, y0, col, frame_col=GRAPH, wall=(2.6, 2.45), depth=.05, uvr=None, mat='solid', chart=False):
    """flat bulkhead plate with a door opening, facing +Z, floor at y=0 local"""
    W, H = wall; lo = rrect(w, h, .10, 0, h/2+y0, 5)
    k.put(plate(rrect(W, H, .02, 0, H/2), depth, .008, [rrect(w+.02, h+.02, .11, 0, h/2+y0, 5)], uvrect=uvr, back=True), col, mat=mat, chart=chart)
    k.put(ring(lo, [(.11, depth-.01), (.11, depth+.03), (.095, depth+.045), (.03, depth+.045), (0, depth+.02), (0, -.02)]), frame_col, rough=.5, metal=.2)

def airlock(sc):
    e, i = K(sc, 'ext_main'), K(sc, 'int_hab'); z0, z1 = 4.62, 7.46
    # --- interior walls
    L = z1-z0; H = 2.36
    for s in (-1, 1):
        q = i.at(T(s*1.34, FL, (z0+z1)/2), R('y', -90*s))
        q.put(plate(rrect(L, .12, .01, 0, .06), .05, .008), GRAPH, rough=.7)
        for n in range(3):
            x = (n-1)*L/3; q.put(plate(rrect(L/3-.02, 1.62, .03, x, .96), .04, .008, (), None, FLAT, I('wallB' if (n+(s > 0)) % 2 else 'wallA')), '#e9e5dc', mat='panelI')
        q.put(plate(rrect(L, .46, .02, 0, 2.03), .03, .008), '#bfbdb5', mat='solidL')
        q.box(L, 2.6, .02, 0, 1.2, -.04, col='#17181a')
        q.tube([(-L/2+.1, .98, .045), (-L/2+.1, .98, .11), (L/2-.1, .98, .11), (L/2-.1, .98, .045)], .017, LIME, rough=.45, rad=.04)
        q.tube([(-L/2, 1.98, .08), (L/2, 1.98, .08)], .035, ALU, metal=.7, rough=.35); q.tube([(-L/2, 2.1, .06), (L/2, 2.1, .06)], .02, '#a8571f', rough=.5)
    # floor grate, sump, ceiling, lights
    for n in range(4):
        i.put(plate(rrect(1.25, L/4-.015, .01), .03, .004, uvrect=I('grate')).x(T(-.635, FL-.03, z0+L/8+n*L/4), R('x', -90)), '#8a8c8c', mat='panelI'); i.put(plate(rrect(1.25, L/4-.015, .01), .03, .004, uvrect=I('grate')).x(T(.635, FL-.03, z0+L/8+n*L/4), R('x', -90)), '#808282', mat='panelI')
    i.box(2.8, .05, L+.3, 0, FL-.10, (z0+z1)/2, col='#101112')
    for n in range(3): i.put(plate(rrect(2.6, L/3-.02, .03), .03, .008, uvrect=I('ceil')).x(T(0, FL+H, z0+L/6+n*L/3), R('x', 90)), '#e4e0d7', mat='panelI')
    i.box(2.9, .04, L+.4, 0, FL+H+.08, (z0+z1)/2, col='#101112')
    for s in (-1, 1): 
        q = i.at(T(s*1.08, FL+H-.05, (z0+z1)/2), R('z', s*40)); q.box(.18, .05, L-.2, col=GRAPH, b=.012); q.glow(box(.12, .012, L-.3, .004).x(T(0, -.026, 0)), '#f2f6ff', CH['air'], .9)
    # equipment: control panel, bench, bottles, hooks, vents
    q = i.at(T(1.30, FL, 6.55), R('y', -90)); q.box(.62, .72, .10, 0, 1.38, .05, col=GRAPH, b=.02); q.plate(.56, .66, 0, 1.38, .10, .015, .03, col='#ffffff', mat='panelI', uvr=I('ctrl'), chart=True)
    q.glow(plate(rrect(.20, .12, .01), .004, 0, sides=False).x(T(-.13, 1.57, .117)), '#8ff0dc', CH['teal'], .8)
    q = i.at(T(1.30, FL, 5.35), R('y', -90))
    for n in range(4): x = -.42+n*.28; q.cyl(.10, .62, x, .32, .16, col=['#cfc8b8', TEAL, '#cfc8b8', '#8a8c8c'][n], rough=.4, seg=18, b=.03); q.cyl(.035, .10, x, .94, .16, col=ALU, metal=.8, seg=10); q.tube([(x, 1.02, .16), (x, 1.12, .16), (x, 1.12, .02)], .01, ALU, metal=.8)
    q.box(1.2, .05, .06, 0, .82, .26, col=GRAPH); q.box(1.2, .05, .06, 0, .45, .26, col=GRAPH); q.box(1.24, .28, .30, 0, .14, .17, col='#3a3d40', b=.015)
    q = i.at(T(-1.30, FL, 5.8), R('y', 90)); q.top(1.9, .38, 0, .50, .20, .05, .04, col='#3f6a6b', mat='solidL', rough=.7, pat=.5)
    for x in (-.8, 0, .8): q.box(.05, .46, .32, x, .23, .18, col='#8f918f', metal=.4)
    for n, x in enumerate((-.75, -.3, .15, .6)): q.box(.06, .09, .05, x, 1.72, .05, col=GRAPH, b=.01); q.tube([(x, 1.70, .07), (x, 1.62, .10), (x, 1.62, .14), (x, 1.67, .16)], .009, ALU, metal=.8, rad=.02)
    q.put(blob(.34, .62, .2, .6, 14, 8, np.random.default_rng(3), .05).x(T(-.74, 1.34, .16)), '#7d745f', mat='fabric', rough=.95, chart=False); q.put(tube(smooth_path([(-.86, 1.6, .16), (-.75, 1.68, .15), (-.64, 1.6, .16)]), .01, 6), '#4d4738', pat=.5)
    q.put(tube(smooth_path([(.15, 1.64, .12), (.05, 1.3, .13), (.12, .85, .12), (.3, .72, .13), (.42, .95, .12), (.28, 1.35, .12), (.18, 1.62, .13)]), .022, 8), '#2f6f74', rough=.6, pat=.5)
    # inner + outer bulkheads (two skins with the pocket between)
    dw, dh = 1.30, 2.06
    portal(i.at(T(0, FL, 4.37), R('y', 180)), dw, dh, .01, BONE2, TEAL, (2.62, 2.45), .06, mat='solidL', chart=True)
    portal(i.at(T(0, FL, 4.56)), dw, dh, .01, '#d8d4ca', GRAPH, (2.68, 2.36), .05, mat='solidL', chart=True)
    portal(i.at(T(0, FL, 7.50), R('y', 180)), dw, dh, .01, '#d8d4ca', GRAPH, (2.68, 2.36), .05, mat='solidL', chart=True)
    for z, kk, g in ((4.47, i, 'int'), (7.58, e, 'ext')):
        kk.box(2.9, .05, .2, 0, FL-.03, z, col=ALU, metal=.7, rough=.4, b=.01); kk.box(2.9, .2, .24, 0, FL+2.36, z, col='#1a1b1d')
        for s in (-1, 1): kk.box(.12, 2.4, .2, s*1.42, FL+1.2, z, col='#1a1b1d')
    # status lights around the doors
    for z, ry, ch in ((4.30, 180, 'ok'), (4.635, 0, 'amber'), (7.425, 180, 'amber')):
        q = i.at(T(0, FL, z), R('y', ry)); q.box(.5, .09, .05, 0, 2.27, 0, col=GRAPH, b=.015)
        for n, c in enumerate((('#46e39a', 'ok'), ('#ffb13d', 'amber'), ('#ff4636', 'red'))): q.glow(box(.12, .035, .012, .004).x(T(-.15+n*.15, 2.27, .027)), c[0], CH[c[1]], 1.)
    q = i.at(T(0, FL, 4.305), R('y', 180)); q.decal('airlock', .62, .177, 0, 2.40-.0, .006)
    # --- exterior shell: rounded box with panels, tapered nose frame
    sec = rrect(3.06, 3.10, .34, 0, 1.62, 5)
    fz = lambda x, y, d: np.c_[x, y, d]
    q = e.at(T(0, 0, 0)); 
    q.put(ring(sec, [(-.03, 4.4), (-.03, 7.72)]), '#17181a', rough=.9)
    # roof + side panels in 2 bays
    for n in range(2):
        z = 5.42+n*1.52
        for s in (-1, 1):
            m = q.at(T(s*1.505, 0, z+.05), R('y', 90*s)); m.put(plate(rrect(1.49, 1.36, .04, 0, 2.05), .04, .008, uvrect=X('panB' if (n+s) % 3 == 0 else 'panA')), BONE, mat='panelE', chart=False); m.put(plate(rrect(1.49, .74, .04, 0, .97), .04, .008, uvrect=X('skirt')), '#c4bcad', mat='panelE', chart=False); m.put(plate(rrect(1.49, .5, .02, 0, .33), .02, .006, uvrect=X('louvre')), '#45474a', mat='panelE', chart=False)
            m.put(plate(rrect(1.49, .10, .01), .02, .006).x(T(0, 2.86, -.03), R('x', -38)), TEAL, rough=.5)
        q.put(plate(rrect(2.4, 1.49, .03), .05, .01, uvrect=X('roof')).x(T(0, 3.15, z+.05), R('x', -90)), '#cbc3b4', mat='panelE', chart=False)
    q.put(ring(sec, [(.0, 7.55), (.06, 7.58), (.075, 7.62), (.075, 7.74), (.06, 7.77), (-.12, 7.77), (-.12, 7.70)]), GRAPH, rough=.5)
    q.put(plate(rrect(2.84, 2.88, .24, 0, 1.62, 5), .05, .01, [rrect(dw+.02, dh+.02, .11, 0, FL+dh/2+.01, 5)]).x(T(0, 0, 7.69)), BONE, rough=.55)
    q.put(ring(rrect(dw, dh, .10, 0, FL+dh/2+.01, 5), [(.13, .04), (.13, .075), (.11, .095), (.03, .095), (0, .07), (0, -.05)]).x(T(0, 0, 7.69)), TEAL, rough=.45)
    # door header light bar, side lights, keypad, number
    q.box(1.5, .10, .16, 0, FL+2.26, 7.83, col=GRAPH, b=.02); q.glow(box(1.3, .02, .10, .005).x(T(0, FL+2.205, 7.84)), '#fff3dd', CH['flood'], .9)
    for s in (-1, 1): q.box(.10, 1.5, .05, s*.93, FL+1.12, 7.76, col=GRAPH, b=.015); q.glow(box(.035, 1.36, .014, .005).x(T(s*.93, FL+1.12, 7.788)), '#8ff0dc', CH['teal'], .9)
    q.box(.24, .34, .08, 1.20, FL+1.18, 7.77, col='#3a3d40', b=.02); q.glow(box(.15, .08, .008, .002).x(T(1.20, FL+1.27, 7.812)), '#8ff0dc', CH['teal'], .9)
    for r_ in range(3):
        for c_ in range(3): q.box(.036, .03, .014, 1.155+.045*c_, FL+1.19-.045*r_, 7.812, col='#9a9c9a', b=.004)
    for n, c in enumerate((('#46e39a', 'ok'), ('#ffb13d', 'amber'), ('#ff4636', 'red'))): q.cyl(.038, .05, -1.22, FL+1.62-.13*n, 7.74, ax='z', col=GRAPH, seg=14); q.glow(lathe([(.028, 0), (.024, .014), (0, .018)], 12).x(T(-1.22, FL+1.62-.13*n, 7.79), R('x', 90)), c[0], CH[c[1]], 1.)
    q.decal('n01', .34, .34, -1.19, FL+1.95, 7.742+.003); q.decal('warn1', .24, .12, 1.20, FL+.85, 7.745); q.decal('airlock', .5, .143, 1.12, FL+1.62, 7.745)
    q.decal('hazard', 2.0, .11, 0, FL-.18, 7.745)
    for (s, y, z, nm, sz) in ((1, 2.0, 6.2, 'scorchA', .7), (-1, 1.6, 5.4, 'scorchB', .5), (1, 2.3, 7.1, 'scorchB', .4)): m = q.at(T(s*1.549, y, z), R('y', 90*s)); m.decal(nm, sz, sz); m.decal('punct', .13, .13, z=.002)
    for s in (-1, 1): m = q.at(T(s*1.549, 1.95, 6.2), R('y', 90*s)); m.decal('streakA', 1.3, 1.5, -.55); m.decal('streakB', 1.2, 1.4, .75)
    m = q.at(T(1.553, 2.45, 6.1), R('y', 90)); m.decal('cairn', 1.3, .318)
    # roof pipes and handrails on the airlock
    for s in (-1, 1): q.tube([(s*1.62, 1.0, 7.5), (s*1.72, 1.05, 7.5), (s*1.72, 2.3, 7.5), (s*1.62, 2.35, 7.5)], .018, LIME, rough=.5)
    q.tube([(-.8, 3.24, 4.6), (-.8, 3.24, 6.9), (-1.2, 3.22, 7.1), (-1.60, 2.6, 7.1), (-1.60, .2, 7.1)], .03, ALU, metal=.7, rough=.4, rad=.12)
    q.box(.5, .22, .7, .6, 3.30, 6.2, col='#b9b2a4', b=.03); q.cyl(.12, .1, .6, 3.40, 6.2, col=GRAPH)
    # ramp with grip plates and kerbs
    L2 = 3.0; an = math.degrees(math.atan2(FL, L2)); hyp = math.hypot(FL, L2); m = e.at(T(0, FL/2, 7.72+L2/2-.06), R('x', an))
    for n in range(4): m.put(plate(rrect(1.86, hyp/4-.015, .015), .03, .005, uvrect=X('ramp'), back=True).x(T(0, -.03, -hyp/2+(n+.5)*hyp/4), R('x', -90)), '#a9a69e', mat='panelE', chart=False)
    for s in (-1, 1): m.box(.08, .13, hyp, s*.97, -.01, 0, col=GRAPH, b=.012); m.put(quadgrid(hyp-.1, .05, uvrect=D('hazard')).x(T(s*1.0115, -.0, 0), R('y', 90*s)), '#fff', mat='decal', metal=1., rough=.7, chart=False)
    for s in (-1, 1):
        m.tube([(s*.97, .05, -hyp/2+.12), (s*.97, .98, -hyp/2+.12), (s*.97, .98, hyp/2-.35), (s*.97, .05, hyp/2-.35)], .02, '#b7ae3b', rough=.5, rad=.12); m.tube([(s*.97, .52, -hyp/2+.12), (s*.97, .52, hyp/2-.35)], .013, '#b7ae3b', rough=.5)
        m.tube([(s*.97, .05, 0), (s*.97, .98, 0)], .016, '#b7ae3b', rough=.5)
    for z in (8.3, 9.3): e.box(1.7, .06, .08, 0, FL*(1-(z-7.6)/3)-.12, z, col=GRAPH); 
    for s in (-1, 1): e.box(.07, .55, .07, s*.85, .2, 8.2, col=GRAPH, b=.01); e.box(.2, .04, .2, s*.85, .02, 8.2, col=GRAPH, b=.01)
    i.anchor('anchor_door_inner', 0, FL+1.1, 4.45, (0, 0, -1)); e.anchor('anchor_door_outer', 0, FL+1.1, 7.7, (0, 0, 1))
    for s, n in ((-1, 'L'), (1, 'R')): door_leaf(sc, f'door_outer_{n}', (s*.3325, FL+.01+1.04, 7.60), s, True); door_leaf(sc, f'door_inner_{n}', (s*.3325, FL+.01+1.04, 4.465), s, False)

def corridor(sc, side):
    """soft bellows vestibule between hab and annex. side +1 east, -1 west"""
    e, i = K(sc, 'ext_main'), K(sc, 'int_hab'); x0 = 4.42; x1 = 6.42 if side > 0 else 6.05; L = x1-x0
    M = T(0, 0, 0) @ R('y', 90*side)   # local z runs outward along x
    e, i = e.at(M), i.at(M); lo = rrect(1.86, 2.22, .34, 0, FL+1.12, 6)
    zz = np.linspace(x0, x1, int(L/.11)*2+1); amp = lambda k: .045 if k % 2 else 0.
    i.put(ring(lo, [(amp(k), z) for k, z in enumerate(zz)][::-1]), '#8c8a83', mat='fabric', rough=.9, chart=False)
    e.put(ring(lo, [(.20+amp(k), z) for k, z in enumerate(np.linspace(4.7, x1+.1, len(zz)))]), '#6d6a63', mat='fabricE', rough=.95, chart=False)
    for z in (4.86, x1-.06): e.put(ring(lo, [(.14, z-.08), (.29, z-.08), (.31, z-.06), (.31, z+.06), (.29, z+.08), (.14, z+.08)]), GRAPH, rough=.5, metal=.3)
    # flat floor deck, side rails, light strip
    i.put(plate(rrect(1.5, L+.1, .01), .03, .005, uvrect=I('grate')).x(T(0, FL-.02, (x0+x1)/2), R('x', -90)), '#8a8c8c', mat='panelI')
    for s in (-1, 1): i.box(.17, .05, L+.1, s*.83, FL+.005, (x0+x1)/2, col=GRAPH, b=.012); i.tube([(s*.86, FL+1.0, x0+.05), (s*.86, FL+1.0, x1-.05)], .018, LIME, rough=.5)
    i.box(.24, .05, L-.2, 0, FL+2.19, (x0+x1)/2, col=GRAPH, b=.015); i.glow(box(.16, .012, L-.4, .003).x(T(0, FL+2.162, (x0+x1)/2)), '#fff1dc', CH['hab'], .75)
    # hab side portal frame
    fr = rrect(1.90, 2.26, .30, 0, FL+1.13, 6); i.put(ring(fr, [(.16, 4.52), (.16, 4.33), (.14, 4.30), (.02, 4.30), (0, 4.32), (0, 4.6)]), '#d8d4ca', rough=.45)
    i.put(plate(rrect(2.36, 2.62, .02, 0, FL+1.31), .03, .005, [rrect(2.0, 2.36, .3, 0, FL+1.13, 6)]).x(T(0, 0, 4.38), R('y', 180)), BONE2, mat='solidL')
    # raised threshold ramps so nothing pokes through
    for z in (x0, x1): i.box(1.6, .03, .16, 0, FL-.005, z, col=ALU, metal=.7, rough=.4, b=.01)
    q = i.at(T(0, FL, 4.30), R('y', 180)); q.decal('gh' if side > 0 else 'n02', .34 if side > 0 else .2, .16 if side > 0 else .2, 0, 2.50, .035)

def workshop(sc):
    e, i = K(sc, 'ext_main'), K(sc, 'int_ws'); X0, X1, Z = -12., -6., 2.2; H = 2.5; cx = -9
    wn_s = rrect(1.0, .6, .16, 0, 1.55, 6); wn_w = rrect(1.3, .6, .16, 0, 1.55, 6)
    # interior walls: list of (frame, width, window)
    walls = [(T(cx, FL, -Z), 6., None), (T(cx, FL, Z) @ R('y', 180), 6., (wn_s, -.45)), (T(X0, FL, 0) @ R('y', 90), 4.4, (wn_w, 0)), (T(X1, FL, 0) @ R('y', -90), 4.4, 'door')]
    for m, W, wn in walls:
        q = i.at(m); n = 5 if W > 5 else 4; pw = W/n
        dhole = rrect(1.94, 2.28, .32, 0, 1.14, 6)
        q.put(plate(rrect(W+.02, 2.6, 0, 0, 1.25), .004, 0, [wn[0]+np.array([wn[1], 0])] if isinstance(wn, tuple) else ([dhole] if wn else ())).x(T(0, 0, -.05)), '#1c1d1f', rough=.9)
        if wn == 'door':
            for s in (-1, 1): q.put(plate(rrect(1.10, 2.3, .03, s*1.63, 1.22), .04, .008, uvrect=I('wallA')).x(T(0, 0, -.04)), '#dcdad2', mat='panelI')
            q.put(plate(rrect(4.4, .3, .02, 0, 2.4), .045, .008, ()).x(T(0, 0, -.04)), '#c9c7bf', mat='solidL')
            q.put(ring(rrect(1.90, 2.26, .30, 0, 1.13, 6), [(.17, -.05), (.17, .03), (.15, .05), (.02, .05), (0, .03), (0, -.3)]), '#d8d4ca', rough=.45)
            continue
        q.put(plate(rrect(W, .12, .01, 0, .07), .05, .008).x(T(0, 0, -.03)), GRAPH, rough=.7)
        for k in range(n):
            x = -W/2+pw*(k+.5); hl = []
            if wn and abs(x-wn[1]) < (pw+wn[0][:, 0].ptp() if hasattr(wn[0], 'ptp') else pw/2+np.ptp(wn[0][:, 0])/2): 
                pass
            if wn and abs(x-wn[1]) < pw/2+np.ptp(wn[0][:, 0])/2-.02: continue
            q.put(plate(rrect(pw-.016, 1.72, .025, x, 1.02), .035, .008, uvrect=I('wallB' if k % 2 else 'wallA')).x(T(0, 0, -.04)), '#dcdad2', mat='panelI')
        if wn:
            xs = [-W/2+pw*(k+.5) for k in range(n)]; cov = [x for x in xs if abs(x-wn[1]) < pw/2+np.ptp(wn[0][:, 0])/2-.02]; a, b = min(cov)-pw/2, max(cov)+pw/2
            q.put(plate(rrect(b-a-.016, 1.72, .03, (a+b)/2, 1.02), .04, .01, [wn[0]*1.0+np.array([wn[1], 0])]).x(T(0, 0, -.04)), BONE2, mat='solidL')
            lo = wn[0]+np.array([wn[1], 0]); q.put(ring(lo, [(.06, -.02), (.06, .02), (.045, .035), (.01, .035), (0, .025), (0, -.26)]), '#e9e4d8', rough=.45)
            q.put(plate(offset(lo, .008), 0., 0, sides=False).x(T(0, 0, -.06)), '#a9b8b6', mat='glass', rough=.05, chart=False)
        q.put(plate(rrect(W, .56, .02, 0, 2.2), .03, .008).x(T(0, 0, -.04)), '#c9c7bf', mat='solidL')
    # floor + ceiling
    for a in range(6):
        for b in range(4): i.put(plate(rrect(.99, 1.09, .01), .02, .004, uvrect=I('floor')).x(T(X0+.5+a, FL-.02, -Z+.55+b*1.1), R('x', -90)), ['#9a9b98', '#90918e', '#a1a29e'][(a*2+b) % 3], mat='panelI')
    i.box(6.2, .03, 4.6, cx, FL-.05, 0, col='#101112')
    for a in range(4):
        for b in (-1, 0, 1): i.put(plate(rrect(1.48, 1.44, .03), .03, .008, uvrect=I('ceil')).x(T(X0+.75+a*1.5, FL+H, b*1.466), R('x', 90)), '#d9d6cd', mat='panelI')
    i.box(6.2, .03, 4.6, cx, FL+H+.03, 0, col='#101112')
    for z in (-.75, .75): i.box(4.6, .07, .22, cx, FL+H-.04, z, col=GRAPH, b=.015); i.glow(box(4.4, .012, .13, .004).x(T(cx, FL+H-.077, z)), '#f4f3ff', CH['ws'], 1.)
    # ceiling tray, ducts
    for z in (-1.75, 1.8): i.tube([(-11.9, FL+2.28, z), (-6.1, FL+2.28, z)], .09, '#b9b7ae', seg=12, rough=.5)
    for x in np.arange(-11.6, -6.2, .9):
        for z in (-1.75, 1.8): i.put(lathe([(.093, -.02), (.1, -.015), (.1, .015), (.093, .02)], 14).x(T(x, FL+2.28, z), R('z', 90)), GRAPH)
    for n, c in enumerate((RUB, TEAL, '#a8571f')): i.put(tube(smooth_path([(-11.9, FL+2.42, -.2+.05*n), (-10, FL+2.36, -.16+.05*n), (-8, FL+2.41, -.2+.05*n), (-6.1, FL+2.38, -.1+.05*n)], .3), .013, 6), c, pat=.5)
    # ---------- exterior box
    sides = [(T(cx, 0, Z+.25), 6.3, (wn_s, .45)), (T(cx, 0, -Z-.25) @ R('y', 180), 6.3, None), (T(X0-.25, 0, 0) @ R('y', -90), 4.7, (wn_w, 0)), (T(X1+.12, 0, 0) @ R('y', 90), 4.7, 'door')]
    for m, W, wn in sides:
        q = e.at(m); n = 3 if W > 5 else 2; pw = W/n; 
        wl = wn[0]+np.array([wn[1], FL]) if isinstance(wn, tuple) else None
        dh = rrect(2.1, 2.5, .3, 0, FL+1.13)
        q.put(plate(rrect(W, 3.2, 0, 0, 1.75), .004, 0, [wl] if wl is not None else ([dh] if wn else ()), sides=False).x(T(0, 0, -.03)), '#17181a', rough=.9)
        for k in range(n):
            x = -W/2+pw*(k+.5); hs = [wl-np.array([0, 0])] if wl is not None and abs(wl[:, 0].mean()-x) < pw/2 else []
            if wn == 'door':
                s = 1 if x > 0 else -1; q.put(plate(rrect(1.2, 1.7, .03, s*1.72, 2.3), .04, .008, uvrect=sub(X('panA'), 0 if s < 0 else .5, 0, .5 if s < 0 else 1, 1)), BONE, mat='panelE', chart=False); q.put(plate(rrect(1.2, .7, .03, s*1.72, 1.08), .04, .008, uvrect=sub(X('skirt'), 0 if s < 0 else .5, 0, .5 if s < 0 else 1, 1)), '#c4bcad', mat='panelE', chart=False); continue
            q.put(plate(rrect(pw-.02, 1.36, .03, x, 2.18), .045, .008, hs, uvrect=X('panA' if (k+int(W)) % 2 else 'panB')), ['#d6cfc0', '#cdc5b6', '#dbd5c8'][k % 3], mat='panelE', chart=False)
            q.put(plate(rrect(pw-.02, .72, .03, x, 1.12), .045, .008, uvrect=X('skirt')), '#c4bcad', mat='panelE', chart=False); q.put(plate(rrect(pw-.02, .5, .02, x, .46), .02, .008, uvrect=X('louvre')), '#45474a', mat='panelE', chart=False)
            q.put(plate(rrect(pw-.02, .34, .02, x, 3.05), .04, .006), TEAL if k == n-1 else BONE, rough=.5)
            if k: q.box(.05, 2.9, .03, x-pw/2, 1.75, .045, col='#aaa496', b=.006, metal=.3)
            q.decal(['streakA', 'streakB'][k % 2], 1.4, 1.5, x+.3, 2.1, .05)
        if wl is not None:
            q.put(ring(wl, [(.07, .02), (.07, .085), (.055, .10), (.012, .10), (0, .088), (0, -.24)]), '#8d8f8f', metal=.5, rough=.4); q.put(plate(offset(wl, .01), .02, 0, sides=False), '#9fb0ae', mat='glass', rough=.08, chart=False)
            for p in offset(wl, -.04)[::3]: q.at(T(p[0], p[1], .098), R('x', 90)).put(bolt(.011, .007), ALU, metal=.9, rough=.35)
    for sx in (X0-.25, X1+.12):
        for sz in (-1, 1): e.box(.12, 3.3, .12, sx, 1.72, sz*(Z+.25), col=GRAPH, b=.03, rough=.5)
    for a in range(3): e.put(plate(rrect(2.13, 4.72, .03), .05, .01, uvrect=X('roof')).x(T(X0+.80+a*2.12, 3.24, 0), R('x', -90)), ['#cbc3b4', '#d2cabb', '#c4bcae'][a], mat='panelE', chart=False)
    e.box(6.5, .10, 4.86, cx+.07, 3.21, 0, col='#8d897f', b=.02); e.box(6.5, .12, 4.86, cx+.07, .06, 0, col=GRAPH, b=.02)
    # roof kit: tanks, HVAC, pipes
    r_ = e.at(T(-10.6, 3.29, -.9)); 
    for n in range(2):
        q = r_.at(T(0, .34, n*.78)); q.put(lathe([(0, -.95), (.18, -.93), (.27, -.85), (.29, -.74), (.29, .74), (.27, .85), (.18, .93), (0, .95)], 24, crease=60).x(R('z', 90)), ['#d8d3c8', '#c7c0b2'][n], rough=.45)
        for x in (-.6, .6): q.put(lathe([(.295, -.03), (.305, -.025), (.305, .025), (.295, .03)], 24).x(T(x, 0, 0), R('z', 90)), GRAPH); q.box(.08, .2, .5, x, -.26, 0, col=GRAPH)
    q = e.at(T(-7.7, 3.29, .7)); q.box(1.3, .62, 1.0, 0, .33, 0, col='#c9c1b2', b=.03); q.plate(1.1, .46, 0, .34, .50, .02, .02, col='#5b5e60', mat='panelE', uvr=X('louvre')); q.cyl(.34, .06, 0, .64, 0, col=GRAPH, seg=28); q.put(lathe([(.30, .70), (.30, .705), (.05, .72)], 28), '#101112')
    for n in range(5): q.box(.62, .012, .02, 0, .725, -.24+n*.12, col=ALU, metal=.7, b=.002)
    e.tube([(-9.6, 3.45, -.9), (-8.9, 3.45, -.9), (-8.9, 3.45, .4), (-8.35, 3.45, .4)], .035, ALU, metal=.7, rough=.4); e.tube([(-9.6, 3.40, -.1), (-9.2, 3.40, -.1), (-9.2, 3.36, 2.52), (-9.2, .3, 2.52), (-9.2, .08, 3.4)], .03, RUB, pat=.5)
    q = e.at(T(cx, 0, Z+.25)); q.box(.9, 1.1, .34, 2.2, 1.35, .2, col='#c9c1b2', b=.02); q.plate(.8, 1.0, 2.2, 1.35, .37, .012, .02, col='#cfc8ba', mat='panelE', uvr=sub(X('equipB'), 0, 0, .6, 1)); q.decal('cairn', 1.5, .367, -1.95, 2.55, .052); q.decal('n02', .36, .36, -.75, 2.5, .052)
    
    q = e.at(T(cx, 0, -Z-.25), R('y', 180)); q.box(1.4, 1.2, .3, -1.6, 1.4, .18, col=GRAPH, b=.02); q.plate(1.28, 1.08, -1.6, 1.4, .33, .012, .02, col='#8f9294', mat='panelE', uvr=X('equipA')); q.decal('emblem', .7, .7, 1.4, 2.25, .052)
    for n in range(3): q.tube([(-1.1+.12*n, .85, .15), (-1.1+.12*n, .1, .2), (-1.1+.2*n, .05, 1.4)], .028, [RUB, '#a8571f', RUB][n], pat=.5)

def greenhouse(sc):
    e, i = K(sc, 'ext_gh'), K(sc, 'int_gh'); x0, x1, Rg = 6.4, 18.4, 2.8; n = 8; bay = (x1-x0)/n; yc = FL
    def memb(rofs, sign):
        nx, na = n*8, 36; X_ = np.linspace(x0, x1, nx+1); A = np.linspace(-90, 90, na+1); P = []; UVs = []
        for x in X_:
            t = ((x-x0) % bay)/bay; bulge = .07*math.sin(math.pi*t)**.8 if 0 < t < 1 else 0
            for a in A: r = Rg+rofs+bulge*(math.cos(math.radians(a))**.3 if abs(a) < 90 else 0); P.append((x, yc+r*math.cos(math.radians(a)), r*math.sin(math.radians(a)))); UVs.append((x-x0, math.radians(a)*Rg))
        P = np.array(P).reshape(nx+1, na+1, 3); du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1); N = unit(np.cross(dv, du)); N *= np.sign((N*(P-np.array([0, yc, 0]))).sum(-1)).mean() * sign; F = []
        for a in range(nx):
            for b in range(na): o = a*(na+1)+b; F += [(o, o+1, o+na+2), (o, o+na+2, o+na+1)]
        return Part(P.reshape(-1, 3), N.reshape(-1, 3), F, None, np.array(UVs))
    e.put(memb(.0, 1), '#d9d4c6', mat='membrane', chart=False); i.put(memb(-.012, -1), '#d9d4c6', mat='membraneI', chart=False)
    arch = lambda x, r, m=28: [(x, yc+r*math.cos(t), r*math.sin(t)) for t in np.radians(np.linspace(-92, 92, m))]
    for k in range(n+1):
        x = x0+k*bay; i.put(tube(arch(x, Rg-.06), .034, 8), ALU, metal=.8, rough=.35); e.put(tube(arch(x, Rg+.02), .03, 8), '#a39f94', metal=.4, rough=.5)
        for s in (-1, 1): e.box(.22, .16, .3, x, yc-.06, s*(Rg+.02), col=GRAPH, b=.02); i.box(.16, .12, .14, x, yc+.05, s*(Rg-.12), col=GRAPH, b=.015)
    for t in (-55, -25, 25, 55): r = Rg-.07; i.tube([(x0, yc+r*math.cos(math.radians(t)), r*math.sin(math.radians(t))), (x1, yc+r*math.cos(math.radians(t)), r*math.sin(math.radians(t)))], .016, ALU, metal=.8, rough=.35)
    # tie-down straps outside and foundation plinth
    for k in range(n): x = x0+(k+.5)*bay; e.put(tube([(x, yc+(Rg+.085)*math.cos(t), (Rg+.085)*math.sin(t)) for t in np.radians(np.linspace(-90, 90, 24))], .5, section=(np.array([[-.022, .006], [.022, .006]]), np.array([[0, 1.], [0, 1.]]))), '#8a8272', rough=.95, pat=.5)
    for s in (-1, 1):
        for k in range(6): e.put(plate(rrect(1.97, .66, .02, 0, .33), .05, .01, uvrect=X('skirt')).x(T(x0+1+k*2, 0, s*(Rg+.02)), R('y', 0 if s > 0 else 180)), '#a49c8d', mat='panelE', chart=False)
        e.box(12.1, .10, .2, (x0+x1)/2, FL-.0, s*(Rg-.02), col=GRAPH, b=.02)
        i.box(12, .18, .12, (x0+x1)/2, FL+.09, s*(Rg-.07), col='#8f918f', b=.02, metal=.3)
    # end walls
    half = lambda r, m=24: np.vstack([[(-r, 0), (r, 0)], np.c_[r*np.cos(np.radians(np.linspace(0, 180, m+1)))[1:-1], r*np.sin(np.radians(np.linspace(0, 180, m+1)))[1:-1]]])
    dhole = rrect(1.94, 2.28, .32, 0, 1.14, 6); port = circle2(.42, 28, 0, 1.62)
    i.put(plate(half(Rg-.02), .04, .01, [dhole], .5).x(T(x0+.02, FL, 0), R('y', 90)), '#d3d0c7', mat='solidL', rough=.6); i.put(ring(rrect(1.90, 2.26, .30, 0, 1.13, 6), [(.15, .0), (.15, .08), (.13, .10), (.02, .10), (0, .08), (0, -.1)]).x(T(x0, FL, 0), R('y', 90)), TEAL, rough=.45)
    e.put(plate(half(Rg+.05), .05, .01, [rrect(2.1, 2.44, .3, 0, 1.2)], .5).x(T(x0, FL, 0), R('y', -90)), '#c9c1b2', rough=.6)
    i.put(plate(half(Rg-.02), .04, .01, [port], .5).x(T(x1-.02, FL, 0), R('y', -90)), '#d3d0c7', mat='solidL', rough=.6); e.put(plate(half(Rg+.05), .05, .01, [port], .5).x(T(x1, FL, 0), R('y', 90)), '#cdc5b6', rough=.6)
    for kk, m in ((i, T(x1-.06, FL, 0) @ R('y', -90)), (e, T(x1+.05, FL, 0) @ R('y', 90))):
        q = kk.at(m); q.put(ring(port, [(.07, -.01), (.07, .03), (.055, .045), (.01, .045), (0, .03), (0, -.06)]), '#8d8f8f', metal=.5, rough=.4)
        for t in np.linspace(0, TAU, 12, endpoint=False): q.at(T(.465*math.cos(t), 1.62+.465*math.sin(t), .04), R('x', 90)).put(bolt(.012, .008), ALU, metal=.9)
    e.put(plate(circle2(.42, 28, 0, 1.62), 0, 0, sides=False).x(T(x1+.03, FL, 0), R('y', 90)), '#9fb0ae', mat='glass', rough=.06, chart=False)
    q = e.at(T(x1+.05, FL, 0), R('y', 90)); q.decal('gh', .6, .286, -1.5, 1.0, .006); q.decal('streakA', 1.2, 1.3, .9, .8, .005); q.decal('n03', .4, .4, 1.4, 1.1, .006); q.box(.5, .5, .2, 1.45, .35, .1, col='#c9c1b2', b=.02); q.box(3.2, .66, .1, 0, -.35, -.02, col=GRAPH, b=.02); q.box(5.6, .66, .06, 0, -.35, -.05, col='#7c776c', b=.02)
    e.at(T(x0-.0, FL, 0), R('y', -90)).box(5.6, .66, .06, 0, -.35, 0, col='#7c776c', b=.02)
    # floor
    for k in range(8):
        for s in (-1, 0, 1): i.put(plate(rrect(1.49, 1.94 if s == 0 else 1.78, .01), .02, .004, uvrect=I('grate' if s == 0 else 'floor')).x(T(x0+.75+k*1.5, FL-.02, s*1.87), R('x', -90)), '#8f908c' if s == 0 else '#7f807c', mat='panelI')
    i.box(12, .03, 5.6, (x0+x1)/2, FL-.06, 0, col='#0e0f10')
    # air sock along the ridge
    p = [(x, yc+2.36+.02*math.sin(x*3), 0) for x in np.arange(x0+.1, x1-.1, .25)]; i.put(tube(p, .16, 14), '#cfcabd', mat='fabric', rough=.9, chart=False)
    for x in np.arange(x0+.75, x1, 1.5): i.put(lathe([(.168, -.02), (.176, -.012), (.176, .012), (.168, .02)], 16).x(T(x, yc+2.36, 0), R('z', 90)), TEAL); i.cable((x, yc+2.52, 0), (x, yc+2.74, 0), 0, .004)
    # breach_1: a torn seam in the membrane. x, angle deg, half length along x, half width along the arc
    bx, a, rx, ra = 13.35, -50, .30, .075; sc.meta['tear'] = [bx, math.radians(a), rx, ra/Rg]
    def bm(x, y, d): an = math.radians(a)+np.asarray(y)/Rg; rr = Rg+.075+d; return np.c_[bx+x, yc+rr*np.cos(an), rr*np.sin(an)]
    sc.pivot['breach_1_patched'] = (0, 0, 0); q = K(sc, 'breach_1_patched'); sw, sh = .96, .46
    for off, sg in ((0, 1), (-.115, -1)):
        f = (lambda x, y, d: bm(x, y, d)) if sg > 0 else (lambda x, y, d: bm(x, y, off-d))
        q.put(plate(rrect(sw, sh, .06), .008, .003, (), .12, f, sides=False), '#0f6a70', mat='fabricE', rough=.9, chart=False)
        for t in ((0, sh/2, sw+.1, .07), (0, -sh/2, sw+.1, .07), (sw/2, 0, .07, sh+.1), (-sw/2, 0, .07, sh+.1)): q.put(plate(rrect(t[2], t[3], .01, t[0], t[1]), .011, .002, (), .12, f, sides=False), '#cfcdc2', rough=.45, pat=.5)
    sc.pivot['breach_1_open'] = (0, 0, 0); q = K(sc, 'breach_1_open'); rng = np.random.default_rng(41)
    for f in range(14):   # fluttering torn edge
        t0 = TAU*f/14; ex, ey = rx*math.cos(t0), ra*1.25*math.sin(t0); wd = rng.uniform(.07, .13); ln = rng.uniform(.03, .09); pts = []; s_ = np.sign(math.sin(t0) or 1)
        for u in range(4):
            for v in range(3): pts.append((ex+(v/2-.5)*wd*(1-.25*u/3), ey+s_*(.01-ln*u/3*.5), .004+ln*(u/3)**1.4*(1.1+.5*(f % 3))))
        pts = np.array(pts); P = bm(pts[:, 0], pts[:, 1], pts[:, 2]); F = [t for u in range(3) for v in range(2) for o in [u*3+v] for t in ((o, o+1, o+4), (o, o+4, o+3))]; N = np.tile(unit(bm(0, 0, 1)-bm(0, 0, 0)), (len(P), 1)); q.put(Part(P, N, F), '#d6cfbf', mat='fabricE', rough=.9, chart=False)
    m = bm(np.array([0.]), np.array([0.]), np.array([-.15]))[0]; sc.anchors['anchor_breach_1'] = dict(p=[float(v) for v in m], yaw=0.)

def wallbreach(sc, n, m_in, m_out):
    """meteoroid hole through a rigid wall: petals inside, scorch, patch plate. frames face the viewer on each side"""
    rng = np.random.default_rng(60+n); g = f'breach_{n}_open'; sc.pivot[g] = (0, 0, 0); q = K(sc, g).at(m_in)
    q.decal('scorchB', .52, .52, 0, 0, .003, col='#d8c8b8'); q.put(plate(circle2(.036, 14)*rng.uniform(.8, 1.2, (14, 1)), .0045, 0, sides=False), '#020202', rough=1., chart=False)
    for k in range(9):
        t = TAU*k/9+rng.uniform(-.15, .15); l = rng.uniform(.03, .06); w = .017; tip = .036+l*.45; P = [(.036*math.cos(t-w*15), .036*math.sin(t-w*15), .004), (.036*math.cos(t+w*15), .036*math.sin(t+w*15), .004), (tip*math.cos(t), tip*math.sin(t), .008+l*.75)]
        P = np.array(P+P[::-1]); nn = np.cross(P[1]-P[0], P[2]-P[0]); q.put(Part(P, np.vstack([np.tile(nn, (3, 1)), np.tile(-nn, (3, 1))]), [(0, 1, 2), (3, 4, 5)]), '#8d8f90', metal=.8, rough=.4, chart=False)
    g = f'breach_{n}_patched'; sc.pivot[g] = (0, 0, 0); q = K(sc, g).at(m_in); q.put(plate(rrect(.26, .26, .03), .008, .003).x(R('z', 7)), '#0f6a70', rough=.55, chart=False)
    for a in range(4): q.at(R('z', 7+90*a)).put(plate(rrect(.33, .055, .004, 0, .125), .010, .002), '#cfcdc2', rough=.45, pat=.5, chart=False)
    o = K(sc, 'ext_main').at(m_out); o.decal('scorchA', .8, .8, 0, 0, .004); o.decal('punct', .15, .15, 0, 0, .007); o.decal('streakB', .5, .8, .02, -.42, .005)
    p = m_in @ np.array([0, 0, .05, 1]); f = m_in[:3, 2]; sc.anchors[f'anchor_breach_{n}'] = dict(p=[float(v) for v in p[:3]], yaw=float(math.atan2(f[0], f[2])))
