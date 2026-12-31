"""Heron suit texturing: composes baseColor / ORM / normal per texel from baked rest-pose positions.  python3 astronaut_tex.py <workdir>"""
import sys, os, pickle, math, time
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from numba import njit, prange
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import astronaut_sdf as S
W = sys.argv[1] if len(sys.argv) > 1 else '.'
FNT = '/usr/share/fonts/opentype/inter/InterDisplay-%s.otf'
c8 = lambda *a: np.array(a, 'f4') / 255
BONE, CLOTH, GREY = c8(214, 207, 193), c8(203, 194, 176), c8(150, 143, 130)
GRAPH, RUB, TEAL, TEALC, LIME, METAL, DUST = c8(50, 52, 55), c8(39, 39, 40), c8(18, 92, 97), c8(24, 88, 92), c8(203, 214, 70), c8(152, 150, 146), c8(143, 101, 73)

@njit(fastmath=True, cache=True)
def _h(i, j, k):
    n = (i * 374761393 + j * 668265263 + k * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535.
@njit(fastmath=True, cache=True)
def vn(x, y, z):
    i, j, k = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - i, y - j, z - k; fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz); i, j, k = int(i), int(j), int(k); r = 0.
    for a in range(2):
        for b in range(2):
            for c in range(2): r += _h(i + a, j + b, k + c) * (fx if a else 1 - fx) * (fy if b else 1 - fy) * (fz if c else 1 - fz)
    return r
@njit(parallel=True, fastmath=True, cache=True)
def fbm(P, sx, sy, sz, oc, seed):
    out = np.empty(len(P), np.float32)
    for n in prange(len(P)):
        a, s, f, t = .5, 0., 1., 0.
        for o in range(oc): s += a * vn(P[n, 0] * sx * f + seed, P[n, 1] * sy * f + seed * 1.7, P[n, 2] * sz * f - seed); t += a; a *= .5; f *= 2.03
        out[n] = s / t
    return out
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def aa(d, e): return np.clip(.5 - d / e, 0, 1)            # filled where d<0, one-texel antialias
@njit(parallel=True, fastmath=True, cache=True)
def _map(fid, P, out):
    for i in prange(len(P)):
        x, y, z = P[i]; ax = abs(x)
        if fid == 0: out[i] = S.pack_outline(x, z, 0.)
        elif fid == 1: out[i] = S.pack_y(x, z)
        elif fid == 2: out[i] = S.sd_lamp(ax, y, z)
        elif fid == 3: out[i] = S.sd_bubble(x, y, z)
        elif fid == 4: out[i] = S.boot_plan(x, y)
        elif fid == 5: out[i] = S.hut_shell(x, y, z)
        elif fid == 7: out[i] = S.boot_strap(x, y, z, 0)
        elif fid == 8: out[i] = S.boot_strap(x, y, z, 1)
        elif fid == 9: out[i] = S.boot_toecap(x, y, z)
        elif fid == 10: out[i] = z - S.boot_lift(y)
        elif fid == 11: out[i] = S.boot_shell(x, y, z)
        elif fid == 12: out[i] = S.sd_glove_plate(x, y, z)
        elif fid == 6:                # glove: distance to nearest finger axis end (tip coverage)
            best = 9.
            for f in range(5):
                a = S.F0[f, 3] if f < 4 else S.TH[3]; b = S.F0[f, 2] if f < 4 else S.TH[2]; t = (x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]) + (z - a[2]) * (b[2] - a[2]); L = math.sqrt((a[0] - b[0])**2 + (a[1] - b[1])**2 + (a[2] - b[2])**2)
                d = math.sqrt((x - a[0])**2 + (y - a[1])**2 + (z - a[2])**2)
                if d < .045: best = min(best, t / L)
            out[i] = best
def smap(fid, P): o = np.empty(len(P)); _map(fid, P.astype(float), o); return o
def rb(x, y, hx, hy, r): qx, qy = np.abs(x) - hx + r, np.abs(y) - hy + r; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

# ------------------------------------------------------------------ artwork (all original)
def text(s, w, h, size, face='Bold', track=0, fill=255, y=None):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); f = ImageFont.truetype(FNT % face, size); W0 = sum(d.textlength(c, font=f) + track for c in s) - track; x = (w - W0) / 2
    for c in s: d.text((x, h / 2 if y is None else y), c, font=f, fill=fill, anchor='lm'); x += d.textlength(c, font=f) + track
    return np.asarray(im, 'f4') / 255
