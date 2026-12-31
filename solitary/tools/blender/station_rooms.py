"""Cairn Station interiors: everything Tess lives and works with."""
from station_struct import *
SCR = dict(power=(0, 0, 512, 320), comms=(512, 0, 512, 320), weather=(0, 320, 512, 320), map=(512, 320, 512, 320), o2=(0, 640, 256, 192), water=(256, 640, 256, 192), batt=(512, 640, 256, 192), clock=(768, 640, 256, 192), airlock=(0, 832, 256, 192), printer=(256, 832, 256, 192), gh=(512, 832, 256, 192), log=(768, 832, 256, 192))
def scr(n): return uv(SCR[n], 1024, 1024, 0)
RNG = np.random.default_rng(7)

def screen(k, name, w, h, x, y, z, tilt=0, yaw=0, bez=.018, arm=None, t=.03):
    q = k.at(T(x, y, z), R('y', yaw), R('x', -tilt)); q.box(w+2*bez, h+2*bez, t, 0, 0, -t/2, col='#1d1f21', b=.007, rough=.45, pat=.5); q.put(quadgrid(w, h, uvrect=scr(name)).x(T(0, 0, .0015)), '#ffffff', mat='screen', rough=.25, chart=False)
    q.box(w*.4, h*.45, .03, 0, 0, -t-.012, col='#1d1f21'); 
    q.glow(box(.008, .004, .003, .001).x(T(w/2-.02, -h/2-bez*.5, .001)), '#46e39a', CH['ok'], 1.)
def keyboard(k, x, y, z, yaw=0): q = k.at(T(x, y, z), R('y', yaw)); q.box(.42, .018, .15, 0, .009, 0, col='#26282a', b=.005, pat=.5); q.put(plate(rrect(.41, .14, .004), .006, .001, uvrect=I('keyb')).x(T(0, .018, 0), R('x', -90)), '#ffffff', mat='panelI', chart=False)
def mug(k, x, y, z, col=TEAL, yaw=0): 
    q = k.at(T(x, y, z), R('y', yaw)); q.put(lathe([(0, 0), (.033, 0), (.038, .006), (.040, .092), (.037, .095), (.034, .092), (.032, .02), (0, .016)], 20, edge={3, 4}), col, rough=.35); q.tube([(.038, .075, 0), (.066, .070, 0), (.066, .032, 0), (.037, .024, 0)], .0055, col, rad=.02, rough=.35); q.put(cyl(.033, .002, 16, 0).x(T(0, .07, 0)), '#2a1a10', rough=.15)
def book(k, w, h, t, x, y, z, col, rot=None, spine=True): 
    q = k.at(T(x, y, z), *( [R(*rot)] if rot else [])); q.box(t, h, w, 0, h/2, 0, col=col, b=.002, rough=.7, pat=.5); q.box(t*.78, h-.008, w-.006, 0, h/2, .005, col='#e4dcc8', b=.001, rough=.9)
def drawerbox(k, w, h, d, x, y, z, rows=2, cols=1, col='#d9d5cb', acc=GRAPH):
    """cabinet body with modelled drawer fronts, back against z"""
    k.box(w, h, d-.02, x, y+h/2, z+(d-.02)/2, col='#b9b6ad', b=.008)
    for r in range(rows):
        for c in range(cols):
            cw, ch = w/cols, h/rows; cx, cy = x-w/2+cw*(c+.5), y+ch*(r+.5); k.put(plate(rrect(cw-.012, ch-.012, .012), .02, .004, back=False).x(T(cx, cy, z+d-.02)), col, rough=.5)
            k.box(min(.16, cw*.5), .018, .018, cx, cy+ch*.28, z+d+.012, col=acc, b=.005, metal=.2)
            k.plate(.07, .028, cx, cy-ch*.2, z+d, .0015, .003, .0005, col='#f0ede2', rough=.7)
def crate(k, w, h, d, x, y, z, col='#c8c0ae', yaw=0, lid=GRAPH, label='label', g=None):
    q = k.at(T(x, y, z), R('y', yaw)); q.box(w, h*.8, d, 0, h*.4, 0, col=col, b=.018, rough=.6); q.box(w+.012, h*.2, d+.012, 0, h*.9, 0, col=lid, b=.014, rough=.55)
    for s in (-1, 1):
        for x_ in (-.32, .32): q.box(.05, h*.62, .012, x_*w, h*.38, s*d/2+.004, col=col, b=.004)
        q.box(.055, .07, .022, w*.22, h*.80, s*d/2+.012, col='#9a9c9a', metal=.7, b=.005); q.box(.055, .07, .022, -w*.22, h*.80, s*d/2+.012, col='#9a9c9a', metal=.7, b=.005)
        q.box(.014, .03, d*.4, s*(w/2+.012), h*.55, 0, col=GRAPH, b=.005)
    q.decal(label, min(w*.4, .22), min(w*.4, .22)*.37, 0, h*.42, d/2+.003)
def pouch(k, x, y, z, w=.13, h=.17, col='#c7c2b4', yaw=0, lean=0): k.at(T(x, y, z), R('y', yaw), R('x', lean)).put(blob(w, h, .035, .55, 10, 6).x(T(0, h/2, 0)), col, mat='solid', rough=.35, metal=.35, pat=.5)
def net(k, w, h, x, y, z, bulge=.10, nx=9, ny=6, col='#3b3a34'):
    f = lambda u, v: (x+u*w/2, y+v*h/2, z+bulge*(1-u*u)*(1-v*v*.6)); 
    for a in np.linspace(-1, 1, nx): k.put(tube([f(a, v) for v in np.linspace(-1, 1, 7)], .0035, 4, caps=False), col, rough=.9, pat=.5)
    for b in np.linspace(-1, 1, ny): k.put(tube([f(u, b) for u in np.linspace(-1, 1, 9)], .0035, 4, caps=False), col, rough=.9, pat=.5)
    for sx in (-1, 1): k.tube([(x+sx*w/2, y-h/2-.03, z), (x+sx*w/2, y+h/2+.03, z)], .008, ALU, metal=.8)
def soft(k, w, h, d, x, y, z, col, yaw=0, e=.45, noise=.04, seed=1, tilt=0, flat=0, seg=18, rings=10):
    k.at(T(x, y, z), R('y', yaw), R('x', tilt)).put(blob(w, h, d, e, seg, rings, np.random.default_rng(seed), noise, flat), col, mat='fabric', rough=.95, chart=False)
def cloth(k, w, d, nx, ny, f, col, **kw):
    """height-field cloth: f(u,v)->(x,y,z), u,v in 0..1"""
    u, v = np.meshgrid(np.linspace(0, 1, nx+1), np.linspace(0, 1, ny+1)); P = np.stack(f(u, v), -1); n = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))); n *= np.where((n[..., 1:2]).mean() < 0, -1, 1); F = []
    for j in range(ny):
        for i in range(nx): a = j*(nx+1)+i; F += [(a, a+1, a+nx+2), (a, a+nx+2, a+nx+1)]
    k.put(Part(P.reshape(-1, 3), n.reshape(-1, 3), F, None, np.c_[u.ravel()*w, v.ravel()*d]), col, mat='fabric', rough=.95, chart=False, **kw)
