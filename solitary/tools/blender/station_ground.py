"""Ground contact, shock damage and cheap stand-ins for Cairn Station: dust drifts, impact craters, torn skin, shards,
shadow hull, low-detail bags and panels, window cards. y is height above local ground."""
from station_ext import *

def _noise(rng, n=6):
    f = rng.uniform(.5, 5.5, n); p = rng.uniform(0, TAU, n); a = 1/np.sqrt(f); a /= a.sum()
    return lambda t: (a*np.sin(np.asarray(t)[..., None]*f+p)).sum(-1)
def sheet(H, X, Z, A):
    """grid mesh from height, x, z and edge-fade arrays (n rows along, m across)"""
    n, m = H.shape; P = np.c_[X.ravel(), H.ravel(), Z.ravel()]; i = np.arange(n*m).reshape(n, m); a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel(); F = np.vstack([np.c_[a, b, c], np.c_[a, c, d]])
    fn = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]]); s = np.where(fn[:, 1:2] < 0, -1, 1); fn = fn*s; F = np.where(s > 0, F, F[:, [0, 2, 1]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], fn)
    return Part(P, unit(N+[0, 1e-9, 0]), F, A.ravel(), np.c_[P[:, 0], P[:, 2]])

def drifts(sc):
    sc.pivot['drifts'] = (0, 0, 0); k = K(sc, 'drifts'); rng = np.random.default_rng(77); COL = '#a0714e'
    def drift(path, h, w, m=8, back=.10):
        """path: points along the wall foot, reach is to the left of travel"""
        p = smooth_path([(x, 0, z) for x, z in path], .42); n = len(p); d = np.gradient(p, axis=0); o = unit(np.c_[d[:, 2], np.zeros(n), -d[:, 0]]); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; L = t[-1]
        a, b = _noise(rng), _noise(rng); ends = np.clip(np.minimum(t, L-t)/min(1.1, L*.35), 0, 1); ends = ends*ends*(3-2*ends); hh = h*np.clip(.62+.9*a(t*1.3), .12, 1.6)*ends; ww = w*np.clip(.72+.8*b(t*.9), .3, 1.5)*(.35+.65*ends)
        u = np.linspace(0, 1, m)[None]; q = -back+u*(ww[:, None]+back); rip = a(t[:, None]*2.2+u*3); H = hh[:, None]*np.exp(-3.4*u**1.25)*(1-u**4)+.018*(1-u)-.03*u**3+.012*rip*(1-u)
        k.put(sheet(H, p[:, 0:1]+o[:, 0:1]*q, p[:, 2:3]+o[:, 2:3]*q, (1-u**2.2)*np.clip(ends[:, None]*2.2, 0, 1)), COL, mat='drift', rough=.98, chart=False)
    def out(path, h, w, c, **kw): # orient so that the drift reaches away from point c
        (x0, z0), (x1, z1) = path[0], path[1]; dx, dz = x1-x0, z1-z0; ox, oz = dz, -dx; mx, mz = (x0+x1)/2-c[0], (z0+z1)/2-c[1]; drift(path if ox*mx+oz*mz > 0 else path[::-1], h, w, **kw)
    arc = lambda r, a0, a1: [(r*math.sin(math.radians(a)), r*math.cos(math.radians(a))) for a in np.linspace(a0, a1, 12)]
    for a0, a1, h, w in ((108, 178, .22, 1.0), (182, 252, .42, 1.7), (288, 336, .46, 1.8), (24, 72, .20, 1.0)): out(arc(6.02, a0, a1), h, w, (0, 0))
    W, G_ = (-9, 0), (12.4, 0)
    out([(-12.30, 2.5), (-12.34, 0), (-12.30, -2.5)], .62, 2.3, W); out([(-12.3, 3.30), (-9, 3.32), (-6.6, 3.32)], .26, 1.1, W); out([(-12.3, -3.30), (-9, -3.31), (-6.6, -3.32)], .34, 1.3, W)
    out([(6.7, 3.55), (12, 3.56), (18.6, 3.55)], .22, .95, G_); out([(6.7, -3.55), (12, -3.56), (18.6, -3.55)], .30, 1.25, G_); out([(18.62, 2.8), (18.66, 0), (18.62, -2.8)], .34, 2.6, G_)
    for s in (-1, 1): out([(s*1.08, 7.9), (s*1.09, 9.0), (s*1.10, 10.2)], .20, .75, (0, 9))
    for x, z, hx, hz, yaw, h, w in ((-3.6, 9.0, .55, .36, 12, .16, .5), (-4.7, 9.6, .4, .3, -22, .14, .45), (4.9, 8.4, .6, .4, -8, .15, .5), (21.4, 21.6, .5, .35, 30, .15, .5), (-13.4, -10.2, .35, .25, 50, .13, .4), (-9.07, 4.5, 1.3, .42, 8, .18, .6), (3.2, -7.6, 1.5, .38, 0, .2, .7), (3.35, 11.6, .5, .46, 0, .12, .5)):
        c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); pts = [(x+hx*math.cos(t)*1.12*c+hz*math.sin(t)*1.12*s, z-hx*math.cos(t)*1.12*s+hz*math.sin(t)*1.12*c) for t in np.linspace(0, TAU, 14)]; out(pts, h, w, (x, z), m=6)