def patch(R=512):
    """Cairn Station crew patch: three stacked stones under a small moon."""
    q = R / 512; im = Image.new('RGB', (R, R), (0, 0, 0)); d = ImageDraw.Draw(im); e = lambda cx, cy, a, b, c: d.ellipse([(cx - a) * q, (cy - b) * q, (cx + a) * q, (cy + b) * q], fill=c)
    e(256, 256, 252, 252, (214, 203, 176)); e(256, 256, 238, 238, (16, 78, 82)); e(256, 256, 186, 186, (204, 160, 112))
    d.pieslice([70 * q, 70 * q, 442 * q, 442 * q], 14, 166, fill=(142, 78, 48))
    def stone(cx, cy, a, b, rot, c, hl):
        t = np.linspace(0, 2 * np.pi, 80); r = 1 / (np.abs(np.cos(t))**2.7 + np.abs(np.sin(t))**2.7)**(1 / 2.7); x, y = a * r * np.cos(t), b * r * np.sin(t); cs, sn = math.cos(rot), math.sin(rot)
        d.polygon([((cx + X * cs - Y * sn) * q, (cy + X * sn + Y * cs) * q) for X, Y in zip(x, y)], fill=c)
        d.line([((cx + X * cs - Y * sn) * q, (cy + X * sn + Y * cs) * q) for X, Y in zip(x[42:72] * .8, y[42:72] * .72)], fill=hl, width=int(7 * q))
    stone(258, 330, 108, 40, -.03, (52, 54, 58), (96, 98, 100)); stone(248, 256, 78, 33, .06, (222, 212, 190), (246, 240, 226)); stone(262, 194, 48, 27, -.08, (112, 116, 118), (160, 162, 160))
    e(346, 142, 12, 12, (222, 226, 96)); f = ImageFont.truetype(FNT % 'Bold', int(45 * q))
    A = Image.new('RGBA', (R, R), (0, 0, 0, 0))
    for s, a0, sg, rr in (('CAIRN STATION', -90, 1, 211), ('JEZERO', 90, -1, 211)):
        for i, c in enumerate(s):
            an = a0 + sg * (i - (len(s) - 1) / 2) * 13.2; g = Image.new('RGBA', (R, R), (0, 0, 0, 0)); dd = ImageDraw.Draw(g); dd.text((R / 2, R / 2 - rr * q * (1 if sg > 0 else -1)), c, font=f, fill=(222, 212, 186, 255), anchor='mm')
            A.alpha_composite(g.rotate(-(an + 90) if sg > 0 else -(an - 90), center=(R / 2, R / 2), resample=Image.BICUBIC))
    im.paste(A, (0, 0), A); a = np.asarray(im, 'f4') / 255; y, x = np.mgrid[0:R, 0:R]; r = np.hypot(x - R / 2 + .5, y - R / 2 + .5); al = np.clip((252 * q - r), 0, 1); return np.dstack([a, al.astype('f4')])