def stool(k, x, z, col=TEAL, yaw=0):
    q = k.at(T(x, 0, z), R('y', yaw)); q.put(lathe([(0, 0), (.21, 0), (.215, .012), (.20, .025), (.04, .045), (.03, .06)], 24, edge={1, 2}), GRAPH, rough=.5, metal=.3); q.cyl(.026, .38, 0, .05, 0, col=ALU, metal=.85, rough=.3); q.put(blob(.40, .09, .40, .75, 20, 8).x(T(0, .46, 0)), col, mat='fabric', rough=.95, chart=False); q.put(lathe([(.19, .43), (.2, .42), (.19, .41), (.0, .41)], 24), GRAPH)
def chair(k, x, z, yaw=0, col='#3f6163'):
    q = k.at(T(x, 0, z), R('y', yaw))
    for a in range(5): q.at(R('y', a*72)).tube([(0, .09, 0), (0, .075, .27)], .016, GRAPH, rough=.5); q.at(R('y', a*72)).put(cyl(.028, .03, 10, .004, center=True).x(T(0, .03, .27), R('z', 90)), RUB, pat=.5)
    q.cyl(.028, .32, 0, .09, 0, col=ALU, metal=.85, rough=.3); q.box(.30, .035, .30, 0, .425, 0, col=GRAPH, b=.01); soft(q, .52, .11, .50, 0, .48, 0, col, e=.35, noise=.01)
    q.tube([(0, .42, .2), (0, .45, .29), (0, .72, .31), (0, 1.0, .30)], .02, GRAPH, rad=.08); q.at(T(0, .86, .27), R('x', -84)).put(blob(.46, .09, .58, .4, 18, 8, np.random.default_rng(2), .01), col, mat='fabric', rough=.95, chart=False)
    for s in (-1, 1): q.tube([(s*.22, .43, .05), (s*.30, .45, .05), (s*.30, .66, .05)], .014, GRAPH, rad=.05); q.box(.07, .03, .28, s*.30, .675, 0, col=RUB, b=.012, pat=.5)

