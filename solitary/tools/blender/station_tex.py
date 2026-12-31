"""Paint Cairn Station's texture atlases: height-first procedural surfaces (numpy) + CC0 grime/scratch/fabric scans (ambientCG).
Outputs assets/tex/station_{int,ext}_{c,n,m}.webp, station_decals.webp, station_detail.webp, station_fabric_*.webp, station_solar_*.webp, station_leaf.webp, station_soil..."""
import os, sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter as gf, zoom
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from station_cells import *
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); OUT = ROOT+'/assets/tex/'; SRC = '/tmp/claude-0/s/263135059510/scratchpad/station/src/'
FN = {'b': '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf', 'm': '/usr/share/fonts/opentype/inter/Inter-Medium.otf', 'x': '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', 'mono': '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf'}
rng = np.random.default_rng(11)
def hx(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16)/255 for i in (0, 2, 4)])
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def noise(h, w, beta=2., seed=0, lo=0):
    r = np.random.default_rng(seed); f = np.sqrt(np.fft.fftfreq(h)[:, None]**2*(h/w if h > w else 1)**0+np.fft.rfftfreq(w)[None]**2); f[0, 0] = 1; s = (r.normal(size=f.shape)+1j*r.normal(size=f.shape))/f**beta
    if lo: s[f < lo] = 0
    s[0, 0] = 0; n = np.fft.irfft2(s, (h, w)); n -= n.mean(); return n/n.std()
def img(n, size=None, mode='L'):
    im = Image.open(SRC+n).convert(mode); im = im.resize(size, Image.LANCZOS) if size else im; return np.asarray(im, np.float32)/255
SC = {}
def scan(n):
    if n not in SC: SC[n] = {'scr': lambda: img('SurfaceImperfections013_1K-JPG_Opacity.jpg'), 'spk': lambda: img('SurfaceImperfections012_1K-JPG_Opacity.jpg'), 'dots': lambda: img('SurfaceImperfections007_1K-JPG_Opacity.jpg'), 'drip': lambda: img('SurfaceImperfections003_1K-JPG_Opacity.jpg'), 'grime': lambda: img('SurfaceImperfections016_1K-JPG_Opacity.jpg'), 'smud': lambda: img('SurfaceImperfections008_1K-JPG_Opacity.jpg')}[n]()
    return SC[n]
def tilescan(n, h, w, s=1., ox=0, oy=0, rot=0):
    a = scan(n); a = np.rot90(a, rot); y = (np.arange(h)*s+oy).astype(int) % a.shape[0]; x = (np.arange(w)*s+ox).astype(int) % a.shape[1]; return a[np.ix_(y, x)]

class Cell:
    def __init__(s, w, h, col='#eeeae0', rough=.55, metal=0., seed=0):
        s.w, s.h = w, h; s.X, s.Y = np.meshgrid(np.arange(w)+.5, np.arange(h)+.5); s.H = np.zeros((h, w), np.float32); s.A = np.ones((h, w, 3), np.float32)*hx(col); s.R = np.full((h, w), rough, np.float32); s.M = np.full((h, w), metal, np.float32); s.seed = seed; s.wear = np.ones((h, w), np.float32)
    def rr(s, x, y, w, h, r=6):
        """signed distance to a rounded rect given by top-left"""
        r = min(r, w/2, h/2); qx = np.abs(s.X-x-w/2)-w/2+r; qy = np.abs(s.Y-y-h/2)-h/2+r; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))+np.minimum(np.maximum(qx, qy), 0)-r
    def ci(s, x, y, r): return np.hypot(s.X-x, s.Y-y)-r
    def raise_(s, d, up, bev=3): s.H += up*(1-ss(-bev, 0, d)); return s
    def groove(s, d, wd=2, depth=2., soft=1.): m = 1-ss(wd, wd+soft, np.abs(d)); s.H -= depth*m; s.A *= (1-.55*m)[..., None]; s.R += .15*m; return s
    def fill(s, d, col=None, rough=None, metal=None, a=1.):
        m = np.clip(.5-d, 0, 1)*a
        if col is not None: s.A += (hx(col)-s.A)*m[..., None]
        if rough is not None: s.R += (rough-s.R)*m
        if metal is not None: s.M += (metal-s.M)*m
        return s
    def bolts(s, pts, r=5, col='#9d9d99', metal=.85, hexa=True, up=1.6):
        for x, y in pts:
            x0, x1, y0, y1 = [int(max(0, v)) for v in (x-r*3, x+r*3+1, y-r*3, y+r*3+1)]; sl = np.s_[y0:y1, x0:x1]; X, Y = s.X[sl]-x, s.Y[sl]-y; d = np.hypot(X, Y)
            m = np.clip(r-d+.5, 0, 1); s.H[sl] += up*np.clip((r-d)/1.5, 0, 1)-1.2*(np.abs(d-r-1.2) < 1.2); s.A[sl] += (hx(col)-s.A[sl])*m[..., None]; s.R[sl] += (.38-s.R[sl])*m; s.M[sl] += (metal-s.M[sl])*m
            if hexa: a = rng.uniform(0, 3); q = np.maximum(np.abs(X*math.cos(a)+Y*math.sin(a)), np.abs(-X*math.sin(a)+Y*math.cos(a))*0+np.abs(X*math.cos(a+1.05)+Y*math.sin(a+1.05))); k = np.clip(r*.45-q+.5, 0, 1); s.H[sl] -= 1.6*k; s.A[sl] *= (1-.6*k)[..., None]
            g = np.exp(-np.maximum(d-r, 0)/4)*(d > r); s.A[sl] *= (1-.22*g)[..., None]
        return s
    def boltrow(s, x, y, w, h, nx, ny, r=5, inset=14, **k):
        p = [(x+inset+(w-2*inset)*i/(nx-1), yy) for i in range(nx) for yy in (y+inset, y+h-inset)]+[(xx, y+inset+(h-2*inset)*i/(ny-1)) for i in range(1, ny-1) for xx in (x+inset, x+w-inset)]; return s.bolts(p, r, **k)
    def louvre(s, x, y, w, h, n, col='#26282a', depth=5):
        d = s.rr(x, y, w, h, 5); s.groove(d, 1.5, 1.5); m = d < -3; p = ((s.Y-y)/h*n) % 1; hh = depth*(p-.75)*(p < .82)-depth*1.2*(p >= .82); s.H += np.where(m, hh, 0); dk = np.where(m, ss(.55, .9, p), 0); s.A *= (1-.8*dk)[..., None]; s.R += .2*dk; return s
    def text(s, x, y, t, size, col='#2b2d30', font='b', anchor='lm', a=.9, rot=0):
        im = Image.new('L', (s.w, s.h)); ImageDraw.Draw(im).text((x, y), t, font=ImageFont.truetype(FN[font], size), fill=255, anchor=anchor)
        m = np.asarray(im, np.float32)/255*a; s.A += (hx(col)-s.A)*m[..., None]; return s
    def lines(s, x, y, w, n, col='#3a3c3e', gap=5, th=2):
        for i in range(n): s.fill(s.rr(x, y+i*gap, w*rng.uniform(.55, 1), th, 0), col, a=.75)
        return s
    def finish(s, wearK=1., grimeK=1., bump=1., dirt='#6b4a34', bare='#a9a9a6', weave=0.):
        n1 = tilescan('spk', s.h, s.w, 1.1, 77*s.seed, 31*s.seed); n2 = tilescan('grime', s.h, s.w, 1., 191*s.seed, 57*s.seed); n3 = tilescan('scr', s.h, s.w, 1.3, 131*s.seed, 17*s.seed); n4 = noise(s.h, s.w, 1.6, s.seed+5)
        H = s.H; cur = H-gf(H, 3); cur2 = H-gf(H, 9); edge = np.clip(cur*.55, 0, 1)*(.4+.9*ss(.3, .7, n2+.12*n4)); cav = np.clip(-cur*.5, 0, 1)*.7+np.clip(-cur2*.16, 0, 1)*.8
        w = np.clip(ss(.45, .9, edge)*wearK+ss(.62, .95, n1)*.5*wearK*ss(.1, .9, n4)+ss(.7, .95, n3)*.45*wearK, 0, 1)*s.wear*(s.M < .5)
        s.A += (hx(bare)*.9-s.A)*(w*.55)[..., None]; s.M += (.8-s.M)*w*.6; s.R += (.42-s.R)*w*.6
        g = np.clip(cav*1.0*grimeK+ss(.45, .95, n2)*.16*grimeK+.05*n4*grimeK, 0, .85); s.A += (hx(dirt)*.55-s.A)*(g*.62)[..., None]; s.R = np.clip(s.R+g*.25+(n2-.5)*.16+n4*.018, .12, 1); 
        s.A *= (1+.022*n4+.03*(n2-.5))[..., None]; ao = np.clip(1-cav*.75, 0, 1); s.ao = ao
        if weave: 
            u, v = s.X, s.Y; ww = np.sin(u*math.pi/3)*np.sin(v*math.pi/3); s.H = s.H+weave*ww
        s.H = s.H+.10*n3+.05*noise(s.h, s.w, .8, s.seed+9); s.bump = bump; s.A = np.clip(s.A, 0, 1); return s