class Atlas:
    def __init__(s, name):
        z = np.load(f'{W}/bake_{name}.npz'); s.z = z; s.name = name
        for k in ('yx', 'P', 'N', 'NH', 'PH', 'ST', 'PI', 'ao', 'cv', 'T', 'B', 'RU', 'RV'): setattr(s, k, z[k])
        s.R = int(z['res']); s.px = 1 / float(z['dens']); s.names = list(z['names']); n = len(s.P)
        s.col = np.tile(CLOTH, (n, 1)); s.rgh = np.full(n, .92, 'f4'); s.met = np.zeros(n, 'f4'); s.H = np.zeros(n, 'f4'); s.dust = np.zeros(n, 'f4'); s.wear = np.ones(n, 'f4')
        s.Pm = s.PH.copy()                                   # left/right folded copy
        s.f1 = fbm(s.PH, 9, 9, 9, 5, 3.1); s.f2 = fbm(s.PH, 38, 38, 38, 5, 7.7); s.f3 = fbm(s.PH, 170, 170, 170, 4, 1.3); s.grain = fbm(s.PH, 900, 900, 900, 2, 5.)
    def part(s, n): return np.where(s.PI == s.names.index(n))[0]
    def paint(s, m, a, col=None, rgh=None, met=None, H=None, dust=None):
        a = np.asarray(a, 'f4')
        if col is not None: s.col[m] += (np.asarray(col, 'f4') - s.col[m]) * a[:, None]
        if rgh is not None: s.rgh[m] += (rgh - s.rgh[m]) * a
        if met is not None: s.met[m] += (met - s.met[m]) * a
        if H is not None: s.H[m] += H * a
    def decal(s, m, img, c, up, nr, w, h, col=None, H=0., rgh=None, minn=.45, dep=.03):
        """project img (h,w) mask or (h,w,4) rgba centred at c."""
        up, nr = np.array(up, float), np.array(nr, float); nr /= np.linalg.norm(nr); up -= nr * (up @ nr); up /= np.linalg.norm(up); u = np.cross(up, nr)
        d = s.PH[m] - np.asarray(c); x, y, q = d @ u / w + .5, .5 - d @ up / h, d @ nr; k = (x > 0) & (x < 1) & (y > 0) & (y < 1) & (np.abs(q) < dep) & ((s.NH[m] @ nr) > minn); i = m[k]
        if not len(i): return i
        # prefilter to texel size
        sc = s.px / (w / img.shape[1]); im = cv2.GaussianBlur(img, (0, 0), max(sc * .42, .01)) if sc > 1 else img
        v = cv2.remap(im.astype('f4'), (x[k] * img.shape[1] - .5).astype('f4')[None], (y[k] * img.shape[0] - .5).astype('f4')[None], cv2.INTER_LINEAR)[0]
        if img.ndim == 3: s.paint(i, v[:, 3], v[:, :3] / np.maximum(v[:, 3:], 1e-3) if False else v[:, :3], rgh, 0., H)
        else: s.paint(i, v, col, rgh, None, H)
        return i
    def screws(s, m, pts, nr, r=.0034, ax=(0, 2)):
        P = s.PH[m]; ok = (s.NH[m] @ np.array(nr, float)) > .5
        for (a, b) in pts:
            dx, dy = P[:, ax[0]] - a, P[:, ax[1]] - b; d = np.hypot(dx, dy); k = (d < r * 2.2) & ok; i = m[k]
            if not len(i): continue
            d, dx, dy = d[k], dx[k], dy[k]; an = hash((round(a, 4), round(b, 4))) % 7; c, q = math.cos(an), math.sin(an); X, Y = dx * c + dy * q, -dx * q + dy * c
            s.paint(i, aa(d - r, .001), METAL * .72, .45, .85); s.H[i] -= .0005 * np.exp(-((d - r) / .0007)**2); s.H[i] += .0004 * ss(r, r * .6, d); hx = np.maximum(np.abs(X), np.abs(X) * .5 + np.abs(Y) * .866); s.paint(i, aa(hx - r * .45, .0007), RUB, .7, .3, -.0009)
            s.dust[i] += .25 * np.exp(-((d - r * 1.1) / .0012)**2)
    def groove(s, m, d, w=.0009, depth=.0007, dark=.45):
        g = np.exp(-(d / w)**2); s.H[m] -= depth * g; s.col[m] *= (1 - dark * g)[:, None]; s.dust[m] += .30 * g
    def stitch(s, m, d, along, col=None, pitch=.0046):
        """sunk thread line at signed distance d running along `along`."""
        g = np.exp(-(d / .0016)**2); s.H[m] -= .0007 * g; f = np.mod(along / pitch, 1); th = np.exp(-(d / .00075)**2) * ss(0, .12, f) * ss(.74, .62, f); s.H[m] += .0008 * th; s.col[m] *= (1 - .16 * g)[:, None]
        if col is not None: s.paint(m, th * .9, col, .8)
    # ---------------------------------------------------------------- weather
    def finish(s, scratch=0):
        n = len(s.P); P = s.PH; ao = np.clip(s.ao, 0, 1)
        if scratch:
            rng = np.random.default_rng(4); im = np.zeros((s.R, s.R), 'f4')
            for _ in range(scratch):
                x, y = rng.uniform(0, s.R, 2); a = rng.uniform(0, 2 * np.pi); L = rng.gamma(2., 14) * s.R / 2048; b = a + rng.normal(0, .25); p = np.array([[x, y], [x + L * .5 * math.cos(a), y + L * .5 * math.sin(a)], [x + L * math.cos(b), y + L * math.sin(b)]]); cv2.polylines(im, [(p * 16).astype('i4')], False, float(rng.uniform(.15, 1.)), 1, cv2.LINE_AA, 4)
            sc = im[s.yx[:, 0], s.yx[:, 1]] * ss(.42, .62, s.f1); s.H -= .00012 * sc; s.col += (sc * .10 * np.where(s.col.mean(1) > .4, -1, 1.3) * s.wear)[:, None]; s.rgh += .10 * sc
        d = np.clip(s.dust, 0, 1.4); crev = ss(.62, .18, ao)
        d = d * (1 - .30 * np.clip(s.cv, 0, 1)) + crev * (.12 + .85 * np.clip(d, 0, 1)); spl = ss(.66, .72, s.f3) * ss(.15, .6, d); d = d + .8 * spl; d = d * (.35 + 1.3 * ss(.25, .75, s.f2)) + .06 * ss(.35, .8, s.f1)
        t = np.clip(d * (.55 + .9 * s.f3), 0, 1.5); t = .80 * (1 - np.exp(-1.15 * t**1.35))
        tone = DUST * (.86 + .30 * s.f2[:, None]) * (1 + (s.grain[:, None] - .5) * .16)
        grime = crev * .32 + .10 * ss(.55, .75, s.f2); s.col *= (1 - grime * .55)[:, None] ** np.array([.8, 1., 1.2], 'f4')
        s.col += (tone - s.col) * t[:, None]; s.rgh += (.94 - s.rgh) * np.clip(t * 1.25, 0, 1); s.met *= 1 - np.clip(t * 1.4, 0, 1)
        s.col *= (1 + (s.grain[:, None] - .5) * .05); s.rgh = np.clip(s.rgh + (s.f2 - .5) * .10, .06, 1); s.t = t
    def write(s):
        R = s.R; y, x = s.yx[:, 0], s.yx[:, 1]; cov = np.zeros((R, R), 'u1'); cov[y, x] = 1
        _, lab = cv2.distanceTransformWithLabels(1 - cov, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); idx = np.zeros(lab.max() + 1, 'i4'); idx[lab[y, x]] = np.arange(len(y)); full = idx[lab]
        # height -> normal
        Hh = s.H[full]; gu = np.zeros_like(Hh); gv = np.zeros_like(Hh); gu[:, 1:-1] = (Hh[:, 2:] - Hh[:, :-2]) / 2; gv[1:-1] = (Hh[2:] - Hh[:-2]) / 2
        g = gu[y, x][:, None] * s.RU + gv[y, x][:, None] * s.RV; N = s.NH - g; N /= np.linalg.norm(N, axis=1, keepdims=True)
        # three.js: n = normalize(T*x + B*y + N*z) with y flipped for glTF
        T, B, Ng = s.T, s.B, s.N; TT, BB, TB = (T * T).sum(1), (B * B).sum(1), (T * B).sum(1); z_ = (N * Ng).sum(1); a, b = (N * T).sum(1), (N * B).sum(1); det = np.maximum(TT * BB - TB * TB, 1e-6)
        nx, ny = (a * BB - b * TB) / det, (b * TT - a * TB) / det; z_ = np.maximum(z_, .08); l = np.sqrt(nx**2 + ny**2 + z_**2); nm = np.stack([nx / l, -ny / l, z_ / l], 1)
        ao = np.clip(s.ao, 0, 1)**1.15
        def img(A): return (np.clip(A, 0, 1)[full] * 255 + .5).astype('u1')
        Image.fromarray(img(s.col)).save(f'{W}/{s.name}_color.png'); Image.fromarray(img(np.stack([ao, s.rgh, s.met], 1))).save(f'{W}/{s.name}_orm.png'); Image.fromarray(img(nm * .5 + .5)).save(f'{W}/{s.name}_normal.png'); print(s.name, 'written', flush=True)