CRATERS = ((7.2, 6.6, .55), (-6.4, 7.6, .85), (-9.6, 7.4, .32), (2.0, 13.8, .38), (6.4, 13.0, .95), (-2.6, 16.0, .50), (-16.0, 2.6, 1.15), (-14.6, -5.2, .42), (10.8, -6.2, .8), (15.5, 5.6, .45), (20.6, -3.4, .7), (-2.4, -8.0, .6), (6.8, -9.2, .36), (-6.6, -10.4, .95), (22.0, 6.4, 1.0), (12.0, 7.6, .28), (-20.4, 8.6, 1.4), (-10.4, 16.8, 1.2), (12.4, 17.4, .7), (-1.0, -14.4, .8))
def craters(sc):
    """fresh pits from the swarm: raised rim, dark floor. edge attribute: .5 = clear ground, up = ejecta, down = shaded floor"""
    k = K(sc, 'drifts'); rng = np.random.default_rng(5)
    for x, z, r in CRATERS:
        n, m = 23, 9; a = np.linspace(0, TAU, n)[:, None]; u = np.linspace(.02, 1, m)[None]; wob = 1+.10*np.sin(a*3+x)+.06*np.sin(a*7+z); ray = .75+.5*(np.sin(a*5+round(x*3))*.5+np.sin(a*9+round(z*5))*.5)**2
        q = u*3.0; R_ = r*q*wob; H = r*(np.where(q < 1, -.02+.20*q**3, .18*np.exp(-2.6*(q-1))*(1-u**6))+.012*np.sin(a*11+q*9)); H = np.maximum(H, .012*(1-u)-.02*u**4); A = np.where(q < 1, -(1-q**3), (1-u**1.6)*ray)
        k.put(sheet(H, x+R_*np.sin(a), z+R_*np.cos(a), np.clip(A*.5+.5, 0, 1)), '#8d6143', mat='crater', rough=.98, chart=False)