def normal(H, k=1.): gx = (np.roll(H, -1, 1)-np.roll(H, 1, 1))*.5*k; gy = (np.roll(H, -1, 0)-np.roll(H, 1, 0))*.5*k; z = np.ones_like(H)*2.2; n = np.stack([-gx, gy, z], -1); return n/np.linalg.norm(n, axis=-1, keepdims=True)

# ---------------------------------------------------------------- interior cells
def int_cells():
    C = {}; t = '#2f3336'
    c = Cell(640, 832, '#efece4', .5, seed=1)  # wall panel: soft composite with recessed centre and quarter-turn fasteners
    d = c.rr(46, 60, 548, 520, 26); c.raise_(d, -3.2, 7); c.groove(c.rr(34, 48, 572, 544, 32), 1, 1.2); c.groove(c.rr(46, 640, 548, 146, 16), 1.5, 2); c.raise_(c.rr(52, 646, 536, 134, 12), 1.5, 4)
    c.boltrow(0, 0, 640, 832, 5, 6, 6, 18); c.louvre(400, 668, 160, 90, 7); c.fill(c.rr(80, 690, 130, 46, 4), '#dedacd'); c.text(90, 704, 'CS-14 LINER', 15, t, 'mono'); c.lines(90, 718, 100, 3); 
    for y in (170, 300, 430): c.groove(np.abs(c.Y-y)+np.maximum(np.abs(c.X-320)-250, 0), .8, .7)
    C['wallA'] = c.finish(.8, .75)
    c = Cell(640, 832, '#ece9e1', .5, seed=2)
    c.groove(np.where(c.Y < 416, c.rr(24, 24, 592, 380, 18), c.rr(24, 424, 592, 384, 18)), 1.6, 2.4); c.boltrow(24, 24, 592, 380, 4, 3, 6, 20); c.boltrow(24, 424, 592, 384, 4, 3, 6, 20)
    d = c.rr(110, 96, 300, 220, 16); c.raise_(d, 3, 5); c.groove(d, 1.5, 1.5); c.raise_(c.rr(210, 270, 100, 26, 12), -4, 5); c.fill(c.rr(216, 276, 88, 14, 7), '#2a2c2e'); c.fill(c.rr(128, 114, 90, 30, 3), '#0f5e63'); c.text(136, 129, 'ACCESS 3', 15, '#f0ede2', 'b'); c.lines(130, 160, 120, 4)
    for i in range(3): d = c.ci(500, 130+i*64, 20); c.raise_(-np.abs(d+4)+4, 2, 3); c.fill(c.ci(500, 130+i*64, 14), ['#2a2c2e', '#8a4a2c', '#2a2c2e'][i], .4, .4); c.raise_(c.ci(500, 130+i*64, 8), 2, 2)
    c.louvre(80, 520, 480, 190, 11); c.text(82, 748, 'CABIN RETURN  /  KEEP CLEAR', 17, t, 'b'); C['wallB'] = c.finish(.9, .85)
    c = Cell(768, 832, '#e9e5db', .5, seed=3)
    for i in range(2):
        for j in range(2): x, y = 20+i*372, 20+j*404; d = c.rr(x, y, 356, 388, 18); c.raise_(d, 2.5, 5); c.groove(d, 2, 3); c.raise_(c.rr(x+128, y+330, 100, 28, 12), -4, 5); c.fill(c.rr(x+134, y+336, 88, 16, 7), '#2a2c2e'); c.fill(c.rr(x+24, y+24, 110, 40, 3), '#d8d4c6'); c.text(x+34, y+44, f'S-{i+j*2+21}', 22, t, 'mono'); c.boltrow(x, y, 356, 388, 2, 2, 6, 16)
    C['wallC'] = c.finish(1, .8)
    c = Cell(512, 512, '#c9c8c3', .72, .1, seed=4)  # floor plate: raised lozenge grip
    m = c.rr(26, 26, 460, 460, 10) < 0; gx, gy = 23, 23; a = (np.floor(c.X/gx)+np.floor(c.Y/gy)) % 2; u = (c.X % gx)-gx/2; v = (c.Y % gy)-gy/2; e1 = np.hypot((u+v)*.707/8, (u-v)*.707/2.6); e2 = np.hypot((u-v)*.707/8, (u+v)*.707/2.6); e = np.where(a > 0, e1, e2); g = (1-ss(.7, 1.05, e))*m; c.H += 1.8*g; c.R -= .16*g; c.A *= (1+.10*g)[..., None]; c.groove(c.rr(22, 22, 468, 468, 12), 1.5, 1.6); c.boltrow(0, 0, 512, 512, 2, 2, 7, 24); C['floor'] = c.finish(1.5, 1.7, bare='#c0c0bd')
    c = Cell(512, 512, '#efece5', .8, seed=5)  # acoustic ceiling: perforated
    p = 13; u = (c.X % p)-p/2; v = (c.Y % p)-p/2; d = np.hypot(u, v)-2.6; m = c.rr(34, 34, 444, 444, 14) < 0; k = np.clip(.8-d, 0, 1)*m; c.H -= 3*k; c.A *= (1-.8*k)[..., None]; c.groove(c.rr(28, 28, 456, 456, 18), 1.2, 1.5); c.boltrow(0, 0, 512, 512, 2, 2, 6, 17); C['ceil'] = c.finish(.3, .4)
    c = Cell(512, 512, '#8f918f', .5, .7, seed=6)  # bar grating
    p = 26; u = c.X % p; v = c.Y % 64; bar = (np.abs(u-p/2) < 4.5) | (np.abs(v-32) < 5); fr = c.rr(10, 10, 492, 492, 4) > 0; b = gf((bar | fr).astype(np.float32), .7); c.H += 7*b; c.A *= (.05+.95*b)[..., None]; c.M *= b; c.R = .9-.42*b; C['grate'] = c.finish(1.2, 1., bare='#c9c9c6')
    # airlock control panel
    c = Cell(512, 512, '#34383b', .5, .1, seed=7); c.groove(c.rr(10, 10, 492, 492, 14), 1.4, 1.5); c.boltrow(0, 0, 512, 512, 3, 3, 6, 18)
    c.raise_(c.rr(46, 48, 214, 140, 8), -3, 3); c.fill(c.rr(52, 54, 202, 128, 6), '#0a1413', .15)
    for i in range(4):
        for j in range(3): x, y = 290+i*48, 60+j*44; d = c.rr(x, y, 36, 30, 5); c.raise_(d, 4, 4); c.fill(d, ['#c9c5ba', '#c9c5ba', '#0f5e63', '#b4502c'][(i*3+j*2+(i*j)) % 4], .45, 0.); c.fill(c.rr(x+8, y+12, 20, 3, 0), t)
    for i in range(3): x = 90+i*82; c.raise_(-np.abs(c.ci(x, 270, 27)+4)+4, 2, 2); d = c.ci(x, 270, 22); c.raise_(d, 7, 6); c.fill(d, '#1d1f21', .4); c.fill(c.rr(x-2, 250, 4, 18, 1), '#efe9d8'); c.text(x, 314, ['VENT', 'EQ', 'FILL'][i], 15, '#e9e5da', 'b', 'mm')
    d = c.ci(400, 268, 50); c.fill(d, '#d7c23a', .5); c.raise_(d, 2, 3); d = c.ci(400, 268, 35); c.raise_(d, 9, 9); c.fill(d, '#b32d1e', .35); c.text(400, 334, 'EMERGENCY REPRESS', 14, '#e9e5da', 'b', 'mm')
    for i in range(7): x = 52+i*62; c.raise_(c.rr(x, 372, 40, 60, 5), -3, 3); c.fill(c.rr(x+3, 375, 34, 54, 4), '#1a1c1e'); d = c.rr(x+13, 382+(i*7 % 3)*8, 14, 26, 4); c.raise_(d, 8, 4); c.fill(d, '#c9c9c4', .3, .8); c.text(x+20, 446, ['LP', 'HP', 'FAN', 'LT', 'HTR', 'COM', 'AUX'][i], 13, '#e9e5da', 'b', 'mm')
    c.text(52, 482, 'AIRLOCK  A', 18, '#d7e04a', 'x'); C['ctrl'] = c.finish(1., .6, bare='#8f9294')
    # equipment rack face (oxygenator)
    c = Cell(512, 704, '#dcd8cc', .5, .05, seed=8); c.groove(c.rr(8, 8, 496, 688, 10), 1.5, 2)
    ys = [16, 150, 320, 430, 560]; hs = [126, 162, 102, 122, 128]
    for k, (y, h) in enumerate(zip(ys, hs)):
        d = c.rr(18, y, 476, h, 6); c.raise_(d, 3, 3); c.groove(d, 1.2, 2); c.fill(d, ['#e2ddd0', '#33373a', '#e2ddd0', '#0f5e63', '#e2ddd0'][k]); c.boltrow(18, y, 476, h, 2, 2, 6, 14)
        for x in (44, 448): c.raise_(c.rr(x, y+26, 16, h-52, 8), 6, 5); c.fill(c.rr(x, y+26, 16, h-52, 8), '#a5a7a6', .35, .85)
    c.louvre(84, 40, 200, 76, 6); c.text(306, 62, 'OXY 2', 34, t, 'x'); c.lines(308, 88, 120, 4)
    for i in range(3): d = c.ci(130+i*90, 232, 34); c.raise_(-np.abs(d+3)+4, 4, 3); c.fill(d, '#efeadb', .3); [c.fill(c.rr(130+i*90+24*math.cos(a)-1.5, 232+24*math.sin(a)-1.5, 3, 3, 0), t) for a in np.linspace(2.4, 7, 11)]; c.fill(np.abs((c.X-130-i*90)*.6-(c.Y-232)*.8)+np.maximum(np.abs((c.X-130-i*90)*.8+(c.Y-232)*.6+10)-14, 0)-1, '#b32d1e'); c.text(130+i*90, 282, ['kPa', 'C', 'g/h'][i], 14, '#e9e5da', 'b', 'mm')
    for i in range(4): c.fill(c.ci(410, 200+i*24, 6), ['#3f8f66', '#3f8f66', '#8a7430', '#5b5e60'][i], .3)
    for i in range(6): d = c.rr(90+i*56, 348, 40, 46, 4); c.raise_(d, 3, 3); c.fill(d, '#c5bfb2'); c.fill(c.rr(100+i*56, 366, 20, 3, 0), t)
    c.text(90, 470, 'CELL STACK', 28, '#efeadb', 'x'); c.text(90, 502, 'HOT  DO NOT OPEN UNDER LOAD', 15, '#d7e04a', 'b'); c.lines(90, 520, 200, 2, '#c9d9d6'); c.louvre(84, 586, 344, 76, 6); C['rackA'] = c.finish(1.1, .8)
    # battery modules
    c = Cell(512, 704, '#4a4e51', .55, .2, seed=9)
    for k in range(6): y = 14+k*114; d = c.rr(16, y, 480, 104, 6); c.raise_(d, 4, 3); c.groove(d, 1.5, 2.5); c.fill(d, '#5a5f62' if k != 3 else '#0f5e63'); [(c.raise_(c.rr(x, y+22, 14, 60, 7), 7, 5), c.fill(c.rr(x, y+22, 14, 60, 7), '#a5a7a6', .35, .85)) for x in (40, 458)]; c.louvre(76, y+20, 150, 62, 5); c.text(250, y+34, f'CELL {k+1}', 24, '#ece7da', 'x'); c.lines(250, y+54, 90, 3, '#c9c5ba'); c.fill(c.rr(362, y+22, 62, 24, 3), '#111315', .2); c.fill(c.rr(362, y+62, 62, 18, 3), '#d7a52f'); c.text(393, y+71, '48V', 14, t, 'x', 'mm'); c.boltrow(16, y, 480, 104, 2, 2, 5, 11)
    C['rackB'] = c.finish(1.3, .7)
    c = Cell(384, 704, '#d9d6cb', .5, .05, seed=10); d = c.rr(12, 12, 360, 680, 14); c.raise_(d, 2, 4); c.groove(d, 1.5, 2.5); c.raise_(c.rr(44, 60, 296, 260, 12), 1.6, 6); c.raise_(c.rr(44, 356, 296, 290, 12), 1.6, 6); c.louvre(110, 84, 164, 50, 5); c.louvre(110, 580, 164, 46, 5); c.fill(c.rr(96, 172, 192, 60, 3), '#efeadb'); c.text(192, 202, 'SUIT  STORES', 24, t, 'x', 'mm'); c.lines(100, 244, 130, 3)
    for y in (90, 610): c.raise_(c.rr(6, y, 14, 60, 4), 4, 3)
    C['locker'] = c.finish(1.4, .9)
    c = Cell(384, 704, '#d9d6cb', .5, seed=12); [(c.raise_(c.rr(12, 12+k*138, 360, 128, 8), 3, 4), c.groove(c.rr(12, 12+k*138, 360, 128, 8), 1.5, 2.5), c.fill(c.rr(140, 60+k*138, 104, 16, 8), '#2a2c2e'), c.fill(c.rr(30, 30+k*138, 60, 26, 2), '#efeadb')) for k in range(5)]; C['drawers'] = c.finish(1, .9)
    c = Cell(256, 96, '#1c1e20', .6, seed=13)
    for j in range(5):
        x = 6
        for k in ([1]*14+[1.6] if j == 0 else [1.4]+[1]*12+[1.4] if j < 3 else [1.8]+[1]*11+[1.6] if j == 3 else [1.3, 1.3, 1.3, 6, 1.3, 1.3, 1.3]): w_ = 15.6*k; d = c.rr(x, 5+j*17.4, w_-2.4, 14.6, 2.5); c.raise_(d, 3, 2.4); c.fill(d, '#3a3d40' if k < 5 else '#46494c', .55); (k == 1) and c.fill(c.rr(x+4, 9+j*17.4, 4, 5, 0), '#c9c9c4', a=.7); x += w_
    C['keyb'] = c.finish(.5, .4)
    c = Cell(256, 128, '#d8d5cb', .55, seed=14); c.louvre(14, 12, 228, 104, 8); C['vent'] = c.finish(.8, .9)
    c = Cell(256, 160, '#4a4e51', .5, .3, seed=15); [(c.raise_(c.ci(44+i*56, 50+j*60, 20), 4, 3), c.fill(c.ci(44+i*56, 50+j*60, 13), '#141516', .5), c.bolts([(44+i*56+15*math.cos(a), 50+j*60+15*math.sin(a)) for a in (0, 2.1, 4.2)], 2)) for i in range(4) for j in range(2)]; C['conn'] = c.finish(1, .6)
    c = Cell(256, 320, '#dcd8cd', .6, seed=16); p = 21.33; u = (c.X % p)-p/2; v = (c.Y % p)-p/2; k = np.clip(3.4-np.hypot(u, v), 0, 1); c.H -= 3*k; c.A *= (1-.88*k)[..., None]; C['peg'] = c.finish(.8, .8)
    return C
