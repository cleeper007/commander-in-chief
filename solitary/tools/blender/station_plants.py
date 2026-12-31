"""Greenhouse crops: bush/pole beans on a trellis, lettuce, amaranth. Leaf atlas cells (u): 0 lettuce, 1 bean, 2 amaranth, 3 seedling."""
from station_struct import *
def leaf(L, W, cell, curl=.5, fold=.3, nx=4, ny=2, wav=0., rng=None):
    """blade along +Z from origin, drooping by curl"""
    u, v = np.meshgrid(np.linspace(0, 1, nx+1), np.linspace(-1, 1, ny+1)); ph = rng.uniform(0, 7) if rng is not None else 0
    a = curl*u; z = L*np.where(np.abs(curl) < 1e-3, u, np.sin(a)/max(abs(curl), 1e-3)*np.sign(curl) if curl else u); y = -L*(1-np.cos(a))/(curl if abs(curl) > 1e-3 else 1)
    x = v*W/2; y = y+np.abs(v)*W*fold*.5+wav*W*np.sin(u*11+ph)*np.abs(v)*.3
    P = np.stack([x, y, z], -1); n = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))); n = np.where(n[..., 1:2] < 0, -n, n); F = []
    for j in range(ny):
        for i in range(nx): q = j*(nx+1)+i; F += [(q, q+1, q+nx+2), (q, q+nx+2, q+nx+1)]
    cx, cy = (cell % 2)*.5, .5-(cell//2)*.5; return Part(P.reshape(-1, 3), n.reshape(-1, 3), F, None, np.c_[(cx+.01+u*.48).ravel(), (cy+.25+v*.24).ravel()])
def plants(sc):
    rng = np.random.default_rng(4)
    def G_(name): sc.pivot[name] = (0, 0, 0); return K(sc, name)
    lf = lambda k, m, L, W, c, col, **q: k.put(leaf(L, W, c, rng=rng, **q).x(m), col, mat='leaf', rough=.6, chart=False)
    k = G_('plant_lettuce')
    for ringn, (n, el, L, W) in enumerate(((4, 74, .10, .08), (6, 52, .15, .125), (7, 26, .18, .15))):
        for i in range(n): lf(k, R('y', i*360/n+ringn*31+rng.uniform(-9, 9)) @ T(0, .012, .008) @ R('x', -el+rng.uniform(-6, 6)), L*rng.uniform(.9, 1.1), W, 0, ['#d3e39a', '#bcd879', '#a3c763'][ringn], curl=.9, fold=.35, wav=.9, nx=4, ny=4)
    k = G_('plant_bean'); H = 1.08
    for s in range(2):
        a0 = s*2.6; st = [(.035*math.cos(y*9+a0)*min(1, y*4), y, .035*math.sin(y*9+a0)*min(1, y*4)) for y in np.linspace(0, H, 15)]; k.put(tube(np.array(st), .0035, 4, caps=False), '#7e9c4a', mat='leaf', rough=.7, chart=False)
        for y in np.linspace(.10, H-.02, 11):
            a = rng.uniform(0, 360); b_ = (.035*math.cos(y*9+a0), y, .035*math.sin(y*9+a0)); sz = 1.15-.55*y/H
            for d in (-52, 0, 52): lf(k, T(*b_) @ R('y', a) @ R('x', -14) @ T(0, 0, .055) @ R('y', d) @ T(0, 0, .010) @ R('x', rng.uniform(4, 26)), .105*sz, .080*sz, 1, ['#8fb456', '#7fa648', '#9cc067'][rng.integers(3)], curl=.7, fold=.2, nx=3)
        for y in np.linspace(.35, H-.25, 4): a = rng.uniform(0, 360); k.put(tube(smooth_path([(0, 0, 0), (0, -.02, .03), (0, -.075, .035), (0, -.13, .025)], .03), .005, 4, caps=False).x(T(.03*math.cos(y*9+a0), y, .03*math.sin(y*9+a0)), R('y', a)), '#a7c46a', mat='leaf', rough=.55, chart=False)
    for p in sc.b[('plant_bean', 'leaf')]:
        if p['UV'].max() > 1.01 or np.ptp(p['UV'][:, 1]) < .02 or len(p['P']) in (75, 65, 60, 80): p['UV'] = p['UV']*0+np.array([.75, .75])
    k = G_('plant_amaranth'); H = .52
    k.put(tube(np.array([(0, 0, 0), (.01, H*.5, 0), (.0, H, .01)]), .006, 5, caps=False), '#9c2f4a', mat='leaf', rough=.6, chart=False); sc.b[('plant_amaranth', 'leaf')][-1]['UV'][:] = (.25, .25)
    for i in range(20): y = .06+H*.88*(i/20); s_ = 1.1-.45*i/20; lf(k, T(0, y, 0) @ R('y', i*137.5) @ T(0, 0, .02) @ R('x', -28+rng.uniform(-10, 10)), .17*s_, .085*s_, 2, ['#c65a78', '#a8c05a', '#b5485f'][i % 3], curl=.95, fold=.25, nx=4)
    for i in range(5): a = i*72; k.put(blob(.035, .15-.02*i*.5, .035, .9, 7, 6, rng, .15).x(T(.022*math.cos(a)*(i > 0), H+.05-.03*(i > 0), .022*math.sin(a)*(i > 0))), '#a8203f', mat='leaf', rough=.9, chart=False); sc.b[('plant_amaranth', 'leaf')][-1]['UV'][:] = (.25, .25)
    k = G_('plant_seedling')
    for a in (0, 180): lf(k, T(0, .03, 0) @ R('y', a) @ R('x', -25), .035, .026, 3, '#a9d46a', curl=.6, nx=3)
    for a in (90, 270): lf(k, T(0, .045, 0) @ R('y', a) @ R('x', -45), .028, .018, 3, '#bfe27e', curl=.6, nx=3)
    k.put(tube(np.array([(0, 0, 0), (0, .046, 0)]), .0022, 4, caps=False), '#a9c98a', mat='leaf', chart=False); sc.b[('plant_seedling', 'leaf')][-1]['UV'][:] = (.75, .25)
    k = G_('plant_dead')
    for i in range(6): lf(k, R('y', i*61) @ T(0, .01, .005) @ R('x', rng.uniform(-30, -5)), .13, .07, 2, ['#8a7350', '#6e5a3e'][i % 2], curl=1.4, fold=.8, wav=1., nx=4)