def hab(sc):
    i = K(sc, 'int_hab')
    # ---------------- console desk under the north window
    k = i.at(inw(180, 4.36)); 
    k.top(2.72, .78, 0, .76, .42, .045, .05, col='#cfcabd', rough=.45); k.box(2.70, .02, .02, 0, .735, .80, col=TEAL, b=.005)
    drawerbox(k, .5, .62, .6, -1.08, .06, .12, 3); drawerbox(k, .5, .62, .6, 1.08, .06, .12, 2)
    k.box(1.62, .5, .03, 0, .45, .16, col='#8d8f8c'); 
    # sloped centre console with buttons
    q = k.at(T(0, .76, .18), R('x', -62)); q.box(1.10, .30, .06, 0, .12, 0, col='#2f3235', b=.012); q.plate(.34, .26, -.36, .12, .03, .004, .01, col='#ffffff', mat='panelI', uvr=sub(I('ctrl'), 0, .5, 1, 1), chart=True)
    q.put(quadgrid(.30, .19, uvrect=scr('clock')).x(T(.0, .125, .032)), '#fff', mat='screen', rough=.2, chart=False); q.put(quadgrid(.30, .19, uvrect=scr('log')).x(T(.36, .125, .032)), '#fff', mat='screen', rough=.2, chart=False)
    screen(k, 'power', .56, .35, -1.05, 1.27, .26, 0, 24); screen(k, 'comms', .56, .35, 1.05, 1.27, .26, 0, -24); screen(k, 'weather', .44, .275, -.98, 1.68, .22, -8, 22); screen(k, 'map', .44, .275, .98, 1.68, .22, -8, -22)
    for s in (-1, 1): k.tube([(s*1.04, .76, .12), (s*1.04, 1.80, .12)], .02, GRAPH, metal=.4); k.box(.12, .02, .12, s*1.04, .77, .12, col=GRAPH)
    keyboard(k, .02, .762, .60, 2); k.box(.062, .03, .10, .34, .777, .60, col='#26282a', b=.013, pat=.5); mug(k, -.62, .762, .55, '#b4532a', 40)
    book(k, .15, .21, .012, .70, .775, .62, '#1f4a50', ('z', 90)); k.decal('notes', .13, .13, .92, .764, .58, ('x', -90)); k.tube([(.86, .768, .66), (.98, .768, .60)], .004, '#c23b22', seg=6); k.decal('label2', .09, .08, -.86, .764, .64, ('x', -90))
    # headset on a hook, gooseneck lamp
    k.put(tube(smooth_path([(-.09+.62, .80, .40), (-.075+.62, .92, .40), (.62, .965, .40), (.075+.62, .92, .40), (.09+.62, .80, .40)], .02), .007, 6), GRAPH); 
    for s in (-1, 1): k.put(cyl(.034, .03, 14, .008, center=True).x(T(.62+s*.088, .80, .40), R('z', 90)), RUB, pat=.5)
    k.put(tube(smooth_path([(-.62, .76, .16), (-.62, 1.0, .14), (-.56, 1.16, .24), (-.46, 1.14, .38)], .03), .009, 6), GRAPH); k.at(T(-.44, 1.12, .40), R('x', 30), R('z', 20)).put(lathe([(.055, -.05), (.05, -.02), (.02, .02), (0, .025)], 16, edge={0}), TEAL, rough=.4); k.glow(cyl(.042, .004, 14, 0).x(T(-.445, 1.075, .405), R('x', 20), R('z', 20)), '#ffd49a', CH['lamp'], 1.)
    chair(k, .06, 1.10, 14); k.anchor('anchor_console', 0, .9, .9)
    # photos and notes round the window
    for (nm, w, h, x, y, r) in (('photo1', .16, .12, -.50, 2.08, 3), ('photo2', .10, .133, -.32, 2.09, -4), ('photo3', .15, .1125, .42, 2.08, 2), ('notes', .10, .10, .60, 2.07, -6), ('tally', .19, .092, .17, 2.10, 1)): k.at(T(x, y, .032+(x*x)*.1), R('z', r)).decal(nm, w, h); k.at(T(x, y+h/2-.006, .034+x*x*.1), R('z', r+3)).plate(.05, .016, d=.001, r=.001, b=0, col='#d8d0a8')
    # ---------------- bunk, north-west
    k = i.at(inw(238, 4.02)); k.box(2.10, .40, .92, 0, .22, .42, col='#c9c5bb', b=.02); drawerbox(k, 2.06, .34, .1, 0, .05, .82, 1, 3)
    k.box(2.14, .05, .98, 0, .445, .42, col='#b08a5e', b=.012, rough=.55); soft(k, 2.04, .20, .88, 0, .53, .42, '#d8d2c4', e=.22, noise=.004)
    def duvet(u, v): 
        x = -.98+u*1.42; z = .02+v*.93; y = .645+.028*np.sin(u*9+v*4)*np.cos(v*7-u*3)+.02*np.sin(u*23+v*11)+.05*np.exp(-((u-.82)/.10)**2)*(1+.4*np.sin(v*13)); hang = np.clip((v-.90)/.10, 0, 1); return x+.03*np.sin(v*5), y-hang*.23, z+hang*.03
    cloth(k, 1.5, 1., 34, 22, duvet, '#2c6266'); cloth(k, .5, 1., 10, 22, lambda u, v: (.42+u*.20+.03*np.sin(v*5), .668+.03*np.sin(u*3)+.02*np.sin(u*2+v*12)-np.clip((v-.90)/.10, 0, 1)*.23, .02+v*.94+np.clip((v-.9)/.1, 0, 1)*.03), '#d9cfb8')
    soft(k, .46, .17, .66, .78, .70, .40, '#e4ddcd', e=.55, noise=.05, seed=5); 
    # plush: a small round-eared fox-ish creature, handmade
    q = k.at(T(.42, .72, .20), R('y', -30)); c = '#b5652f'; soft(q, .13, .15, .12, 0, .07, 0, c, e=.8, seed=8, noise=.02); soft(q, .13, .11, .11, 0, .185, .01, c, e=.85, seed=9, noise=.02); soft(q, .06, .045, .05, 0, .17, .06, '#eadfc8', e=.9, noise=0, seg=10, rings=6)
    for s in (-1, 1): soft(q, .045, .06, .025, s*.045, .245, 0, c, e=.8, noise=0, seg=10, rings=6); q.put(blob(.012, .012, .012, 1, 8, 6).x(T(s*.026, .195, .062)), '#0c0c0c', rough=.1); soft(q, .045, .045, .10, s*.045, .025, .07, c, e=.8, noise=0, seg=10, rings=6); soft(q, .035, .09, .035, s*.075, .09, .03, c, e=.8, noise=0, seg=10, rings=6)
    q.put(tube(smooth_path([(-.05, .135, .05), (0, .125, .068), (.05, .135, .05), (.05, .137, -.04), (-.05, .137, -.04)], .02, True), .011, 6, closed=True), TEAL, mat='solid', rough=.95, pat=.5)
    # bunk surround: partition, curtain, shelf, reading lamp, books
    k.box(.05, 1.75, .96, 1.10, .89, .44, col='#cfcabf', b=.02); k.box(.05, .85, .96, -1.10, .44, .44, col='#cfcabf', b=.02)
    k.tube([(-1.1, 2.12, .92), (1.1, 2.12, .92)], .014, ALU, metal=.85)
    cw = lambda u, v: (.66+u*.42, .10+.0*u+v*2.0, .92+.035*np.sin(u*42+v*.8)*(1-.25*v)); u_, v_ = 42, 6; cloth(k, 1.6, 2., u_, v_, cw, '#8f7a52')
    k.box(1.0, .025, .20, .35, 1.98, .10, col='#b08a5e', b=.006)
    for n, (t, h, c) in enumerate(((.03, .2, '#7a2f22'), (.022, .18, '#d8c9a0'), (.04, .21, '#23414a'), (.025, .19, '#8b8f7a'), (.018, .17, '#c98b2f'), (.035, .2, '#38312a'))): book(k, .14, h, t, .02+n*.042+(n == 5)*.02, 1.993, .10, c, ('z', -12) if n == 5 else None)
    k.at(T(.62, 1.993, .10)).put(lathe([(0, 0), (.035, 0), (.04, .01), (.036, .07), (.0, .07)], 16), '#c9b48a', rough=.8); 
    k.box(.10, .05, .06, .98, 1.38, .06, col=GRAPH, b=.01); k.glow(box(.07, .008, .04, .002).x(T(.98, 1.35, .07)), '#ffcf94', CH['lamp'], 1.)
    for (nm, w, h, x, y, r) in (('photo2', .12, .16, 1.0, 1.62, 2), ('photo1', .16, .12, .82, 1.70, -3)): k.at(T(x-.02, y, .06), R('z', r)).decal(nm, w, h)
    net(k, .60, .34, -.72, 1.86, .10, .12); soft(k, .3, .16, .12, -.82, 1.80, .14, '#a5492c', seed=3); soft(k, .22, .14, .1, -.55, 1.79, .14, '#5d6b52', seed=4); k.anchor('anchor_bed', 0, .6, 1.0)
    # ---------------- galley, north-east
    k = i.at(inw(121, 4.20)); drawerbox(k, 2.0, .84, .56, 0, .04, .02, 2, 4); k.top(2.06, .64, 0, .93, .32, .045, .02, col='#b08a5e', rough=.45); k.box(2.0, .05, .5, 0, .03, .28, col=GRAPH)
    k.box(.42, .34, .36, -.74, 1.10, .22, col='#d5d1c7', b=.018, rough=.4); k.plate(.26, .25, -.79, 1.11, .40, .008, .02, col='#15171a', rough=.12); k.plate(.09, .28, -.59, 1.10, .40, .006, .008, col='#303336'); k.glow(box(.06, .022, .004, .001).x(T(-.59, 1.20, .409)), '#8ff0dc', CH['teal'], .9); 
    for r_ in range(4): k.box(.05, .018, .008, -.59, 1.15-.032*r_, .408, col='#9da09c', b=.003)
    q = k.at(T(.62, .93, .2)); q.box(.24, .42, .22, 0, .21, 0, col='#d5d1c7', b=.02); q.box(.20, .12, .02, 0, .33, .115, col=GRAPH, b=.005); q.cyl(.012, .06, .0, .20, .12, col=ALU, metal=.9); q.box(.18, .015, .14, 0, .012, .14, col=ALU, metal=.8, rough=.35)
    for n, c in enumerate(('#3c8ed0', '#c84a30')): q.cyl(.014, .012, -.035+.07*n, .33, .125, ax='z', col=c, seg=12)
    mug(k, .62, .955, .345, '#e8e2d2', 200); mug(k, .36, .935, .30, TEAL, 120); mug(k, .28, .935, .20, '#c9a14a', 60)
    k.put(lathe([(.03, 0), (.075, .02), (.085, .05), (.08, .052), (.07, .025), (0, .01)], 20).x(T(-.22, .935, .34)), '#d9d3c3', rough=.35); k.tube([(-.30, .99, .36), (-.12, .965, .32)], .004, ALU, metal=.9, seg=6)
    for n in range(5): k.put(lathe([(0, 0), (.034, 0), (.036, .006), (.036, .085), (.03, .095), (0, .095)], 16).x(T(-.43+n*.078, .935, .10)), ['#a9562f', '#c9b06a', '#6d7f4c', '#8a4a3a', '#d8c9a0'][n], rough=.3); k.cyl(.034, .018, -.43+n*.078, 1.03, .10, col=GRAPH, seg=16)
    for n in range(7): pouch(k, .10+.085*(n % 4), .935, .10+.07*(n//4), yaw=RNG.uniform(-15, 15), lean=-8, col=['#c7c2b4', '#b8b9b6', '#c9b48a'][n % 3])
    for s in (-1, 1):
        q = k.at(T(s*.80, 1.62, .0)); q.box(.52, .56, .30, 0, .28, .17, col='#d2cec4', b=.015); q.put(plate(rrect(.49, .53, .015), .018, .004).x(T(0, .28, .32)), '#e6e1d5', rough=.45); q.box(.03, .16, .02, -s*.19, .28, .35, col=GRAPH, b=.006); q.decal('label', .15, .056, 0, .40, .3395)
    k.tube([(-.52, 1.55, .08), (.52, 1.55, .08)], .008, ALU, metal=.9)
    for n, x in enumerate((-.42, -.30, .34, .44)): k.tube([(x, 1.55, .09), (x, 1.51, .10)], .003, ALU, metal=.9, seg=5); k.tube([(x, 1.51, .10), (x, 1.36, .10)], .005, ['#8d5a2f', ALU][n % 2], seg=6); k.put(blob(.05, .06, .012, .9, 10, 6).x(T(x, 1.33, .10)), ALU, metal=.85, rough=.3)
    k.at(T(.0, .935, .52)).box(.34, .014, .22, 0, .007, 0, col='#9a6f42', b=.005, rough=.6)
    # ---------------- lockers by the airlock, south-east
    k = i.at(inw(33, 4.22))
    for n in range(3): x = -.52+n*.52; k.box(.51, 2.02, .48, x, 1.03, .22, col='#a9aba6', b=.012); k.plate(.485, 1.96, x, 1.04, .46, .02, .015, col='#ffffff', mat='panelI', uvr=I('locker'), chart=True); k.box(.02, .16, .025, x+.17, 1.08, .49, col=ALU, metal=.8, b=.006)
    k.box(1.62, .05, .5, 0, .02, .22, col=GRAPH); k.anchor('anchor_locker', 0, 1.1, .5)
    crate(k, .55, .30, .36, -.42, 2.045, .22, '#c8c0ae'); soft(k, .5, .22, .34, .34, 2.15, .22, '#7d745f', seed=11)
    k.decal('n01', .16, .16, -.52, 1.75, .482); k.decal('n02', .16, .16, 0, 1.75, .482); k.decal('n03', .16, .16, .52, 1.75, .482)
    # window seat with cushions + a struggling pot plant, south-east window
    k = i.at(inw(62, 4.24)); k.box(1.25, .40, .50, 0, .21, .24, col='#c9c5bb', b=.015); drawerbox(k, 1.22, .34, .08, 0, .05, .44, 1, 2); soft(k, 1.22, .13, .50, 0, .465, .25, '#8f7a52', e=.25, noise=.008, seed=6); soft(k, .40, .36, .14, -.44, .68, .13, '#2c6266', e=.5, noise=.04, seed=7, tilt=-15); soft(k, .36, .32, .13, -.12, .66, .14, '#b4602f', e=.5, noise=.04, seed=8, tilt=-18)
    book(k, .14, .20, .03, .30, .54, .28, '#8a3527', ('z', 90)); book(k, .13, .19, .022, .31, .57, .28, '#cbb98f', ('z', 90)); mug(k, .50, .53, .30, '#3b3f42', 10)
    # ---------------- stores, nets and med cabinet, south-west
    k = i.at(inw(322, 4.22)); 
    for x in (-.82, .82): k.box(.05, 2.1, .46, x, 1.06, .20, col='#8f918f', metal=.4, b=.01)
    for y in (.08, .66, 1.22, 1.78): k.box(1.62, .03, .46, 0, y, .20, col='#a9aba8', metal=.3, b=.006); k.box(1.62, .05, .015, 0, y+.03, .43, col=GRAPH, b=.004)
    crate(k, .50, .34, .38, -.50, .095, .20, '#c8c0ae', 2); crate(k, .50, .38, .38, .06, .095, .20, '#2f6a6d', -2, label='h2o'); crate(k, .40, .30, .36, .56, .095, .20, '#8d8f8b', 3)
    crate(k, .42, .30, .36, .50, .675, .20, '#c8c0ae', -3); soft(k, .55, .30, .36, -.05, .83, .20, '#8b5a34', seed=13); soft(k, .36, .26, .34, -.56, .81, .20, '#5d6b52', seed=14)
    for n in range(9): pouch(k, -.66+.10*n, 1.235, .22, yaw=RNG.uniform(-20, 20), col=['#c7c2b4', '#b8b9b6', '#c9b48a'][n % 3])
    crate(k, .30, .22, .30, .52, 1.235, .20, TEAL, 5, label='o2'); soft(k, .7, .24, .34, -.36, 1.92, .20, '#a89a7c', seed=15); crate(k, .50, .24, .34, .40, 1.795, .2, '#c8c0ae', 0)
    net(k, 1.56, .50, 0, 1.50, .44, .05, 15, 6); net(k, 1.56, .50, 0, .94, .44, .06, 15, 6)
    k = i.at(inw(297, 4.36)); k.box(.62, .62, .20, 0, .78, .10, col='#e2ddd2', b=.02); k.plate(.56, .56, 0, .78, .20, .015, .02, col='#efeae0', rough=.4)
    for a in (0, 90): k.at(T(0, .84, .217), R('z', a)).box(.17, .055, .006, col=TEAL, b=.002)
    k.box(.70, .40, .46, 0, .22, .22, col='#a9aba6', b=.015); k.plate(.64, .34, 0, .22, .45, .015, .02, col='#c9c7bf'); 
    # ---------------- table, chess, notebook
    k = i.at(T(-1.55, FL, 1.35), R('y', 25)); k.put(plate(circle2(.52, 36), .04, .010, back=True).x(T(0, .70, 0), R('x', -90)), '#b08a5e', mat='solidL', rough=.45, chart=True); k.cyl(.045, .70, col=ALU, metal=.8, rough=.35); k.put(lathe([(0, 0), (.30, 0), (.31, .012), (.29, .03), (.06, .05)], 28, edge={1, 2}), GRAPH, rough=.5)
    q = k.at(T(-.06, .74, 0)); q.box(.37, .018, .37, 0, .009, 0, col='#5a3a22', b=.004); q.decal('chess', .33, .33, 0, .0195, 0, ('x', -90))
    pcs = dict(P=[(.013, 0), (.013, .004), (.006, .012), (.005, .022), (.0085, .026), (.0085, .033), (0, .038)], R=[(.015, 0), (.015, .006), (.009, .013), (.008, .03), (.012, .034), (.012, .044), (0, .044)], B=[(.015, 0), (.015, .006), (.007, .014), (.006, .034), (.010, .038), (.008, .05), (0, .058)], Q=[(.017, 0), (.017, .007), (.008, .016), (.007, .044), (.013, .058), (.006, .062), (0, .068)], K=[(.017, 0), (.017, .007), (.009, .016), (.008, .048), (.013, .060), (.004, .066), (.004, .078), (0, .078)])
    lay = [('R', 0, 0, 0), ('K', 6, 0, 0), ('B', 2, 2, 0), ('Q', 3, 3, 0), ('P', 0, 1, 0), ('P', 1, 2, 0), ('P', 4, 3, 0), ('P', 5, 1, 0), ('P', 6, 1, 0), ('P', 7, 2, 0), ('R', 5, 0, 0), ('K', 6, 7, 1), ('R', 3, 7, 1), ('B', 4, 5, 1), ('Q', 1, 5, 1), ('P', 0, 5, 1), ('P', 2, 6, 1), ('P', 3, 4, 1), ('P', 5, 6, 1), ('P', 6, 6, 1), ('P', 7, 5, 1)]
    for t, a, b, c in lay: q.put(lathe(pcs[t], 10, crease=35).x(T(-.144+a*.0412, .019, -.144+b*.0412)), ['#e0cfa8', '#2b1c14'][c], rough=.35)
    for n in range(4): q.at(T(.225, .0, -.10+n*.05), R('z', 90 if n % 2 else 0)).put(lathe(pcs['P'], 10, crease=35), ['#e0cfa8', '#2b1c14'][n % 2], rough=.35)
    mug(k, .30, .74, .22, '#d9d3c3', 80); mug(k, -.36, .74, -.24, '#355a45', 220); k.at(T(.34, .741, -.12), R('y', 24)).decal('notes', .14, .14, 0, .002, 0, ('x', -90))
    stool(k, 0, .82, TEAL); stool(k, .1, -.80, '#a5562c', 40)
    # exercise bungee + coiled hose + fire bottle near the corridor, broom, floor grime handled by the shader
    k = i.at(inw(75.5, 4.42)); k.cyl(.07, .42, 0, .75, .10, col='#b23a24', rough=.35, b=.03); k.cyl(.025, .08, 0, 1.17, .10, col=GRAPH); k.tube([(0, 1.22, .10), (.07, 1.22, .13), (.09, .95, .15)], .009, RUB, rad=.04); k.box(.17, .03, .06, 0, .95, .06, col=GRAPH)
    k = i.at(inw(284.5, 4.44))
    for n in range(4): k.put(tube([(.13*math.cos(t)*(1+.03*n), 1.35+.17*math.sin(t), .05+.022*n) for t in np.linspace(0, TAU, 20)], .010, 6, closed=False), ['#a8571f', RUB][n % 2], pat=.5, rough=.6)
    k.tube([(0, 1.50, 0), (0, 1.50, .16)], .012, ALU, metal=.8)

def wrench(L=.22): 
    a = np.array([(-.010, .0), (.010, 0), (.012, L*.72), (.026, L*.80), (.026, L*.94), (.012, L), (.009, L*.90), (-.009, L*.90), (-.012, L), (-.026, L*.94), (-.026, L*.80), (-.012, L*.72)]); return plate(a, .008, .002, back=True)
def works(sc):
    i = K(sc, 'int_ws'); n_ = i.at(T(0, FL, -2.17)); s_ = i.at(T(0, FL, 2.17), R('y', 180)); w_ = i.at(T(-11.97, FL, 0), R('y', 90))
    # ---- workbench (north wall), x -11.3..-8.5
    k = n_.at(T(-9.95, 0, 0)); k.top(2.80, .74, 0, .92, .38, .05, .015, col='#a07848', rough=.55); k.box(2.80, .03, .02, 0, .885, .755, col=ALU, metal=.8, b=.005)
    for x in (-1.34, 1.34, .28): k.box(.06, .87, .06, x, .435, .70, col='#7f8180', metal=.4, b=.008); k.box(.06, .87, .06, x, .435, .08, col='#7f8180', metal=.4, b=.008)
    drawerbox(k, .62, .78, .66, 1.0, .06, .04, 4, 1, '#2f6a6d'); k.box(1.55, .03, .60, -.55, .24, .38, col='#8a8c8a', metal=.4)
    crate(k, .46, .30, .40, -1.03, .26, .38, '#c8c0ae', 4); crate(k, .40, .26, .36, -.48, .26, .40, '#8d8f8b', -5, label='label2'); k.put(lathe([(0, 0), (.11, 0), (.12, .01), (.13, .30), (.12, .305), (.11, .02), (0, .02)], 20).x(T(.02, .255, .42)), '#3a3d40', rough=.6, pat=.5)
    # pegboard and tools
    for a in range(5): k.plate(.55, .74, -1.12+a*.56, 1.60, 0, .02, .01, col='#d5d1c7', mat='panelI', uvr=I('peg'), chart=True)
    k.box(2.86, .03, .05, 0, 1.99, .02, col=GRAPH); k.box(2.86, .03, .05, 0, 1.21, .02, col=GRAPH)
    for n in range(6): k.at(T(-1.30+n*.075, 1.50, .035), R('z', RNG.uniform(-2, 2))).put(wrench(.17+.018*n), '#a9abad', metal=.9, rough=.35)
    for n in range(6): 
        q = k.at(T(-.78+n*.07, 1.55, .055)); c = ['#b4602f', '#b4602f', TEAL, TEAL, '#c9a14a', '#c9a14a'][n]; q.put(lathe([(0, .11), (.013, .11), (.015, .10), (.013, .06), (.015, .01), (.008, 0), (.0035, -.002), (.003, -.12), (0, -.125)], 10, crease=30), c, rough=.45, pat=.5)
    q = k.at(T(-.22, 1.48, .06)); q.tube([(0, 0, 0), (0, .30, 0)], .012, '#8d5a2f', rough=.7); q.box(.13, .036, .036, .005, .30, 0, col='#6f7274', metal=.8, b=.006, rough=.4)
    for m_ in (0, 1): 
        q = k.at(T(-.02+m_*.12, 1.62, .05))
        for s in (-1, 1): q.put(tube(smooth_path([(s*.004, .07, 0), (s*.012, .02, 0), (s*.008, -.01, 0), (s*.028, -.06, 0), (s*.022, -.13, 0)], .02), .008, 6), ['#b23a24', TEAL][m_], rough=.5, pat=.5)
        q.cyl(.012, .016, 0, 0, -.008, ax='z', col=ALU, metal=.9)
    q = k.at(T(.42, 1.58, .06)); q.cyl(.034, .16, -.05, .05, .02, ax='x', col=TEAL, rough=.45, b=.01); q.box(.045, .15, .05, .06, -.04, .02, col=GRAPH, b=.012, pat=.5); q.cyl(.014, .08, -.13, .05, .02, ax='x', col=GRAPH); q.box(.08, .06, .07, .06, -.12, .02, col='#c9a14a', b=.01)
    for n, (r_, c) in enumerate(((.055, '#8d8f8b'), (.05, '#c9a14a'), (.06, TEAL))): k.put(tube(np.c_[r_*np.cos(np.linspace(0, TAU, 20)), 0*np.linspace(0, 1, 20), r_*np.sin(np.linspace(0, TAU, 20))], .016, 8).x(T(.68+n*.15, 1.70, .06), R('x', 90)), c, rough=.5)
    for n in range(9): q = k.at(T(.64+(n % 5)*.13, 1.30+(n//5)*.13, .03)); q.box(.11, .08, .10, 0, .04, .05, col=['#2f6a6d', '#b4602f', '#8d8f8b'][n % 3], b=.006, pat=.5); q.box(.09, .02, .08, 0, .078, .05, col=['#6b6e70', '#a88a4a', '#444'][n % 3] if n % 3 < 2 else '#444444', b=.004, metal=.6)
    # bench top clutter: vise, lamp, soldering station, half-repaired board, mug
    q = k.at(T(-1.08, .92, .56)); q.box(.16, .04, .16, 0, .02, 0, col='#33565a', b=.01); q.box(.09, .10, .07, 0, .09, -.05, col='#33565a', b=.012); q.box(.13, .05, .03, 0, .155, -.03, col=ALU, metal=.8); q.box(.13, .10, .035, 0, .13, .06, col='#33565a', b=.01); q.cyl(.012, .16, 0, .09, .05, ax='z', col=ALU, metal=.9); q.tube([(-.07, .09, .2), (.07, .09, .2)], .006, ALU, metal=.9, seg=6)
    k.put(tube([(-.70, .92, .10), (-.70, 1.32, .12), (-.52, 1.58, .30), (-.36, 1.46, .46)], .011, 8), GRAPH, metal=.3); k.at(T(-.34, 1.43, .48), R('x', 25)).put(lathe([(.085, -.05), (.08, -.02), (.035, .035), (0, .04)], 20, edge={0}), '#d8d4ca', rough=.4); k.glow(cyl(.07, .004, 18, 0).x(T(-.34, 1.385, .465), R('x', 25)), '#ffe9c8', CH['lamp'], 1.)
    q = k.at(T(-.38, .92, .46), R('y', 8)); q.box(.34, .004, .24, 0, .002, 0, col='#1c4a4c', pat=.5); q.box(.18, .006, .13, .01, .012, 0, col='#1d5a35', b=.001, rough=.35)
    for n in range(14): q.box(RNG.uniform(.008, .03), RNG.uniform(.005, .014), RNG.uniform(.008, .022), RNG.uniform(-.06, .08), .02, RNG.uniform(-.05, .05), col=['#101010', '#22262a', '#b8b9ba', '#c9a14a'][n % 4], b=.001)
    q = k.at(T(.10, .92, .24)); q.box(.13, .11, .16, 0, .055, 0, col='#3a3d40', b=.01); q.glow(box(.05, .02, .003, .001).x(T(-.02, .075, .081)), '#ff8a3c', CH['amber'], .9); q.cyl(.014, .012, .035, .03, .08, ax='z', col=ALU, metal=.8); q.cable((.05, .04, .08), (-.25, .02, .20), .0, .004, side=(0, .02, .08)); q.tube([(-.25, .02, .20), (-.36, .04, .22)], .007, TEAL, seg=6)
    mug(k, .42, .92, .52, '#8a4a2c', 30); k.at(T(.62, .922, .50), R('y', -16)).decal('label2', .16, .14, 0, .002, 0, ('x', -90)); k.at(T(.95, .92, .40)).box(.30, .16, .22, 0, .08, 0, col='#a33c25', b=.012); k.tube([(.86, 1.08, .40), (.86, 1.12, .40), (1.04, 1.12, .40), (1.04, 1.08, .40)], .008, ALU, metal=.8, rad=.02)
    k.anchor('anchor_workbench', -.2, 1., .75)
    # ---- battery rack
    k = n_.at(T(-7.30, 0, 0))
    for n in range(2):
        x = -.47+n*.94; k.box(.90, 2.02, .56, x, 1.02, .28, col='#3a3d40', b=.014); k.plate(.84, 1.94, x, 1.02, .56, .025, .012, col='#ffffff', mat='panelI', uvr=I('rackB'), chart=True)
        for r_ in range(6): k.glow(box(.05, .010, .004, .001).x(T(x+.30, .28+r_*.302, .587)), '#46e39a', CH['ok'], .9)
    screen(k, 'batt', .26, .195, 0, 1.52, .625, 0, 0, .014); k.box(1.9, .06, .60, 0, .03, .30, col=GRAPH); k.tube([(-.6, 2.03, .3), (-.6, 2.25, .3), (-.9, 2.27, .42)], .03, '#a8571f', pat=.5); k.tube([(.3, 2.03, .3), (.3, 2.26, .42)], .03, RUB, pat=.5); k.decal('pwr', .26, .124, 0, 1.92, .59); k.anchor('anchor_battery', 0, 1.1, .62)
    # ---- oxygenator (south wall): regolith-breather "OXY-2"
    k = s_.at(T(9.10, 0, 0)); k.box(1.62, .16, .78, 0, .08, .42, col=GRAPH, b=.015); k.box(.62, 1.80, .62, -.48, 1.06, .34, col='#c9c5ba', b=.02); k.plate(.56, 1.70, -.48, 1.06, .65, .02, .015, col='#ffffff', mat='panelI', uvr=I('rackA'), chart=True)
    for n in range(2): q = k.at(T(.08+n*.36, .20, .40)); q.put(lathe([(0, 0), (.10, .01), (.145, .05), (.155, .11), (.155, 1.02), (.145, 1.08), (.10, 1.12), (.04, 1.13), (.04, 1.20), (0, 1.20)], 26, crease=50), ['#d9d4c6', TEAL][n], rough=.35, metal=.1); [q.put(lathe([(.158, y-.02), (.165, y-.014), (.165, y+.014), (.158, y+.02)], 26), ALU, metal=.8, rough=.3) for y in (.22, .92)]
    q = k.at(T(.26, 1.56, .42)); q.cyl(.15, .24, 0, 0, 0, col='#6f7274', metal=.7, rough=.4, seg=28, b=.02)
    for n in range(8): q.put(lathe([(.152, .02+n*.027), (.172, .024+n*.027), (.172, .030+n*.027), (.152, .034+n*.027)], 28), '#8b8e90', metal=.8, rough=.35)
    k.tube([(.08, 1.40, .40), (.08, 1.50, .40), (.13, 1.62, .42)], .02, ALU, metal=.85, rad=.05); k.tube([(.44, 1.40, .40), (.44, 1.50, .40), (.39, 1.62, .42)], .02, '#a8623a', metal=.85, rad=.05, rough=.3); k.tube([(.26, 1.80, .42), (.26, 2.12, .42), (.26, 2.28, .36)], .035, ALU, metal=.8, rad=.08); k.tube([(-.17, 1.70, .5), (-.02, 1.70, .5), (.12, 1.68, .48)], .018, '#a8623a', metal=.85, rough=.3)
    k.tube([(.44, .22, .56), (.44, .26, .70), (-.10, .26, .70), (-.10, .60, .70), (-.17, .60, .66)], .016, ALU, metal=.85, rad=.05); 
    for (x, y) in ((.08, 1.08), (.44, .98)): k.at(T(x, y, .56), R('x', 90)).put(lathe([(0, 0), (.045, 0), (.05, .006), (.05, .022), (.045, .026), (0, .026)], 20, edge={1, 3}), GRAPH, metal=.3); k.at(T(x, y, .5875)).put(quadgrid(.07, .07, uvrect=sub(D('chart'), .3, .3, .7, .7)), '#f4f0e4', rough=.4, mat='solid', chart=False)
    k.at(T(.08, .62, .575)).put(tube([(.06*math.cos(t), .06*math.sin(t), 0) for t in np.linspace(0, TAU, 18)], .009, 6), '#b23a24', rough=.45); k.tube([(.02, .62, .575), (.14, .62, .575)], .006, '#b23a24', seg=5); k.tube([(.08, .56, .575), (.08, .68, .575)], .006, '#b23a24', seg=5)
    screen(k, 'o2', .24, .18, .30, 1.40, .66, 0, 0, .014); k.decal('o2', .30, .143, .44, .75, .5565); k.anchor('anchor_oxygenator', 0, 1.1, .8)
    # ---- water tank
    k = s_.at(T(11.15, 0, 0)); k.put(lathe([(.42, 0), (.44, .02), (.44, .12), (.40, .14)], 32), GRAPH, rough=.6).put(lathe([(.40, .12), (.455, .20), (.46, .30), (.46, 1.62), (.44, 1.74), (.34, 1.84), (.12, 1.90), (.12, 1.98), (0, 1.98)], 36, crease=50).x(T(0, 0, 0)), '#cfd3cf', rough=.4, metal=.1) if False else None
    q = k.at(T(0, 0, .50)); q.put(lathe([(.42, 0), (.44, .02), (.44, .12), (.40, .14)], 32), GRAPH, rough=.6); q.put(lathe([(.40, .12), (.455, .20), (.46, .30), (.46, 1.62), (.44, 1.74), (.34, 1.84), (.12, 1.90), (.12, 1.98), (0, 1.98)], 36, crease=50), '#c4cbc8', rough=.38, metal=.05)
    for y in (.42, .98, 1.54): q.put(lathe([(.462, y-.03), (.472, y-.022), (.472, y+.022), (.462, y+.03)], 36), TEAL if y == .98 else ALU, rough=.4, metal=.4)
    q.box(.05, 1.24, .02, -.12, .98, .458, col=GRAPH, b=.006); q.glow(box(.02, 1.0, .006, .002).x(T(-.12, .92, .470)), '#58b8e0', CH['teal'], .55); q.cyl(.018, .10, .12, .34, .44, ax='z', col=ALU, metal=.9); q.box(.02, .06, .02, .12, .375, .52, col='#3c8ed0', b=.005); q.tube([(0, 1.98, 0), (0, 2.20, 0), (0, 2.28, .35)], .03, '#3c6f8a', rough=.4, rad=.08); q.at(T(.16, 1.24, .428), R('y', 20)).decal('h2o', .26, .124, 0, 0, .03); screen(q, 'water', .20, .15, .17, .78, .47, 0, 18, .012); q.anchor('anchor_water_tank', 0, 1., .5)
    # ---- lockers / spares shelf south-east
    k = s_.at(T(7.22, 0, 0)); 
    for x in (-.82, .82): 
        for z in (.03, .50): k.box(.04, 2.0, .04, x, 1.0, z, col='#7f8180', metal=.5, b=.006)
    for y in (.10, .68, 1.24, 1.78): k.box(1.66, .025, .52, 0, y, .26, col='#8f918f', metal=.5, b=.005)
    crate(k, .60, .36, .42, -.46, .115, .26, '#c8c0ae'); crate(k, .60, .40, .42, .28, .115, .26, '#2f6a6d', label='pwr'); k.put(tube([(.17*math.cos(t), .17*math.sin(t), 0) for t in np.linspace(0, TAU, 28)], .045, 10).x(T(-.55, .92, .26), R('y', 14)), RUB, rough=.8, pat=.5); k.cyl(.10, .06, -.55, .92, .23, ax='z', col='#7f8180', metal=.6)
    for n in range(3): q = k.at(T(-.12+n*.26, .695, .26)); q.put(lathe([(0, 0), (.10, 0), (.10, .012), (.045, .014), (.045, .13), (.10, .132), (.10, .144), (0, .144)], 20), GRAPH); q.put(lathe([(.05, .016), (.09, .018), (.09, .126), (.05, .128)], 20, crease=20), ['#a8571f', '#c9c5ba', TEAL][n], rough=.6, pat=.5)
    crate(k, .34, .24, .36, .60, .695, .26, '#8d8f8b', label='label2'); 
    for n in range(4): k.cyl(.055, .26, -.68+n*.15, 1.255, .20, col=['#d9d4c6', '#2f6a6d', '#d9d4c6', '#b4602f'][n], rough=.4, b=.02); k.cyl(.02, .04, -.68+n*.15, 1.51, .20, col=ALU, metal=.8)
    crate(k, .52, .28, .40, .42, 1.255, .26, '#c8c0ae', 3); soft(k, .60, .24, .38, -.40, 1.92, .26, '#7d745f', seed=21); crate(k, .44, .20, .36, .36, 1.795, .26, '#8d8f8b', -4)
    # ---- printer at the west window
    k = w_.at(T(0, 0, 0)); k.box(1.0, .70, .60, .95, .36, .32, col='#a9aba6', b=.015); drawerbox(k, .96, .62, .1, .95, .05, .54, 2, 2); q = k.at(T(.95, .71, .32)); q.box(.60, .07, .52, 0, .035, 0, col='#26282a', b=.012)
    for sx in (-1, 1):
        for sz in (-1, 1): q.box(.035, .58, .035, sx*.28, .36, sz*.24, col=ALU, metal=.7, b=.005, rough=.4)
    q.box(.60, .05, .52, 0, .665, 0, col='#26282a', b=.012); q.box(.40, .014, .36, 0, .14, 0, col='#8a4a2c', b=.003, rough=.4); q.tube([(-.28, .42, 0), (.28, .42, 0)], .008, ALU, metal=.95, rough=.2); q.box(.07, .09, .08, .06, .41, .02, col=TEAL, b=.01); q.cyl(.006, .03, .06, .335, .02, col='#c9a14a', metal=.9)
    q.put(lathe([(.07, 0), (.07, .05), (.055, .07), (.055, .12), (.04, .12), (.04, .0)], 6, crease=20).x(T(.04, .147, .02)), '#c85a2a', rough=.45, pat=.5); q.put(lathe([(.05, -.03), (.09, -.03), (.09, .03), (.05, .03)], 20).x(T(.36, .52, 0), R('z', 90)), '#c85a2a', rough=.5, pat=.5); screen(q, 'printer', .16, .12, -.16, .665, .275, 0, 0, .01, t=.02)
    k.box(.9, .95, .5, -1.1, .48, .28, col='#8f938f', b=.02); k.top(.94, .54, -1.1, .98, .28, .03, .02, col='#b9bbb7'); k.plate(.80, .80, -1.1, .48, .53, .015, .02, col='#ffffff', mat='panelI', uvr=sub(I('rackA'), 0, 0, 1, .7), chart=True); soft(k, .5, .30, .34, -1.1, 1.13, .28, '#6a6d58', seed=23); 
    # wear mat, hanging cable loops, floor drum
    i.put(plate(rrect(2.4, .75, .05), .012, .004).x(T(-9.9, FL-.002, -.95), R('x', -90)), '#26282a', mat='solidL', rough=.9, pat=.5)
    for x in (-10.6, -8.2): i.cable((x, FL+2.44, -1.75), (x+1.1, FL+2.44, -1.72), .22, .009)
    i.put(tube(smooth_path([(-9.35, FL+.02, 1.45), (-9.0, FL+.012, 1.1), (-8.3, FL+.012, .9), (-7.9, FL+.012, -.2), (-7.6, FL+.012, -1.2), (-7.4, FL+.05, -1.6)], .1), .012, 6), RUB, pat=.5)

TROUGH = [(8.95, 1), (12.7, 1), (16.35, 1), (8.95, -1), (12.7, -1), (16.35, -1)]
def green(sc):
    i = K(sc, 'int_gh'); Lp = 3.1; W = .92; zc = 1.72; hgt = .62
    sc.meta['troughs'] = [dict(x=x, z=s*zc, y=FL+hgt-.05, l=Lp-.16, w=W-.16) for x, s in TROUGH]
    for n, (x, s) in enumerate(TROUGH):
        k = i.at(T(x, FL, s*zc), R('y', 0 if s < 0 else 180))   # local +z faces the aisle
        ruined = n in (2, 4)
        # trough: outer shell sides, rim, soil recess
        for a, b_, w_, h_ in ((0, W/2, Lp, 0), (180, W/2, Lp, 0), (90, Lp/2, W, 1), (-90, Lp/2, W, 1)):
            k.put(plate(rrect(w_-.02, .44, .02), .035, .008).x(R('y', a), T(0, hgt-.24, b_-.035)), '#cfcabd', mat='solidL', rough=.55)
        for sz in (-1, 1): k.box(Lp+.04, .035, .06, 0, hgt, sz*(W/2-.01), col='#8f918f', b=.01, metal=.3)
        for sx in (-1, 1): k.box(.06, .035, W+.02, sx*(Lp/2-.01), hgt, 0, col='#8f918f', b=.01, metal=.3)
        for sx in (-1.3, 0, 1.3):
            for sz in (-1, 1): k.box(.05, .20, .05, sx, .10, sz*.36, col=GRAPH, b=.008)
        nx, nz = 44, 14; rng = np.random.default_rng(n)
        g = rng.normal(0, 1, (nz+1, nx+1)); 
        from scipy.ndimage import gaussian_filter as gf
        g = gf(g, .8)*.6+gf(rng.normal(0, 1, (nz+1, nx+1)), 2.4)*3; g = g/np.abs(g).max()*(.045 if ruined else .024)
        u, v = np.meshgrid(np.linspace(-1, 1, nx+1), np.linspace(-1, 1, nz+1)); P = np.stack([u*(Lp/2-.03), hgt-.075+g+.02*np.cos(v*np.pi*2), v*(W/2-.03)], -1); N = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))); F = [t for j in range(nz) for q in range(nx) for a in [j*(nx+1)+q] for t in ((a, a+1, a+nx+2), (a, a+nx+2, a+nx+1))]
        k.put(Part(P.reshape(-1, 3), N.reshape(-1, 3), F, None, np.c_[P[..., 0].ravel(), P[..., 2].ravel()]), '#4a3426' if not ruined else '#6a5040', mat='soil', rough=.98, chart=False)
        # drip line manifold, valves
        k.tube([(-Lp/2+.05, hgt+.06, 0), (Lp/2-.05, hgt+.06, 0)], .011, RUB, pat=.5, seg=6)
        for dx in np.arange(-1.35, 1.4, .3): k.tube([(dx, hgt+.06, 0), (dx+.03, hgt+.05, .14), (dx+.03, hgt-.03, .18)], .004, RUB, seg=5, rad=.03); k.tube([(dx, hgt+.06, 0), (dx+.03, hgt+.05, -.14), (dx+.03, hgt-.03, -.18)], .004, RUB, seg=5, rad=.03)
        k.tube([(Lp/2-.05, hgt+.06, 0), (Lp/2+.05, hgt+.06, 0), (Lp/2+.05, .05, 0), (Lp/2+.05, .04, .5)], .014, '#3c6f8a', seg=8); k.box(.05, .07, .05, Lp/2+.05, .42, 0, col='#3c8ed0', b=.01); k.at(T(-Lp/2+.24, hgt-.16, W/2+.001)).decal(f'n0{n % 3+1}', .14, .14); k.at(T(Lp/2-.35, hgt-.17, W/2+.001)).decal('label', .22, .08); k.anchor(f'anchor_planter_{n}', 0, hgt+.1, W/2+.12)
        # grow light bar on drop cables
        if n != 4:
            k.box(Lp-.3, .05, .20, 0, 1.92, .10, col=GRAPH, b=.015); k.glow(box(Lp-.4, .010, .13, .003).x(T(0, 1.893, .10)), '#ffc4f0', CH['grow'], 1.)
            for sx in (-1.1, 1.1): k.tube([(sx, 1.94, .10), (sx, 2.06, .02)], .005, ALU, metal=.8, seg=5)
        else:  # broken fixture hanging
            q = k.at(T(.2, 1.35, .12), R('z', 24)); q.box(Lp-.3, .05, .20, 0, 0, 0, col=GRAPH, b=.015); q.box(Lp-.4, .008, .13, 0, -.028, 0, col='#5b5560', b=.002, rough=.3); k.tube([(1.45, 1.97, .1), (1.42, 2.15, .02)], .005, ALU, metal=.8, seg=5); k.cable((-1.15, .76, .12), (-.9, 1.95, .05), -.1, .006, side=(.1, 0, .2))
        if n in (0, 3):  # trellis for beans
            for sx in np.linspace(-1.4, 1.4, 5): k.tube([(sx, hgt-.05, -.12), (sx, 1.72, -.12)], .009, '#b08a5e', seg=6, rough=.7)
            for y in (.95, 1.25, 1.55): k.tube([(-1.42, y, -.12), (1.42, y, -.12)], .003, '#c9c0a4', seg=4, rough=.9)
    # end bay: nutrient tanks, control post, tools, bucket
    k = i.at(T(18.33, FL, 0), R('y', -90))
    for s, c in ((-1, '#3c6f8a'), (1, '#cfcabd')): k.at(T(s*1.05, 0, .32)).put(lathe([(0, 0), (.24, 0), (.26, .02), (.26, .72), (.22, .80), (.08, .84), (.08, .90), (0, .90)], 28, crease=50), c, rough=.4)
    k.box(.5, .5, .10, 0, .85, .06, col=GRAPH, b=.02); screen(k, 'gh', .34, .255, 0, .88, .125, 0, 0, .02); k.tube([(-1.05, .90, .32), (-1.05, 1.0, .32), (-.4, 1.0, .1), (-.25, .9, .08)], .012, ALU, metal=.8)
    k = i.at(T(6.6, FL, 0), R('y', 90)); k.put(lathe([(0, 0), (.13, 0), (.14, .01), (.17, .30), (.165, .31), (.155, .30), (.13, .02), (0, .02)], 22, edge={3, 4}).x(T(-1.62, 0, .35)), '#d8c04a', rough=.5, pat=.5); k.tube([(-1.35, .02, .28), (-1.45, 1.25, .06)], .013, '#8d5a2f', rough=.7); k.box(.16, .22, .012, -1.35, .10, .29, col='#8b8e90', metal=.8, b=.004); k.box(.45, .30, .28, 1.60, .15, .3, col='#c8c0ae', b=.015); soft(k, .42, .22, .30, 1.60, .40, .3, '#8b5a34', seed=31)
    # dust and debris blown in below the big tear
    k = i.at(T(13.3, FL, -1.0)); rng = np.random.default_rng(5)
    for n in range(14): a, r_ = rng.uniform(0, TAU), rng.uniform(0, .55); k.put(blob(*rng.uniform(.02, .07, 3), .9, 7, 5, rng, .25).x(T(r_*math.cos(a), .012, r_*math.sin(a))), '#5b4a40', rough=.95, pat=.5)