# ---------------------------------------------------------------- exterior cells
def ext_cells():
    C = {}; t = '#33373a'
    def comp(seed, w=1024, h=608): c = Cell(w, h, '#e9e4d8', .58, seed=seed); return c
    c = comp(21); d = c.rr(16, 16, 992, 576, 20); c.raise_(d, 1.6, 6); c.boltrow(0, 0, 1024, 608, 11, 7, 6.5, 26); c.groove(np.abs(c.X-660)+np.maximum(np.abs(c.Y-304)-262, 0), 1.2, 1.4); c.groove(c.rr(700, 80, 260, 170, 14), 1.6, 2); c.boltrow(700, 80, 260, 170, 3, 3, 5, 14); c.fill(c.rr(720, 106, 70, 30, 2), '#0f5e63'); c.text(728, 121, 'F-07', 18, '#ece7da', 'mono'); c.lines(722, 150, 120, 3); c.raise_(c.rr(90, 430, 250, 90, 10), 2.2, 6); c.groove(c.rr(90, 430, 250, 90, 10), 1.2, 1.5); c.text(110, 474, 'LIFT HERE', 22, t, 'b')
    for x in (60, 560): c.raise_(c.rr(x, 286, 60, 36, 10), -5, 6); c.fill(c.rr(x+8, 294, 44, 20, 6), '#2b2d30')
    C['panA'] = c.finish(1.1, .9, weave=.10, bare='#4b4d4f')
    c = comp(22); d = c.rr(16, 16, 992, 576, 20); c.raise_(d, 1.6, 6); c.boltrow(0, 0, 1024, 608, 11, 7, 6.5, 26); c.groove(np.abs(c.Y-380)+np.maximum(np.abs(c.X-512)-470, 0), 1.2, 1.4); d = c.rr(90, 80, 330, 250, 26); c.raise_(d, 3, 6); c.groove(d, 2.2, 3); c.boltrow(90, 80, 330, 250, 5, 4, 5.5, 18); c.text(255, 190, 'SERVICE', 34, t, 'x', 'mm'); c.text(255, 222, 'POWER ISOLATED BEFORE OPENING', 13, t, 'b', 'mm'); c.louvre(560, 110, 360, 190, 10); c.fill(c.rr(560, 440, 210, 76, 4), '#d9d3c4'); c.lines(576, 456, 150, 6); 
    for i in range(3): d = c.ci(830+i*52, 478, 18); c.raise_(d, 4, 4); c.fill(c.ci(830+i*52, 478, 11), '#26282a', .5); c.bolts([(830+i*52+14*math.cos(a), 478+14*math.sin(a)) for a in (0, 1.57, 3.14, 4.71)], 2)
    C['panB'] = c.finish(1.1, .9, weave=.10, bare='#4b4d4f')
    c = comp(23, 1024, 288); c.raise_(c.rr(12, 12, 1000, 264, 14), 1.6, 5); c.boltrow(0, 0, 1024, 288, 11, 3, 6, 22)
    for i in range(6): d = c.rr(60+i*156, 70, 124, 150, 20); c.raise_(d, -3.5, 8)
    C['skirt'] = c.finish(1.3, 1.1, weave=.1, bare='#4b4d4f')
    c = Cell(512, 288, '#b9b9b5', .6, .3, seed=24); c.louvre(16, 16, 480, 256, 11, depth=7); c.boltrow(0, 0, 512, 288, 5, 3, 5, 8); C['louvre'] = c.finish(1.2, 1.1)
    c = comp(25, 512, 512); d = c.ci(256, 256, 236); c.raise_(d, 4, 7); c.groove(d, 2.5, 3); c.raise_(-np.abs(c.ci(256, 256, 170))+14, 3, 4); c.bolts([(256+212*math.cos(a), 256+212*math.sin(a)) for a in np.linspace(0, 6.283, 17)[:-1]], 7); C['hatch'] = c.finish(1.2, 1)
    c = comp(26, 1024, 640); c.raise_(c.rr(10, 10, 1004, 620, 10), 1.4, 5); c.boltrow(0, 0, 1024, 640, 9, 9, 6, 20)
    for y in (220, 430): c.groove(np.abs(c.Y-y)+np.maximum(np.abs(c.X-512)-480, 0), 1.4, 1.6); c.bolts([(60+i*113, y+s*13) for i in range(9) for s in (-1, 1)], 4)
    C['roof'] = c.finish(1.2, 1.2, weave=.1, bare='#4b4d4f')
    c = Cell(512, 512, '#dedfdc', .32, .35, seed=27); u = (c.X % 32)/32; c.H += 6*np.exp(-((u-.5)/.12)**2); c.A *= (.72+.28*ss(.0, .3, np.abs(u-.5)*2))[..., None]*1; c.groove(np.abs(c.Y-256), 3, 3); c.groove(c.rr(8, 8, 496, 496, 6), 2, 3); c.boltrow(0, 0, 512, 512, 5, 5, 6, 14); C['radiator'] = c.finish(.7, .7)
    c = Cell(512, 512, '#a3a29c', .7, .4, seed=28); p = 40; u = (c.X % p)-p/2; v = ((c.Y+(np.floor(c.X/p) % 2)*p/2) % p)-p/2; d = np.hypot(u, v)-11; k = 1-ss(-3, 1, d); hole = 1-ss(-2, 0, d+6); m = c.rr(20, 20, 472, 472, 8) < 0; c.H += (5*k-9*hole)*m; c.A *= (1-.85*hole*m)[..., None]; c.R -= .15*k*m; c.boltrow(0, 0, 512, 512, 3, 3, 7, 12); C['ramp'] = c.finish(1.8, 1.6, bare='#c4c4c0')
    c = Cell(768, 512, '#dcd7ca', .5, .05, seed=29); c.raise_(c.rr(10, 10, 748, 492, 14), 2, 4); d = c.rr(40, 40, 320, 430, 14); c.raise_(d, 3, 4); c.groove(d, 2, 3); c.boltrow(40, 40, 320, 430, 3, 5, 6, 16); c.louvre(80, 260, 240, 160, 8); c.fill(c.rr(80, 90, 240, 100, 4), '#d7a52f'); c.text(200, 126, 'HIGH VOLTAGE', 28, t, 'x', 'mm'); c.text(200, 160, 'isolate at panel 2', 18, t, 'm', 'mm')
    for i in range(3):
        for j in range(2): x, y = 440+i*104, 110+j*120; d = c.ci(x, y, 40); c.raise_(d, 5, 5); c.fill(d, '#3a3d40', .45, .4); c.fill(c.ci(x, y, 26), '#141516'); c.bolts([(x+33*math.cos(a), y+33*math.sin(a)) for a in np.linspace(0, 6.28, 7)[:-1]], 3)
    c.louvre(400, 330, 320, 130, 8); C['equipA'] = c.finish(1.2, 1)
    c = Cell(768, 512, '#dcd7ca', .5, .05, seed=30); c.raise_(c.rr(10, 10, 748, 492, 14), 2, 4); d = c.rr(36, 36, 696, 200, 12); c.raise_(d, 3, 4); c.groove(d, 2, 3); c.boltrow(36, 36, 696, 200, 7, 3, 6, 16); d = c.rr(36, 262, 420, 214, 12); c.raise_(d, 3, 4); c.groove(d, 2, 3); c.boltrow(36, 262, 420, 214, 4, 3, 6, 16); c.text(80, 110, 'THERMAL LOOP B', 40, t, 'x'); c.lines(82, 146, 260, 5, gap=9, th=3); c.raise_(c.rr(560, 86, 130, 100, 10), -4, 4); c.fill(c.rr(568, 94, 114, 84, 8), '#101a1a', .15); c.louvre(76, 300, 340, 140, 8); 
    for i in range(2): d = c.ci(530+i*120, 370, 48); c.raise_(-np.abs(d+6)+7, 6, 4); c.fill(d, '#4a4d50', .4, .6); c.raise_(c.rr(530+i*120-8, 330, 16, 80, 6), 7, 5); c.fill(c.rr(530+i*120-8, 330, 16, 80, 6), '#b4502c', .5)
    C['equipB'] = c.finish(1.2, 1)
    c = Cell(512, 416, '#d9d9d4', .4, .1, seed=31); C['tank'] = c.finish(1, 1); c = Cell(512, 128, '#cfccc2', .5, .1, seed=32); c.boltrow(0, 0, 512, 128, 9, 2, 6, 18); C['trim'] = c.finish(1.2, 1); return C