def damage(sc):
    """torn, petalled skin where fragments went in; shards and foil on the ground"""
    e = K(sc, 'ext_main'); rng = np.random.default_rng(19); Ro = 5.0
    def gash(M, r, n=9, seed=0):
        g = np.random.default_rng(seed); q = e.at(M); an = np.linspace(0, TAU, n, endpoint=False)+g.uniform(-.2, .2, n); rad = r*g.uniform(.62, 1.15, n); lo = np.c_[rad*np.cos(an), rad*np.sin(an)]
        q.put(plate(lo*1.02, .004, 0, sides=False).x(T(0, 0, .010)), '#0b0a0a', rough=1., chart=False, dust=.15)
        for i in range(n): # petals curl outward from every edge
            a, b = lo[i], lo[(i+1) % n]; mid = (a+b)/2; c = mid*g.uniform(.18, .55); lift = g.uniform(.12, .42)*r; o = mid/np.linalg.norm(mid)*r*g.uniform(.05, .3)
            P_ = np.array([np.r_[a, .012], np.r_[b, .012], np.r_[(b+c)/2+o*.4, lift*.75], np.r_[(a+c)/2+o*.4, lift*.7], np.r_[c*.8+o*1.6, lift]]); F_ = np.array([[0, 1, 2], [0, 2, 3], [3, 2, 4]]); nn = unit(np.cross(P_[1]-P_[0], P_[2]-P_[0])[None])[0]
            for sg, col in ((1, '#cfc8ba'), (-1, '#8f8d88')): q.put(Part(P_+nn*sg*.002, np.tile(nn*sg, (5, 1)), F_, np.array([.2, .2, 1, 1, 1.]), None), col, metal=.15 if sg > 0 else .7, rough=.5, chart=False, dust=.5)
        for _ in range(5): a = g.uniform(0, TAU); w = g.uniform(.05, .13)*r*3; p0 = np.array([math.cos(a), math.sin(a), 0])*r*.5; q.tube([p0+[0, 0, .01], p0*1.1+[0, -.04, .05+w*.3], p0*1.2+[g.uniform(-.04, .04), -.10-w, .04]], .006, str(g.choice(['#c9a25a', '#23262a', '#a8571f'])), pat=.5, seg=5, rough=.5)
        if r > .19: [q.tube([(-r*1.05, s*r, .008), (r*1.05, s*r*1.2, .008)], .012, '#8f918f', metal=.6, seg=6) for s in (-.35, .35)]
    for a, y, r, s in ((38, 1.62, .30, 1), (52, 2.72, .20, 2), (318, 2.62, .24, 3), (205, 1.9, .34, 4), (226, 2.7, .16, 5), (160, 2.75, .20, 6), (112, 2.9, .15, 7), (303, 1.15, .17, 8)): gash(azi(a, Ro+.008, y), r, 9 if r > .2 else 7, s)
    gash(T(-10.6, 2.45, 2.52), .26, 9, 11); gash(T(-7.4, 1.9, -2.52) @ R('y', 180), .22, 8, 12); gash(T(-9.4, 3.44, .6) @ R('x', -90), .34, 10, 13); gash(T(-12.32, 2.3, 1.4) @ R('y', -90), .2, 8, 14)
    k = K(sc, 'ext_kit')
    for i in range(46): # shards and bent sheets thrown clear
        a = rng.uniform(0, TAU); r = 6.6+abs(rng.normal(0, 4.5)); x, z = r*math.sin(a)*1.25, r*math.cos(a)
        if abs(x) < 1.6 and z > 0 or math.hypot(x-24, z-22) < 13 or (abs(z) < 3.6 and (x > 5 or x < -5)): continue
        w, h = rng.uniform(.06, .30), rng.uniform(.05, .20); an = np.sort(rng.uniform(0, 1, 6)*.12+np.linspace(0, 1, 6, endpoint=False))*TAU; lo = np.c_[w*np.cos(an), h*np.sin(an)]
        k.at(T(x, .015+h*.10, z) @ R('y', rng.uniform(0, 360)) @ R('x', -90+rng.normal(0, 14))).put(plate(lo, .008, 0, back=True), str(rng.choice(['#cfc8ba', '#d6d1c5', '#8f918f', '#2f6a6d', '#33373a'])), rough=.55, metal=.1, chart=False)

EAVES = [(azi(a, 5.16, 3.10), 1) for a in (36, 144, 216, 324)]+[(T(x, 3.16, 2.62), 1) for x in (-7.3, -10.7)]+[(T(x, 3.16, -2.62) @ R('y', 180), 1) for x in (-7.3, -10.7)]+[(T(-12.42, 3.16, 0) @ R('y', -90), 1), (T(18.72, 3.35, 0) @ R('y', 90), 1)]
def eaves(sc):
    """small downlights under the eaves"""
    e = K(sc, 'ext_main'); sc.meta['eaves'] = []
    for M, _ in EAVES:
        q = e.at(M); q.box(.34, .07, .16, 0, .03, -.02, col=GRAPH, b=.012); q.box(.05, .10, .14, 0, .06, -.12, col=GRAPH, b=.008); q.glow(box(.28, .010, .10, .003).x(T(0, -.012, -.01)), '#ffe2b4', CH['flood'], .8); p = M @ np.array([0, 0, .12, 1]); f = M[:3, 2]; sc.meta['eaves'].append([round(float(v), 3) for v in (p[0], p[2], f[0], f[2])])
def wash(P, N):
    """night light of the eave lamps, porch and windows on the outside skin, linear rgb per vertex"""
    L = np.zeros((len(P), 3)); W = np.array([1, .78, .50])
    def lamp(p, col, k, down=1.4, n=None):
        d = np.asarray(p, float)-P; r2 = (d*d).sum(1); u = d/np.sqrt(r2)[:, None]; c = np.clip((u*N).sum(1)*.85+.15, 0, 1)*np.clip(u[:, 1] if n is None else -(u @ np.asarray(n)), 0, 1)**down; L[:] += (k*c/(r2+.10))[:, None]*col
    for M, _ in EAVES: lamp((M @ np.array([0, -.02, .02, 1]))[:3], W, .55)
    lamp((0, 2.95, 8.15), np.array([1, .86, .66]), .9); [lamp((s*.93, 1.8, 7.95), np.array([.35, 1, .88]), .10, 0) for s in (-1, 1)]
    for a in WIN: lamp(azi(a, 5.02, WY)[:3, 3], W, .10, .5, azi(a, 1, 0)[:3, 3])
    for x in np.arange(7.5, 18.4, 1.8): [lamp((x, 1.7, s*3.0), np.array([1, .50, .80]), .22, 0) for s in (-1, 1)] # greenhouse spill
    return L