# ------------------------------------------------------------------ soft goods
def soft(parts):
    A = Atlas('soft'); by = {p['name']: p for p in parts if p['atlas'] == 'soft'}; PT = patch()
    zP = A.PH[:, 2]; A.col *= (.97 + .10 * (A.f1[:, None] - .5))
    for sd in ('.L', '.R'):
        g = 1 if sd == '.L' else -1
        for nm in ('shoulder', 'sleeve', 'leg', 'trousers'):
            m = A.part(nm + sd); p = by[nm + sd]; ro = A.ST[m, 0]; nt = p['hi'].shape[1]; val = np.interp(ro, np.arange(len(p['s'])), p['s']); arc = np.interp(ro, np.arange(len(p['sl'])), p['sl']); cir = np.interp(ro, np.arange(len(p['circ'])), p['circ']); al = A.ST[m, 1] / nt * cir; P = A.PH[m]
            hp = p['hoops']; e = .0013
            if nm == 'shoulder':
                for h in hp: A.stitch(m, val - h - .0026, al); A.stitch(m, val - h + .0026, al)
                b = aa(np.maximum(.2215 - val, val - .262), e); A.paint(m, b, TEALC, .86); A.stitch(m, val - .2235, al, CLOTH)
                b = aa(np.abs(val - (hp[3] + .5 * (hp[4] - hp[3]))) - .0, e) * 0
            if nm == 'sleeve':
                z0, z1 = hp[0], hp[-1]; b = aa(np.maximum(z0 - val, val - z1), e); A.paint(m, b, GREY, .93)
                for h in hp: A.stitch(m, val - h - .0022, al); A.stitch(m, val - h + .0022, al)
                st = np.abs(P[:, 1] - .066) - .0105; up = P[:, 2] > 1.441; outz = (val < z0 - .004) | (val > z1 + .004); A.paint(m, aa(st, e) * up * outz, TEALC, .86)
                for q in (-1, 1): k = up & outz; A.stitch(m[k], (P[k, 1] - .066 - q * .0088), val[k], CLOTH)
                A.stitch(m, np.minimum(al, cir - al) - .002, val); A.stitch(m, val - .372, al); A.stitch(m, val - .690, al)
                # elbow scuff pad: graphite aramid on the outside of the joint
                pd = rb(val - .4675, P[:, 2] - 1.441, .040, .036, .016); bk = P[:, 1] > .07; A.paint(m, aa(pd, e) * bk, GRAPH * 1.15, .88); A.stitch(m[bk], pd[bk] + .003, (val + P[:, 2])[bk] * 1.2, GREY)
                A.dust[m] += .22 + .25 * ss(.60, .72, val) + .28 * aa(pd, .01) * bk
            if nm == 'leg':
                z0, z1 = hp[0], hp[-1]; b = aa(np.maximum(val - z0, z1 - val), e); A.paint(m, b, GREY, .93)
                for h in hp: A.stitch(m, val - h - .0024, al); A.stitch(m, val - h + .0024, al)
                cy = .0; out = P[:, 0] * g > .10; st = np.abs(P[:, 1] - np.interp(val, [.235, .35, .53, .70], [.027, .017, .001, -.002])) - .012; oz = (val > z0 + .004) | (val < z1 - .004)
                A.paint(m, aa(st, e) * out * oz, TEALC, .86)
                for q in (-1, 1): k = out & oz; A.stitch(m[k], np.abs(st[k] + .012) * np.sign(P[k, 1] - np.interp(val[k], [.235, .35, .53, .70], [.027, .017, .001, -.002])) - q * .0098, val[k], CLOTH)
                b = aa(np.maximum(val - .690, .664 - val), e); A.paint(m, b, TEALC, .86); A.stitch(m, val - .6665, al, CLOTH); A.stitch(m, val - .660, al)
                # inner-calf abrasion panel
                ip = np.maximum(np.abs(val - .335) - .078, np.abs(P[:, 1] - .022) - .045 + .15 * np.abs(val - .335)); inn = P[:, 0] * g < .085; A.paint(m, aa(ip, e) * inn, GRAPH * 1.25, .86); A.stitch(m[inn], ip[inn] + .0035, (val + P[:, 1])[inn], GREY)
                A.stitch(m, np.minimum(al, cir - al) - .002, val)
                A.dust[m] += .62 * ss(.60, .20, val + .26 * (A.f1[m] - .5)) + .12 + .55 * ss(.16, .02, np.hypot(val - .52, P[:, 1] + .09))
            if nm == 'trousers':
                st = np.abs(P[:, 1] + .001) - .012; out = P[:, 0] * g > .12; A.paint(m, aa(st, e) * out, TEALC, .86)
                for q in (-1, 1): k = out; A.stitch(m[k], P[k, 1] + .001 - q * .0098, P[k, 2], CLOTH)
                # seat and saddle reinforcement
                sp = np.maximum(np.abs(P[:, 2] - .885) - .070, np.abs(P[:, 0] * g - .075) - .078); bk = P[:, 1] > .035; sp = rb(P[:, 2] - .880, P[:, 0], .066, .140, .03); A.paint(m, aa(sp, e) * bk, GREY * .95, .93); A.stitch(m[bk], sp[bk] + .0035, (P[:, 0] + P[:, 2])[bk]); A.stitch(m[bk], sp[bk] + .0080, (P[:, 0] + P[:, 2])[bk])
                edge = np.minimum(al, cir - al); A.stitch(m, edge - .0022, P[:, 2] + .6 * P[:, 1]); A.stitch(m, edge - .0072, P[:, 2] + .6 * P[:, 1])
                yo = P[:, 2] - .985 + .05 * np.clip(P[:, 1], 0, 1); A.stitch(m, yo, al)
                A.dust[m] += .16 + .42 * aa(sp, .03) * bk + .38 * ss(.86, .68, P[:, 2]) * ss(.02, -.08, P[:, 1])
        # patch sewn on the outside of each shoulder
        m = A.part('shoulder' + sd); c = (g * .252, .065, 1.532)
        PTm = PT.copy(); i = A.decal(m, PTm, c, (-g, 0, .55), (g * .55, 0, 1), .062, .062, None, .0009, .82)
        r = np.linalg.norm(np.cross(A.PH[i] - np.array(c), np.array([g * .55, 0, 1]) / math.hypot(.55, 1)), axis=1); A.H[i] += .0004 * np.exp(-((r - .0295) / .0012)**2); A.H[i] += .00025 * np.sin(A.PH[i, 1] * 6283 / 1.7) * (r < .0285); A.dust[m] += .16
        # gloves
        m = A.part('glove' + sd); P = A.PH[m] * [g, 1, 1]; nz = A.NH[m, 2]; tip = smap(6, P)
        A.col[m] = CLOTH * .97; A.rgh[m] = .9
        pl = ss(-.10, -.38, nz) * (P[:, 0] > .772); A.paint(m, pl, c8(74, 74, 73), .74); k = pl > .3; hx = np.sin(P[k, 0] * 2 * np.pi / .0042) * np.sin(P[k, 1] * 2 * np.pi / .0042); A.H[m[k]] += .00035 * hx * pl[k]
        t = aa(tip - .62, .05); A.paint(m, t, c8(56, 56, 56), .62); rr = np.sin(P[:, 0] * 2 * np.pi / .0030); A.H[m] += .0003 * rr * t * (nz < .3)
        gp = smap(12, P); plate = aa(gp - .0009, .0011); A.paint(m, plate, GRAPH * 1.1, .52); ins = rb(P[:, 0] - .8035, P[:, 1] - .0725, .0215, .0305, .007); A.paint(m, aa(ins, .0011) * (gp < .002) * (nz > .3), GRAPH * .72, .6)
        cu = aa(np.abs(P[:, 0] - .766) - .0085, .0012); A.paint(m, cu, TEALC, .84); A.paint(m, ((np.abs(P[:, 0] - .766) < .0115) & (np.abs(P[:, 1] - .066) < .0150) & (P[:, 2] > 1.4835)) * 1., GRAPH, .5)
        for x0 in (.756, .7265): A.stitch(m, P[:, 0] - x0, np.arctan2(P[:, 1] - .066, P[:, 2] - 1.4405) * .05)
        sm = np.abs(P[:, 1] - np.interp(P[:, 0], [.78, .84], [.066, .072])); A.dust[m] += .20 + .22 * (nz < -.1) + .30 * aa(tip - .4, .5)
        sidez = (np.abs(nz) < .25) & (P[:, 0] > .86) & (tip > .7); A.H[m] -= .0004 * np.exp(-((P[:, 2] - 1.4402) / .0009)**2) * sidez; A.col[m] *= (1 - .25 * np.exp(-((P[:, 2] - 1.4402) / .001)**2) * sidez)[:, None]
        # boots
        m = A.part('boot' + sd); P = A.PH[m] * [g, 1, 1]; z = P[:, 2]; y = P[:, 1]; bp = smap(4, P); A.col[m] = CLOTH * .86; A.rgh[m] = .86
        zl = smap(10, P); d0 = smap(11, P); s1, s2, tc = smap(7, P), smap(8, P), smap(9, P); an = np.arctan2(P[:, 0] - .089, y - .03) * .07; up = zl > .058
        A.paint(m, aa(tc, .0012) * (d0 > .0022), GRAPH * 1.1, .60); hc = np.maximum(.066 - y, z - .118 + .4 * np.abs(P[:, 0] - .089)); A.paint(m, aa(hc, .0012) * (d0 > .0020), GRAPH * 1.1, .60); A.stitch(m, tc - .0045, P[:, 0], CLOTH); A.stitch(m[up], (hc - .0045)[up], (y + z)[up], CLOTH)
        A.paint(m, aa(zl - .0585, .0012), RUB * 1.25, .70); A.paint(m, aa(np.abs(zl - .0305) - .0108, .0012), c8(138, 132, 120), .72); A.paint(m, aa(zl - .0200, .0012), RUB, .78)
        A.H[m] += .00035 * np.sin(zl * 2 * np.pi / .0032) * (np.abs(zl - .048) < .0065)
        for st in (s1, s2):
            k = (st < 0) & up; A.paint(m, aa(st, .0012) * up, GRAPH, .84); A.stitch(m[k], np.abs(st[k] + .0125) - .0098, an[k], GREY)
        for (bx_, by_, bz_) in ((.1435, -.022, .1065), (.1625, .026, .204)): r = np.abs(P - [bx_, by_, bz_]); k = (r[:, 0] < .0125) & (r[:, 1] < .0175) & (r[:, 2] < .017) & (d0 > .0046); A.paint(m, k * 1., METAL * .72, .38, .85)
        A.paint(m, aa(np.abs(z - .245) - .0152, .0012), TEALC, .84); A.stitch(m, np.abs(z - .245) - .0122, an, CLOTH); A.stitch(m, z - .190, an); A.stitch(m, z - .186, an)
        bel = (z > .118) & (z < .184); A.col[m] = np.where((bel & (d0 < .0022) & (s1 > 0) & (s2 > 0))[:, None], GREY * .95, A.col[m]); side = np.abs(y - .020) - .0011
        A.dust[m] += .26 + .40 * ss(.15, .03, z) - .12 * (z > .232) - .30 * (zl < .024) - .12 * (tc < 0)
    m = A.part('waist'); A.col[m] = GREY * .92; p = by['waist']; val = np.interp(A.ST[m, 0], np.arange(len(p['s'])), p['s']); al = A.ST[m, 1] / p['hi'].shape[1] * 1.05
    for h in p['hoops']: A.stitch(m, val - h - .0024, al); A.stitch(m, val - h + .0024, al)
    A.dust[m] += .15
    m = A.part('pouch'); P = A.PH[m]; A.col[m] = GREY * 1.12; A.rgh[m] = .9; A.dust[m] += .30 + .2 * ss(1.0, .93, P[:, 2])
    # finer shading: folds catch dirt, crests bleach
    c = np.clip(A.cv, -1.5, 1.5); A.col *= (1 + .035 * c)[:, None]; A.H += .00016 * (A.grain - .5)
    for sd in ('.L', '.R'):          # buckle pieces on pouches/straps
        pass
    for sd in ('.L', '.R'): m = A.part('shoulder' + sd); A.ao[m] = .52 + .48 * A.ao[m]; m = A.part('sleeve' + sd); A.ao[m] = .12 + .88 * A.ao[m]
    m = A.part('waist'); A.ao[m] = .30 + .70 * A.ao[m]
    A.finish(); A.write(); return A