def atlas(cells, layout, name, bumpk=1.1):
    A = np.ones((SIZE, SIZE, 3), np.float32)*.5; N = np.zeros((SIZE, SIZE, 3), np.float32); N[..., 2] = 1; M = np.zeros((SIZE, SIZE, 3), np.float32); M[..., 0] = 1; M[..., 1] = .6
    for k, (x, y, w, h) in layout.items():
        c = cells.get(k)
        if c is None: continue
        assert (c.w, c.h) == (w, h), k; s = np.s_[y:y+h, x:x+w]; A[s] = c.A; N[s] = normal(c.H, bumpk); M[s] = np.stack([c.ao, c.R, np.clip(c.M, 0, 1)], -1)
    sv(A, name+'_c', 82); sv(N*.5+.5, name+'_n', 88); sv(M, name+'_m', 80)
def sv(a, name, q=85, **k): 
    im = Image.fromarray(np.clip(np.round(a*255), 0, 255).astype(np.uint8)); im.save(OUT+f'station_{name}.webp', quality=q, method=6, **k); print(name, im.size, os.path.getsize(OUT+f'station_{name}.webp')//1024, 'KB')

def emblem(sz, ink=(233, 228, 214), acc=(15, 94, 99)):
    """stacked stones under a low sun, inside a ring"""
    k = 4; S = sz*k; im = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(im); c = S/2; d.ellipse([S*.03]*2+[S*.97]*2, fill=acc+(255,)); d.ellipse([S*.065]*2+[S*.935]*2, outline=ink+(255,), width=int(S*.012))
    d.ellipse([c-S*.17, S*.13, c+S*.17, S*.47], fill=(215, 224, 74, 255)); 
    for y, w, h, dx in ((.70, .52, .15, 0), (.575, .38, .12, .02), (.475, .27, .095, -.015), (.395, .165, .075, .01), (.335, .09, .055, 0)): d.rounded_rectangle([c+dx*S-w*S/2, y*S-h*S/2, c+dx*S+w*S/2, y*S+h*S/2], radius=h*S*.46, fill=ink+(255,), outline=acc+(255,), width=int(S*.012))
    d.line([S*.16, S*.785, S*.84, S*.785], fill=ink+(255,), width=int(S*.014)); f = ImageFont.truetype(FN['x'], int(S*.075)); d.text((c, S*.845), 'CAIRN', font=f, fill=ink+(255,), anchor='mm'); return im.resize((sz, sz), Image.LANCZOS)
def decals():
    W, H = DEC_W, DEC_H; im = Image.new('RGBA', (W, H), (120, 110, 100, 0)); F = lambda f, s: ImageFont.truetype(FN[f], s); ink = (43, 45, 48, 255); teal = (15, 94, 99, 255); bone = (233, 228, 214, 255)
    def cell(n, bg=None): x, y, w, h = DEC[n]; c = Image.new('RGBA', (w, h), bg or (60, 60, 60, 0)); return c, ImageDraw.Draw(c), w, h
    def put(n, c, wear=.0, seed=0):
        x, y, w, h = DEC[n]; a = np.asarray(c, np.float32).copy()
        if wear: s_ = tilescan('spk', h, w, 1.6, seed*37, seed*91); g_ = tilescan('grime', h, w, 1.2, seed*51, seed*13); a[..., 3] *= 1-np.clip(ss(.45, .8, s_)*1.2+ss(.62, .95, g_)*.8, 0, 1)*wear
        im.paste(Image.fromarray(a.astype(np.uint8)), (x, y))
    c, d, w, h = cell('cairn'); f = F('x', 215); tr = 24; x = 8
    for ch in 'CAIRN': d.text((x, h/2+2), ch, font=f, fill=teal, anchor='lm'); x += d.textlength(ch, font=f)+tr
    for bx in (.33, .66): d.rectangle([w*bx-3, 0, w*bx+3, h], fill=(0, 0, 0, 0))   # stencil bridges
    d.rectangle([0, h*.49, w, h*.515], fill=(0, 0, 0, 0)); put('cairn', c, .75, 1); put('emblem', emblem(300), .55, 2)
    c, d, w, h = cell('hazard', (32, 34, 36, 255)); [d.polygon([(x, h), (x+34, h), (x+34+h, 0), (x+h, 0)], fill=(202, 178, 52, 255)) for x in range(-128, w+64, 68)]; put('hazard', c, .8, 3)
    c, d, w, h = cell('arrow'); d.polygon([(64, 8), (120, 70), (84, 70), (84, 120), (44, 120), (44, 70), (8, 70)], fill=bone); put('arrow', c, .6, 4)
    for i in (1, 2, 3): c, d, w, h = cell(f'n0{i}'); d.text((64, 66), f'0{i}', font=F('x', 96), fill=ink, anchor='mm'); put(f'n0{i}', c, .7, 4+i)
    c, d, w, h = cell('airlock'); d.rounded_rectangle([2, 2, w-2, h-2], 10, fill=teal); d.text((w/2, h/2), 'AIRLOCK A', font=F('x', 50), fill=bone, anchor='mm'); put('airlock', c, .5, 9)
    for n, a, b in (('warn1', 'PRESSURE', 'check seal before cycling'), ('warn2', 'HOT SURFACE', '900 C inside. Not a metaphor.')): c, d, w, h = cell(n, (206, 178, 50, 255)); d.rectangle([6, 6, w-6, h-6], outline=ink, width=4); d.polygon([(44, 26), (74, 84), (14, 84)], outline=ink, width=6); d.text((44, 66), '!', font=F('x', 40), fill=ink, anchor='mm'); d.text((86, 44), a, font=F('x', 21), fill=ink, anchor='lm'); d.text((88, 74), b, font=F('m', 11), fill=ink, anchor='lm'); put(n, c, .5, 12)
    for n, tx, bg in (('o2', 'O2', teal), ('h2o', 'H2O', (40, 92, 124, 255)), ('pwr', 'POWER', (180, 80, 44, 255)), ('gh', 'GREENS', (74, 104, 58, 255))): c, d, w, h = cell(n); d.rounded_rectangle([2, 2, w-2, h-2], 8, fill=bg); d.text((w/2, h/2), tx, font=F('x', 42 if len(tx) < 5 else 34), fill=bone, anchor='mm'); put(n, c, .5, 15)
    # scorch, punctures, streaks: painted as rgba noise
    def soft(n, fn): x, y, w, h = DEC[n]; X, Y = np.meshgrid((np.arange(w)+.5)/w*2-1, (np.arange(h)+.5)/h*2-1); a = fn(X, Y, w, h); im.paste(Image.fromarray(np.clip(a*255, 0, 255).astype(np.uint8)), (x, y))
    def scorch(seed):
        def f(X, Y, w, h): r = np.hypot(X, Y); th = np.arctan2(Y, X); n = noise(h, w, 1.5, seed); k = np.random.default_rng(seed); ray = sum(np.cos(th*q+k.uniform(0, 6))*k.uniform(.3, 1) for q in (3, 5, 8, 13, 21))/3; a = np.clip(1.05-r*(1.25-.38*ray)-.10*n, 0, 1)**1.5*.92*(1-ss(.8, 1, r)); c = np.stack([.10+.18*r, .085+.12*r, .075+.08*r], -1); return np.dstack([c, a])
        return f
    def punct(seed):
        def f(X, Y, w, h):
            r = np.hypot(X, Y); th = np.arctan2(Y, X); k = np.random.default_rng(seed); rr_ = .34*(1+.22*sum(np.cos(th*q+k.uniform(0, 6))*k.uniform(.2, .7) for q in (2, 3, 5, 7))); hole = 1-ss(rr_-.03, rr_+.02, r); lip = np.exp(-((r-rr_-.09)/.07)**2); li = .5+.5*np.cos(th+2.2); c = np.stack([lip*(.35+.5*li)+.03]*3, -1)*np.array([1, .97, .92]); a = np.clip(hole+lip*.95+np.exp(-((r-rr_-.25)/.2)**2)*.5, 0, 1)*(1-ss(.85, 1, r)); return np.dstack([c*(1-hole)[..., None], a])
        return f
    def streak(seed):
        def f(X, Y, w, h):
            k = np.random.default_rng(seed); a = np.zeros((h, w)); v = (Y+1)/2
            for _ in range(26): x0 = k.uniform(-.85, .85); L = k.uniform(.2, .95); ww = k.uniform(.008, .05); y0 = k.uniform(0, .25); xx = X-x0-.012*np.sin(v*9+x0*9); a += k.uniform(.15, .5)*np.exp(-(xx/ww/(1+v))**2)*ss(y0, y0+.03, v)*(1-ss(y0+L*.4, y0+L, v))
            a *= .55+.45*tilescan('drip', h, w, 2.4, seed*99, 0); a = np.clip(a, 0, .72)*(1-ss(.9, 1, np.abs(X))); return np.dstack([np.ones((h, w, 1))*np.array([.47, .30, .19]), a])
        return f
    soft('scorchA', scorch(3)); soft('scorchB', scorch(8)); soft('punct', punct(4)); soft('punct2', punct(7)); soft('streakA', streak(5)); soft('streakB', streak(9))
    c, d, w, h = cell('tape', (196, 194, 184, 255)); put('tape', c, .3, 3); soft('scuff', lambda X, Y, w, h: np.dstack([np.ones((h, w, 1))*np.array([.12, .11, .10]), ss(.5, .9, tilescan('scr', h, w, 1.5))*.6]))
    # personal prints. photo1/3 crop real rover panoramas (public domain); photo2 is a painted coast
    P = '/tmp/claude-0/s/263135059510/scratchpad/refs/'
    def pho(n, src): c, d, w, h = cell(n, (238, 234, 222, 255)); c.paste(src.resize((w-20, h-34), Image.LANCZOS), (10, 10)); put(n, c)
    try: p = Image.open(P+'PIA16051_s.jpg').convert('RGB'); pho('photo1', p.crop((735, 2, 880, 98))); pho('photo3', p.crop((1450, 2, 1590, 95)))
    except Exception as e: print('photo', e)
    x, y, w, h = DEC['photo2']; X, Y = np.meshgrid(np.linspace(0, 1, 172), np.linspace(0, 1, 222)); n_ = noise(222, 172, 1.7, 3); sky = np.stack([.95-.55*(1-Y*1.6).clip(0, 1), .72-.28*(1-Y*1.6).clip(0, 1), .55+.05*Y], -1); hill = Y > .50+.09*np.sin(X*5+1)+.03*np.sin(X*17); sea = Y > .62; sky[hill] = [.18, .26, .28]; sky[sea] = (np.stack([.20+.35*np.exp(-((X-.6)/.12)**2), .30+.25*np.exp(-((X-.6)/.12)**2), .36+.05*X], -1)+.05*np.sin(Y*190+n_*2)[..., None])[sea]; sky[Y > .86+.05*np.sin(X*9)] = [.36, .30, .20]; pho('photo2', Image.fromarray((np.clip(sky+n_[..., None]*.012, 0, 1)*255).astype(np.uint8)))
    c, d, w, h = cell('map', (214, 196, 160, 255)); a = noise(h, w, 2.2, 5); lv = np.abs((a*3) % 1-.5) < .06; q = np.asarray(c).copy(); q[lv] = (140, 92, 60, 255); c = Image.fromarray(q); d = ImageDraw.Draw(c); d.line([(200, 160), (150, 130), (90, 60)], fill=(178, 45, 30, 255), width=4); d.text((205, 160), 'home', font=F('m', 18), fill=ink); put('map', c)
    c, d, w, h = cell('chart', (232, 228, 214, 255)); [d.arc([20, 20, w-20, h-20], a, a+4, fill=ink, width=14) for a in range(130, 410, 14)]; d.ellipse([w/2-12, h/2-12, w/2+12, h/2+12], fill=ink); d.line([w/2, h/2, w*.72, h*.34], fill=(178, 45, 30, 255), width=8); d.text((w/2, h*.72), 'MPa', font=F('b', 26), fill=ink, anchor='mm'); put('chart', c)
    c, d, w, h = cell('chess', (92, 60, 36, 255)); [d.rectangle([8+i*30, 8+j*30, 37+i*30, 37+j*30], fill=(222, 200, 158, 255) if (i+j) % 2 == 0 else (110, 70, 42, 255)) for i in range(8) for j in range(8)]; put('chess', c, .0)
    c, d, w, h = cell('notes', (226, 212, 120, 255)); [d.text((14, 18+i*30), s_, font=F('m', 21), fill=(50, 48, 60, 255)) for i, s_ in enumerate(('sort bolts', 'call home (ha)', 'water greens', 'glove liner', 'oil the door', 'stop talking'))]; d.line([(10, 32), (120, 30)], fill=(178, 45, 30, 255), width=3); put('notes', c)
    c, d, w, h = cell('label', (236, 232, 220, 255)); d.rectangle([4, 4, w-4, h-4], outline=ink, width=3); d.text((14, 28), 'CAIRN STORES', font=F('x', 22), fill=ink, anchor='lm'); [d.line([(14, 46+i*8), (130-i*20, 46+i*8)], fill=ink, width=3) for i in range(3)]; [d.rectangle([146+i*6, 44, 146+i*6+(1+(i*7) % 4), 70], fill=ink) for i in range(10)]; put('label', c, .4, 20)
    c, d, w, h = cell('label2', (236, 232, 220, 255)); [d.line([(10, 14+i*11), (w-14-(i*23) % 40, 14+i*11)], fill=(60, 60, 70, 255), width=3) for i in range(8)]; put('label2', c)
    c, d, w, h = cell('tally', (236, 232, 220, 255)); [d.line([(16+(i % 13)*18+(i//13)*0, 14+(i//13)*36), (16+(i % 13)*18-(12 if i % 5 == 4 else 0), 42+(i//13)*36)], fill=(40, 46, 80, 255), width=4) for i in range(39)]; put('tally', c)
    c, d, w, h = cell('stripe', teal); put('stripe', c, .7, 7); c, d, w, h = cell('stripe2', bone); put('stripe2', c, .7, 8)
    # bleed colour under transparent texels
    a = np.asarray(im, np.float32)/255; al = a[..., 3:]; rgb = a[..., :3]; acc, wt = rgb*al, al.copy(); out, ow = acc.copy(), wt.copy()
    for s_ in (2, 6, 16): out += np.dstack([gf(acc[..., i], s_) for i in range(3)])*1e-2; ow += gf(wt[..., 0], s_)[..., None]*1e-2
    b = np.where(al > .02, rgb, out/np.maximum(ow, 1e-6)); Image.fromarray((np.clip(np.dstack([b, al]), 0, 1)*255).astype(np.uint8)).save(OUT+'station_decals.webp', quality=88, method=6, alpha_quality=90, exact=True); print('decals', os.path.getsize(OUT+'station_decals.webp')//1024, 'KB')

def misc():
    # detail: R scratches+chips, G grime blotch, B fine value noise, tileable by construction of the scans
    s = 512; r = lambda n: np.asarray(Image.fromarray((scan(n)*255).astype(np.uint8)).resize((s, s), Image.LANCZOS), np.float32)/255; sc_ = np.clip(r('scr')*.9+r('spk')*.7, 0, 1); g = r('grime'); g = (g-g.min())/np.ptp(g); f = noise(s, s, .7, 5)*.16+.5; sv(np.dstack([sc_, g, np.clip(f, 0, 1)]), 'detail', 84)
    # fabric: canvas weave (tint via vertex colour)
    c = img('f022_Color.jpg', (512, 512), 'RGB').mean(-1); c = c/gf(c, 60, mode='wrap'); r_ = img('f022_Roughness.jpg', (512, 512)); n = img('f022_NormalGL.jpg', (512, 512), 'RGB'); sv(np.dstack([n[..., 0], n[..., 1], np.clip(c*.62, 0, 1)]), 'fabric_n', 86)
    # solar cells: 6 x 4 pseudo-square mono cells per leaf
    W, H = 768, 1024; c = Cell(W, H, '#0c1220', .16, .1, seed=40); nx, ny = 6, 8; pw, ph = W/nx, H/ny; u = (c.X % pw)-pw/2; v = (c.Y % ph)-ph/2; q = np.maximum(np.maximum(np.abs(u)-pw/2+3, np.abs(v)-ph/2+3), (np.abs(u)+np.abs(v)-(pw+ph)/2+16)*.8); cell = np.clip(.5-q, 0, 1); i_ = (np.floor(c.X/pw)*7+np.floor(c.Y/ph)*13).astype(int) % 11; tone = (.85+.30*np.random.default_rng(1).random(11))[i_]
    base = np.stack([.030*tone, .050*tone, .115*tone], -1); c.A = base**(1/1.6)*cell[..., None]+np.array([.62, .62, .60])*.55*(1-cell)[..., None]; fing = (np.abs((v % 5.2)-2.6) < .55)*cell; bus = np.zeros_like(u); 
    for k in (-.3, 0, .3): bus = np.maximum(bus, np.clip(2.2-np.abs(u-k*pw), 0, 1)*cell)
    c.A += (np.array([.30, .33, .40])-c.A)*(fing*.35)[..., None]; c.A += (np.array([.72, .73, .74])-c.A)*(bus*.85)[..., None]; c.R[:] = .16; c.R += .2*(1-cell)+.2*bus; c.M[:] = 0; c.M += .7*bus; g = tilescan('grime', H, W, 1.); c.R += .12*g; sv(np.clip(c.A, 0, 1), 'solar_c', 86); print('solar')
    # leaves
    S = 512; im = np.zeros((S, S, 4), np.float32); im[..., :3] = [.42, .52, .22]; h = S//2; X, Y = np.meshgrid((np.arange(h)+.5)/h, (np.arange(h)+.5)/h*2-1)
    for k in range(4):
        wd = [.86*np.sin(np.clip(X, 0, 1)**.62*np.pi)**.5, .84*np.sin(X**.62*np.pi)**.72*(1-.25*X), .80*np.sin(X**.72*np.pi)**.9, .8*np.sin(X**.8*np.pi)**.6][k]
        fr = [.10*np.sin(X*70+3*np.sin(X*23))+.05*np.sin(X*151), .012*np.sin(X*90), .02*np.sin(X*60), 0][k]; a = 1-ss(-.03, .01, np.abs(Y)-wd*(1+fr)*.94); stem = (np.abs(Y) < .035*(1.3-X)) & (X < .2); a = np.maximum(a, stem)
        vein = np.exp(-(Y/(.03*(1.4-X)))**2); 
        for q in np.linspace(.08, .85, 9): vein = np.maximum(vein, .75*np.exp(-((X-q-np.abs(Y)*.33)/.010)**2)*(np.abs(Y) < wd))
        n = noise(h, h, 1.4, 50+k); lum = .70+.22*vein+.05*n-.12*np.abs(Y); rgb = lum[..., None]*np.array([1., 1., 1.]); 
        if k == 2: rgb = rgb*(np.array([1, .8, .85])*(.6+.4*vein[..., None]))
        yy, xx = (k//2)*h, (k % 2)*h; im[yy:yy+h, xx:xx+h, :3] = np.clip(rgb, 0, 1); im[yy:yy+h, xx:xx+h, 3] = np.clip(a, 0, 1)
    # solid spots for stems
    for (px, py) in ((.25, .75), (.75, .75), (.75, .25), (.25, .25)): pass
    Image.fromarray((np.clip(im, 0, 1)*255).astype(np.uint8)).save(OUT+'station_leaf.webp', quality=88, method=6, exact=True); print('leaf', os.path.getsize(OUT+'station_leaf.webp')//1024)
if __name__ == '__main__':
    w = sys.argv[1:] or ['int', 'ext', 'decals', 'misc']
    if 'int' in w: atlas(int_cells(), INT, 'int')
    if 'ext' in w: atlas(ext_cells(), EXT, 'ext')
    if 'decals' in w: decals()
    if 'misc' in w: misc()