def standins(sc):
    """what the shadow pass and the distance see instead of the real thing"""
    sc.pivot['proxy'] = (0, 0, 0); k = K(sc, 'proxy'); put = lambda p: k.put(p, '#808080', mat='proxy', chart=False); door = rrect(1.86, 2.2, .3, 0, FL+1.12, 4)
    for c in range(12):
        a = c*30; ho = [rrect(1.9, 2.3, .1, 0, FL+1.13, 2)] if a in (0, 90, 270) else [rrect(*win_size(a)[:3], 0, WY, 3)] if a in WIN else ()
        put(plate(rrect(4.88*math.radians(30)+.02, 3.44, 0, 0, 1.70), 0, 0, ho, .9, cylmap(4.88, a, 0), sides=False))
    put(lathe([(4.88, 3.40), (3.0, 3.86), (1.25, 4.34), (0, 4.42)], 24))
    fl = lambda M, w, h, ho=(): put(plate(rrect(w, h, 0), 0, 0, ho, None, sides=False).x(M))
    fl(T(-9.1, 1.7, 2.42), 6.2, 3.3, [rrect(1.0, .6, .16, .55, .55, 3)]); fl(T(-9.1, 1.7, -2.42) @ R('y', 180), 6.2, 3.3); fl(T(-12.2, 1.7, 0) @ R('y', -90), 4.84, 3.3, [rrect(1.3, .6, .16, 0, .55, 3)]); fl(T(-9.1, 3.35, 0) @ R('x', -90), 6.2, 4.84)
    fl(T(-6.0, 1.7, 0) @ R('y', 90), 4.84, 3.3, [door-np.array([0, 1.7])])
    for x0, x1 in ((4.8, 6.45), (-6.05, -4.8)):
        w, xm = x1-x0, (x0+x1)/2; fl(T(xm, 3.10, 0) @ R('x', -90), w, 2.2); [fl(T(xm, 1.8, s*1.12) @ R('y', 0 if s > 0 else 180), w, 2.6) for s in (-1, 1)]
    for s in (-1, 1): fl(T(s*1.46, 1.7, 6.15) @ R('y', 90*s), 2.9, 3.0)
    fl(T(0, 3.16, 6.15) @ R('x', -90), 2.9, 2.9)
    A = np.radians(np.linspace(-92, 92, 19)); X = np.array([6.45, 18.4])[:, None]; r = 2.74; Y, Z = FL+r*np.cos(A)[None]+0*X, r*np.sin(A)[None]+0*X; put(sheet(Y, X+0*Y, Z, 0*Y))
    fan = np.c_[r*np.sin(A), r*np.cos(A)]; [fl_ for fl_ in [put(plate(fan[::-1], 0, 0, sides=False).x(T(18.38, FL, 0) @ R('y', 90)))]]
    # low bags and panel
    for n, a in (('bag_lo', (.60, .22, .40)), ('panel_lo', None)):
        sc.pivot[n] = (0, 0, 0); q = K(sc, n)
        if a: q.put(blob(*a, .5, 6, 3, None, 0, .18), '#8c6849', mat='bagfab', rough=.95, chart=False); continue
        f = q.at(T(0, .95, 0) @ R('x', -62)); f.box(3.62, 2.2, .05, 0, 0, -.022, col='#b9bbbd', b=0, metal=.5)
        for sx in (-1.25, 1.25): [q.tube([(sx, .05, s*.75), (sx, .9, 0)], .03, ALU, metal=.7, seg=4) for s in (-1, 1)]
    # what a distant window shows when the room behind it is switched off
    sc.pivot['cards'] = (0, 0, 0); q = K(sc, 'cards'); card = lambda M, w, h: q.put(plate(rrect(w, h, .1, n=2), 0, 0, sides=False).x(M), '#ffffff', mat='card', chart=False)
    for a in WIN: w, h, _ = win_size(a); card(azi(a, 4.62, WY), w+.1, h+.1)
    card(T(-8.55, 2.25, 2.14), 1.1, .7); card(T(-12.0, 2.25, 0) @ R('y', -90), 1.4, .7); [card(T(s*.33, 2.2, 7.30), .24, .9) for s in (-1, 1)]