# ------------------------------------------------------------------ hard goods
def hard(parts):
    A = Atlas('hard'); by = {p['name']: p for p in parts if p['atlas'] == 'hard'}; PT = patch(); P0 = A.PH; e = .0011
    A.col[:] = BONE; A.rgh[:] = .46; tapeH = .0009
    def stencil(m, s, c, up, nr, h, col=GRAPH, face='Bold', w=None, track=.06, H=0., rgh=.6, a=.92):
        px = 96; W_ = int(px * len(s) * .95) + 60; im = text(s, W_, px + 24, px, face, int(px * track)); k = h / (px * .727); im = im * (1 - .55 * np.random.default_rng(len(s)).random(im.shape) * 0); A.decal(m, im * a, c, up, nr, W_ * k, (px + 24) * k, col, H, rgh)
    def tape(m, s, c, up, nr, w, h, bg=GRAPH, fg=CLOTH):
        R = 2400; Wp, Hp = int(w * R * 3), int(h * R * 3); im = np.ones((Hp, Wp, 4), 'f4'); im[..., :3] = bg; tx = text(s, Wp, Hp, int(Hp * .64), 'Bold', int(Hp * .10))[..., None]; im[..., :3] = im[..., :3] * (1 - tx) + fg * tx
        yy, xx = np.mgrid[0:Hp, 0:Wp]; d = np.minimum(np.minimum(xx, Wp - xx), np.minimum(yy, Hp - yy)) / (R * 3); sti = np.exp(-((d - .0022) / .0005)**2) * (np.mod((xx + yy) / (R * 3) / .0036, 1) < .62); im[..., :3] = im[..., :3] * (1 - .6 * sti[..., None]) + fg * .6 * sti[..., None]
        i = A.decal(m, im, c, up, nr, w, h, None, tapeH, .9)
    # ---- torso
    m = A.part('hut'); P = P0[m]; ax = np.abs(P[:, 0]); f = P[:, 1] < -.02
    yoke = P[:, 2] - 1.462 - .10 * ax; A.groove(m, yoke); sg = ax - .150 + .05 * (P[:, 2] - 1.3); A.groove(m[~f], (P[:, 1] - .085)[~f])
    lo = P[:, 2] - 1.192; A.groove(m, lo); A.paint(m, aa(np.abs(P[:, 2] - 1.181) - .0075, e), TEAL, .42)
    A.paint(m, aa(np.abs(yoke - .0125) - .0070, e) * f, TEAL, .42)
    A.screws(m, [(sx * x, z) for sx in (-1, 1) for x, z in ((.112, 1.420), (.121, 1.262), (.06, 1.424), (.0, 1.424), (.155, 1.215), (.165, 1.40))], (0, -1, 0))
    tape(m, 'ARROYO', (.066, -.18, 1.394), (0, 0, 1), (.10, -1, .06), .098, .021); A.decal(m, PT, (-.068, -.18, 1.388), (0, 0, 1), (-.12, -1, .06), .054, .054, None, .0008, .82, dep=.05)
    stencil(m, 'HERON 04', (-.112, -.13, 1.228), (0, 0, 1), (-.62, -1, 0), .0062); stencil(m, 'O2', (.150, -.13, 1.256), (0, 0, 1), (.8, -1, 0), .0075); A.dust[m] += .12 + .16 * ss(1.35, 1.14, P[:, 2]) + .12 * ss(.3, .9, A.NH[m, 2])
    # ---- backpack
    m = A.part('pack'); P = P0[m]; x, y, z = P.T; ax = np.abs(x); sy = smap(1, P); o = smap(0, P); face = (y > sy - .013) & (y > .24)
    fl = (y < .1655) & (y > .1365); A.paint(m, fl * 1., GRAPH, .5); A.paint(m, ((np.abs(y - .151) < .021) & (o > .004) & (ax > .15)) * 1., METAL * .8, .4, .75)
    ch = rb(x, z - 1.352, .0385, .172, .018); inch = (ch < .0004) & face & (y < sy - .0012); A.paint(m, inch * 1., GRAPH, .58)
    bz = rb(x, z - 1.408, .0285, .088, .006); A.paint(m, ((bz < 0) & face) * 1., RUB, .4)
    lp = rb(ax - .1085, z - 1.180, .054, .074, .014); inl = (lp < .0002) & face & (y < sy - .0010); A.paint(m, inl * 1., GRAPH * .95, .5, .25); A.groove(m[face], lp[face] - .0052, .0008, .0005, .3)
    rail = (np.abs(y - .250) < .0125) & (o > -.0035) & (np.abs(z - 1.335) < .118) & (ax > .17); A.paint(m, rail * 1., METAL * .75, .42, .8)
    hd = (z > 1.584) & (np.abs(y - .236) < .017) & ((np.abs(ax - .078) < .0165) | (z > 1.6085)); A.paint(m, hd * 1., GRAPH, .45); A.paint(m, ((z > 1.616) & (ax < .035)) * 1., LIME * .86, .6)
    tk = (z < 1.088) & (np.hypot(ax - .072, y - .232) < .0375) & (z < 1.0605 + .02 * (y > 2)); A.paint(m, tk * 1., METAL, .32, .9); A.paint(m, ((np.hypot(ax - .148, y - .232) < .0185) & (z < 1.075)) * 1., METAL * .7, .4, .85)
    el = np.hypot(y - .1965, z - 1.142) < .0275; A.paint(m, (el & (ax > .176)) * 1., METAL * .72, .4, .85)
    # doors: right one carries the accent colour
    dl = np.maximum(rb(ax - .1075, z - 1.385, .0545, .096, .016), (ax * .62 + (z - 1.328) * .785) - .247); ind = (dl < -.001) & face; k1 = z - 1.446 - .0 * x; A.paint(m, aa(k1 * -1, e) * ind, TEAL, .4); A.paint(m, aa(np.abs(z - 1.4385) - .0024, e) * ind, TEAL, .4)
    A.screws(m, [(sx * x_, z_) for sx in (-1, 1) for x_, z_ in ((.0635, 1.299), (.1515, 1.299), (.0635, 1.466), (.1465, 1.430), (.0635, 1.262), (.1535, 1.262), (.0635, 1.098), (.1535, 1.098), (.0300, 1.192), (.0300, 1.512), (.125, 1.075), (.045, 1.075), (.03, 1.092))], (0, 1, 0))
    A.groove(m[face], (z - 1.532 + 0 * x)[face] * 1., .0008, .0006)
    A.groove(m, y - .262, .0008, .0006)
    tape(m, 'ARROYO', (0, .325, 1.5535), (0, 0, 1), (0, 1, .18), .152, .0290)
    n = (0, 1, 0); U = (0, 0, 1)
    stencil(m, '04', (-.108, .33, 1.345), U, n, .046, GRAPH, 'ExtraBold', track=.02, a=.9); stencil(m, 'HERON', (-.108, .33, 1.309), U, n, .0085, GRAPH)
    stencil(m, 'O2 SERVICE', (.108, .33, 1.4245), U, n, .0062); stencil(m, 'VENT BEFORE OPENING', (.108, .33, 1.413), U, n, .0040); stencil(m, 'RADIATOR   KEEP CLEAR', (.1085, .33, 1.2675), U, n, .0042); stencil(m, 'RADIATOR   KEEP CLEAR', (-.1085, .33, 1.2675), U, n, .0042)
    A.decal(m, PT, (.108, .33, 1.352), U, n, .072, .072, None, .0006, .7)
    stencil(m, 'RESERVE O2', (0, .33, 1.303), U, n, .0055, BONE * .85, a=.8); stencil(m, 'CAIRN STATION', (0, .32, 1.235), U, n, .0048, BONE * .7, a=.8, track=.12)
    # small arrow and lime bar near the latches
    for sx in (-1, 1):
        A.paint(m, (rb(ax - .0305, z - 1.215, .0022, .016, .001) < 0) * inch * 1., LIME * .85, .6)
    A.dust[m] += .15 + .42 * ss(1.24, 1.03, z) + .30 * ss(.45, .95, A.NH[m, 2]) + .10 * ss(.2, .8, A.f1[m])
    # ---- antenna
    m = A.part('antenna'); z = P0[m, 2]; A.col[m] = GRAPH; A.rgh[m] = .5; A.paint(m, (z > 1.662) * 1., LIME * .85, .6); A.paint(m, (np.abs(z - 1.334) < .017) * 1., METAL * .7, .4, .8); A.dust[m] += .12
    # ---- helmet
    m = A.part('helmet'); P = P0[m]; x, y, z = P.T; ax = np.abs(x); b = smap(3, P); pl = (y - S.HC[1]) * S.VN[1] + (z - S.HC[2]) * S.VN[2]; edge = pl - .010 - .040 * ss(.02, .15, -(z - S.HC[2]))
    lam = smap(2, P) < .0012; A.rgh[m] = .36
    A.paint(m, (np.abs(edge + .011) < .0135) * 1., GRAPH, .42); kw = .030 - .010 * ss(-.03, -.16, pl); keel = (ax < kw + .0005) & (pl < -.026) & (z > 1.70); A.paint(m, keel * 1., TEAL, .38); A.groove(m[(pl < -.03)], ax[(pl < -.03)] - kw[(pl < -.03)] - .003, .0009, .0005)
    A.groove(m, pl + .060, .0008, .0006); A.paint(m, (lam & (ax > .168)) * 1., GRAPH, .46); vb = (np.abs(x) < .037) & (np.abs(z - 1.672) < .021) & (y > .15) & (A.NH[m, 1] < .72) ; A.paint(m, vb * 1., RUB, .6)
    ep = (np.hypot(y + .004, z - 1.728) < .0205) & (ax > .182) & ~lam; A.paint(m, ep * 1., METAL * .8, .38, .8)
    stencil(m, '04', (.17, .075, 1.700), (0, 0, 1), (.86, .52, 0), .024, GRAPH, 'ExtraBold', track=.02); stencil(m, '04', (-.17, .075, 1.700), (0, 0, 1), (-.86, .52, 0), .024, GRAPH, 'ExtraBold', track=.02); stencil(m, 'HERON', (.17, .075, 1.679), (0, 0, 1), (.86, .52, 0), .0052)
    stencil(m, 'RESCUE  PULL HATCH LATCHES', (0, .17, 1.6325), (0, 0, 1), (0, 1, -.1), .0040)
    A.dust[m] += .10 + .16 * ss(.5, 1., A.NH[m, 2]) + .12 * ss(1.66, 1.60, z)
    # ---- chest unit, wrist computer
    m = A.part('chest'); P = P0[m]; A.col[m] = GRAPH; A.rgh[m] = .52; y1, z1 = P[:, 1] + .197, P[:, 2] - 1.300; c, s_ = math.cos(-.22), math.sin(-.22); yy, zz = y1 * c - z1 * s_, y1 * s_ + z1 * c; bx = np.abs(P[:, 0]) < .075
    k = bx & (rb(P[:, 0] + .018, zz - .006, .036, .024, .004) < 0) & (yy < -.0245); A.paint(m, k * 1., RUB * .5, .12)
    for i in range(3): r = np.hypot(P[:, 0] - .043, zz - (.024 - i * .0225)); A.paint(m, ((r < .0088) & (yy < -.032) & bx) * 1., (LIME * .8, METAL * .6, METAL * .6)[i], .5); A.paint(m, ((np.abs(P[:, 0] - .043) < .0008) & (zz > .024 - i * .0225) & (r < .0075) & (yy < -.040)) * 1., BONE, .5)
    k = bx & (np.abs(zz + .030) < .006) & (yy < -.0305); A.paint(m, k * 1., BONE * .8, .5); mt = (~bx) & (np.abs(P[:, 0]) > .088); A.paint(m, mt * 1., METAL * .62, .4, .8); A.dust[m] += .16
    m = A.part('wrist.L'); P = P0[m]; A.col[m] = GRAPH; A.rgh[m] = .5; r = np.hypot(P[:, 1] - .058, P[:, 2] - 1.4405); A.paint(m, (r < .0715) * 1., GRAPH * 1.1, .85); A.dust[m] += .22
    m = A.part('belt'); P = P0[m]; A.col[m] = GRAPH; A.rgh[m] = .85; tz = P[:, 2] - 1.012 + .035 * P[:, 1]; bk = (np.abs(P[:, 0]) < .032) & (P[:, 1] < -.150); A.paint(m, bk * 1., METAL * .55, .42, .85); dr = (np.abs(P[:, 0]) > .186) & (tz < -.021) & (tz > -.06); A.paint(m, dr * 1., METAL, .35, .9)
    al = np.arctan2(P[:, 0], P[:, 1]) * .17; k = ~(bk | dr); A.stitch(m[k], np.abs(tz[k]) - .0165, al[k], GREY); A.dust[m] += .20
    m = A.part('waistring'); A.col[m] = METAL * .50; A.rgh[m] = .42; A.met[m] = .8; A.dust[m] += .14
    for sd in ('.L', '.R'):
        g = 1 if sd == '.L' else -1
        for nm, r_, ddust in (('knee', .62, .48), ('shin', .55, .42)):
            m = A.part(nm + sd); z = P0[m, 2]; A.col[m] = GRAPH * (1.05 if nm == 'shin' else .9); A.rgh[m] = r_; A.dust[m] += ddust
            if nm == 'shin': A.paint(m, aa(np.abs(z - .414) - .0045, e), TEAL, .5)
        for nm in ('bicep', 'thigh', 'wristring', 'scye'):
            m = A.part(nm + sd); p = by[nm + sd]; A.col[m] = METAL * (.50 if nm != 'scye' else .40); A.rgh[m] = .40; A.met[m] = .85; ct = A.ST[m, 1] / p['hi'].shape[1]; rowm = np.interp(A.ST[m, 0], np.arange(len(p['sl'])), p['sl']); L = p['sl'][-1]; cir = np.interp(A.ST[m, 0], np.arange(len(p['circ'])), p['circ'])
            nn = {'bicep': 12, 'thigh': 14, 'wristring': 10, 'scye': 18}[nm]; q = (np.mod(ct * nn, 1) - .5) / nn * cir; mid = {'bicep': .5, 'thigh': .5, 'wristring': .30, 'scye': .60}[nm] * L; d = np.hypot(q, rowm - mid); A.paint(m, aa(d - .0026, .001), RUB, .6, .4, -.0006)
            A.paint(m, aa(np.maximum(np.abs(q - .012) - .0016, np.abs(rowm - mid) - .0042), .001) * (np.mod(np.floor(ct * nn), 4) == 0), LIME * .8, .6, 0.); A.dust[m] += {'bicep': .12, 'thigh': .42, 'wristring': .30, 'scye': .14}[nm]
        m = A.part('hose' + sd); A.col[m] = RUB; A.rgh[m] = .62; ro = A.ST[m, 0]; A.paint(m, ((ro < 40) | (ro > 855)) * 1., METAL * .6, .4, .8); A.dust[m] += .24; A.paint(m, (np.abs(ro - 700) < 14) * 1., TEAL, .5)
    m = A.part('neck'); p = by['neck']; A.col[m] = GRAPH * 1.05; A.rgh[m] = .34; A.met[m] = .75; ct = A.ST[m, 1] / p['hi'].shape[1]; rowm = np.interp(A.ST[m, 0], np.arange(len(p['sl'])), p['sl']); cir = np.interp(A.ST[m, 0], np.arange(len(p['circ'])), p['circ']); q = (np.mod(ct * 24, 1) - .5) / 24 * cir
    A.paint(m, aa(np.hypot(q, rowm - .40 * p['sl'][-1]) - .0024, .001), RUB, .6, .4, -.0006); A.dust[m] += .14
    # edge wear from curvature: paint chips to primer on bone, bare alloy on graphite
    cv = np.clip(A.cv, 0, 1); n = A.f3 * .6 + A.f2 * .4; w = ss(.10, .30, cv + (n - .5) * .55 - .02) * ss(.40, .60, A.f1 * .5 + n * .5 + .05); isdf = np.isin(A.PI, [i for i, q in enumerate(A.names) if by[q]['kind'] == 'sdf']); w *= isdf
    light = A.col.mean(1) > .45; A.col += (np.where(light[:, None], GREY * .80, METAL * .85) - A.col) * (w * np.where(light, .55, .55))[:, None]; A.rgh += (.55 - A.rgh) * w * .5; A.met = np.maximum(A.met, w * .6 * ~light)
    ch = ss(.735, .76, A.f3) * ss(.55, .7, A.f1); A.col += (GREY * .75 - A.col) * (ch * light * .6)[:, None]; A.H -= .00012 * ch
    A.H += .00005 * (A.grain - .5); A.finish(2600); A.write(); return A

if __name__ == '__main__':
    parts = pickle.load(open(f'{W}/packed.pkl', 'rb')); t = time.time()
    which = sys.argv[2] if len(sys.argv) > 2 else 'both'
    Image.fromarray((patch() * 255).astype('u1')).save(f'{W}/patch.png')
    if which in ('soft', 'both'): soft(parts)
    if which in ('hard', 'both'): hard(parts)
    print('time', round(time.time() - t))
