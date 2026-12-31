"""Builds the two shared texture files used by every prop, the rover and the lander:
   assets/tex/kit_detail.webp : 8 tiling 512px surface layers stacked vertically (R,G = normal xy, B = height / wear mask)
   assets/tex/kit_decals.webp : 2048px decal sheet (RGBA) + tools/blender/props_decals.json with the rectangles
   python3 tools/blender/props_tex.py [srcdir with ambientCG 1K jpgs]"""
import sys, json, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/s/263135059510/scratchpad/props/src'
N = 512; rng = np.random.default_rng(7)

def fnoise(beta, lo=0, hi=1e9, ax=1.0, ay=1.0, seed=None, n=N):
    r = np.random.default_rng(seed) if seed is not None else rng
    fx = np.fft.fftfreq(n)[None] * n * ax; fy = np.fft.fftfreq(n)[:, None] * n * ay; f = np.hypot(fx, fy); f[0, 0] = 1
    amp = np.where((f >= lo) & (f <= hi), f ** -beta, 0); amp[0, 0] = 0
    z = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) * amp).real
    return (z - z.mean()) / (z.std() + 1e-9)
def nrm(h, k):  # height -> normal xy, GL convention (+y up in image = towards row 0)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k
    l = np.sqrt(dx * dx + dy * dy + 1); return -dx / l, -dy / l
def src(n, c, size=N): return np.asarray(Image.open(f'{SRC}/{n}_{c}.jpg').convert('RGB' if c == 'NormalGL' else 'L').resize((size, size), Image.LANCZOS), np.float32) / 255
def std(m, s=0.2): return np.clip(0.5 + (m - m.mean()) / (m.std() + 1e-6) * s, 0, 1)
def layer(nx, ny, m): return np.dstack([np.clip(nx * .5 + .5, 0, 1), np.clip(ny * .5 + .5, 0, 1), np.clip(m, 0, 1)])
def scratches(count, lmin, lmax, seed, width=1, curve=0.3):
    S = N * 3; im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im); r = np.random.default_rng(seed)
    for _ in range(count):
        x, y = r.uniform(N, 2 * N, 2); a = r.uniform(0, math.tau); L = r.uniform(lmin, lmax); c = r.normal(0, curve); v = int(r.uniform(60, 255)); pts = [(x, y)]
        for i in range(10): a += c / 10; x += math.cos(a) * L / 10; y += math.sin(a) * L / 10; pts.append((x, y))
        for ox in (-N, 0, N):
            for oy in (-N, 0, N): d.line([(p[0] + ox, p[1] + oy) for p in pts], fill=v, width=width)
    return np.asarray(im.crop((N, N, 2 * N, 2 * N)).filter(ImageFilter.GaussianBlur(0.55)), np.float32) / 255
L = []
# 0 paint: orange peel, handling scratches, pits
sc = scratches(170, 12, 110, 1) + 0.7 * scratches(30, 60, 260, 2, 2, 0.12); pits = np.clip(fnoise(0.3, 20, 120, seed=3) - 2.2, 0, 1)
h = fnoise(1.0, 18, 90, seed=4) * 0.05 - sc * 0.55 - pits * 0.6; nx, ny = nrm(h, 1.1)
L.append(layer(nx, ny, 0.5 + fnoise(1.6, 1, 60, seed=5) * 0.13 - sc * 0.34 - pits * 0.4))
# 1 brushed metal
n = src('Metal009', 'NormalGL') * 2 - 1; r = src('Metal009', 'Roughness'); sc = scratches(120, 10, 90, 6)
br = fnoise(0.2, 4, 256, 0.03, 1, seed=8); L.append(layer(n[..., 0] * 1.2, n[..., 1] * 1.2 + br * 0.035, std(r, .13) + br * 0.05 - sc * 0.3))
# 2 cast / rubber / anodised grain
g = fnoise(0.4, 24, 250, seed=9); nx, ny = nrm(g * 0.12, 1.0); L.append(layer(nx, ny, 0.5 + g * 0.06 + fnoise(1.7, 1, 24, seed=10) * 0.12))
# 3 webbing
n = src('Fabric005', 'NormalGL') * 2 - 1; L.append(layer(n[..., 0], n[..., 1], std(src('Fabric005', 'Displacement'), .17)))
# 4 crinkled foil: ridged multi-fold creases
h = np.zeros((N, N))
for i, (lo, hi, a) in enumerate([(2, 7, 1), (6, 18, .55), (16, 50, .2)]): h += a * np.abs(fnoise(1.4, lo, hi, seed=20 + i))
nx, ny = nrm(h, 7.5); L.append(layer(nx, ny, std(-h, .2)))
# 5 carbon twill
n = src('Fabric004', 'NormalGL') * 2 - 1; L.append(layer(n[..., 0] * .8, n[..., 1] * .8, std(src('Fabric004', 'Displacement'), .2)))
# 6 quilted thermal blanket (square quilt with thread pull and wrinkles)
u = (np.arange(N) / N * 4) % 1; X, Y = np.meshgrid(u, u); puff = (np.sin(X * np.pi) * np.sin(Y * np.pi)) ** 0.45
edge = np.minimum(np.minimum(X, 1 - X), np.minimum(Y, 1 - Y)); wr = fnoise(1.6, 6, 60, seed=30) * np.exp(-edge * 7)
h = puff * 1.0 + wr * 0.16 + fnoise(1.3, 10, 80, seed=31) * 0.03; nx, ny = nrm(h, 16)
st = ((edge < .02) & (((np.arange(N)[None] + np.arange(N)[:, None]) // 6) % 2 == 0)).astype(np.float32)
L.append(layer(nx, ny, 0.32 + puff * 0.28 + fnoise(1.2, 4, 90, seed=32) * 0.05 + st * 0.35))
# 7 coarse canvas
n = src('Fabric028', 'NormalGL') * 2 - 1; L.append(layer(n[..., 0], n[..., 1], std(src('Fabric028', 'Displacement'), .17)))
img = np.concatenate(L, 0); im = Image.fromarray((img * 255 + .5).astype(np.uint8)); os.makedirs(f'{ROOT}/assets/tex', exist_ok=True)
im.save(f'{ROOT}/assets/tex/kit_detail.webp', quality=88, method=6, use_sharp_yuv=True); print('detail', im.size, os.path.getsize(f'{ROOT}/assets/tex/kit_detail.webp'))

# ------------------------------------------------------------------ decals
A = 2048; SS = 2; sheet = Image.new('RGBA', (A, A), (0, 0, 0, 0)); rects = {}; cur = [6, 6, 0]
BONE, GRAPH, TEAL, LIME, RED, AMBER = (217, 210, 196), (34, 36, 39), (15, 94, 99), (215, 224, 74), (176, 48, 34), (222, 150, 40)
I = '/usr/share/fonts/opentype/inter/'
import subprocess
MONO = subprocess.run(['fc-match', '-f', '%{file}', 'DejaVu Sans Mono:bold'], capture_output=True, text=True).stdout
def F(name, s): return ImageFont.truetype(MONO if name == 'mono' else f'{I}{name}.otf', int(s * SS))
def decal(name, w, h, ink, fn):
    if cur[0] + w + 6 > A: cur[0] = 6; cur[1] += cur[2] + 8; cur[2] = 0
    im = Image.new('RGBA', (w * SS, h * SS), ink + (0,)); fn(ImageDraw.Draw(im), w * SS, h * SS, im); im = im.resize((w, h), Image.LANCZOS)
    sheet.paste(im, (cur[0], cur[1])); rects[name] = [cur[0] / A, cur[1] / A, (cur[0] + w) / A, (cur[1] + h) / A, w / h]; cur[0] += w + 8; cur[2] = max(cur[2], h); assert cur[1] + h < A, name
def cairn(d, cx, base, s, ink):  # five stacked stones, each a rounded, slightly tilted slab
    y = base
    for wd, ht, dx, tilt in [(1.0, .25, 0, -.03), (.78, .21, .05, .05), (.6, .19, -.04, -.05), (.4, .16, .04, .05), (.22, .13, -.01, 0)]:
        w2, h2 = wd * s / 2, ht * s; c = cx + dx * s; pts = []
        for i in range(40):
            t = i / 40 * math.tau; e = 2.9; px = abs(math.cos(t)) ** (2 / e) * math.copysign(1, math.cos(t)) * w2; py = abs(math.sin(t)) ** (2 / e) * math.copysign(1, math.sin(t)) * h2 / 2
            pts.append((c + px, y - h2 / 2 + py + px * tilt))
        d.polygon(pts, fill=ink + (255,)); y -= h2 * 1.1
def text(s, font, size, ink, sub=None, subsize=0, center=False, track=0):
    def f(d, w, h, im):
        ft = F(font, size); tw = d.textlength(s, ft) + track * SS * (len(s) - 1); x = (w - tw) / 2 if center else 2 * SS; y = 0
        for ch in s: d.text((x, y), ch, font=ft, fill=ink + (255,)); x += d.textlength(ch, ft) + track * SS
        if sub: sf = F('Inter-SemiBold', subsize); d.text((w / 2 if center else 3 * SS, h - subsize * 1.35 * SS), sub, font=sf, fill=ink + (255,), anchor='ma' if center else 'la')
    return f
def emblem(ink, ring):
    def f(d, w, h, im):
        if ring: d.ellipse([SS * 4, SS * 4, w - SS * 4, h - SS * 4], outline=ink + (255,), width=int(w * .035))
        cairn(d, w / 2, h * (.77 if ring else .94), w * (.52 if ring else .9), ink); 
        if ring: d.line([(w * .2, h * .785), (w * .8, h * .785)], fill=ink + (255,), width=int(w * .02))
    return f
def plate(bg, ink, title, lines, tsize=30, lsize=15, border=True, icon=None):
    def f(d, w, h, im):
        d.rounded_rectangle([0, 0, w - 1, h - 1], 8 * SS, fill=bg + (255,))
        if border: d.rounded_rectangle([5 * SS, 5 * SS, w - 5 * SS, h - 5 * SS], 5 * SS, outline=ink + (255,), width=2 * SS)
        x = 14 * SS
        if icon: icon(d, x + 24 * SS, h / 2, 24 * SS, ink); x += 60 * SS
        d.text((x, 11 * SS), title, font=F('Inter-ExtraBold', tsize), fill=ink + (255,)); y = (15 + tsize * 1.15) * SS
        for l in lines: d.text((x, y), l, font=F('Inter-Medium', lsize), fill=ink + (255,)); y += lsize * 1.3 * SS
    return f
def tri(d, x, y, r, ink): d.polygon([(x, y - r), (x + r, y + r * .8), (x - r, y + r * .8)], outline=ink + (255,), width=int(r * .16)); d.line([(x, y - r * .35), (x, y + r * .25)], fill=ink + (255,), width=int(r * .16)); d.ellipse([x - r * .09, y + r * .42, x + r * .09, y + r * .6], fill=ink + (255,))
def bolt(d, x, y, r, ink): d.polygon([(x + r * .15, y - r), (x - r * .55, y + r * .12), (x - r * .05, y + r * .12), (x - r * .2, y + r), (x + r * .55, y - r * .2), (x + r * .05, y - r * .2)], fill=ink + (255,))
def drop(d, x, y, r, ink): d.polygon([(x, y - r), (x + r * .55, y + r * .1), (x - r * .55, y + r * .1)], fill=ink + (255,)); d.ellipse([x - r * .62, y - r * .25, x + r * .62, y + r], fill=ink + (255,))
def barcode(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=BONE + (255,)); x = 8 * SS; r = np.random.default_rng(3)
    while x < w - 10 * SS: k = int(r.integers(1, 4)) * SS; d.rectangle([x, 6 * SS, x + k, h - 24 * SS], fill=GRAPH + (255,)); x += k + int(r.integers(1, 4)) * SS
    d.text((w / 2, h - 21 * SS), 'CS-0212-06M', font=F('mono', 15), fill=GRAPH + (255,), anchor='ma')
def hazard(a, b):
    def f(d, w, h, im):
        d.rectangle([0, 0, w, h], fill=a + (255,)); s = h * 1.0
        for i in range(-2, int(w / s) + 2, 2): d.polygon([(i * s, h), ((i + 1) * s, h), ((i + 2) * s, 0), ((i + 1) * s, 0)], fill=b + (255,))
    return f
def gauge(d, w, h, im):
    d.ellipse([2, 2, w - 2, h - 2], fill=BONE + (255,)); c = w / 2
    for i in range(21):
        a = math.radians(-225 + i * 13.5); r0 = w * (.36 if i % 5 else .31); d.line([(c + math.cos(a) * r0, c + math.sin(a) * r0), (c + math.cos(a) * w * .43, c + math.sin(a) * w * .43)], fill=(RED if i < 4 else GRAPH) + (255,), width=int(w * .018))
    a = math.radians(-20); d.line([(c - math.cos(a) * w * .1, c - math.sin(a) * w * .1), (c + math.cos(a) * w * .36, c + math.sin(a) * w * .36)], fill=RED + (255,), width=int(w * .025)); d.ellipse([c - w * .06, c - w * .06, c + w * .06, c + w * .06], fill=GRAPH + (255,)); d.text((c, h * .68), 'kPa', font=F('Inter-Bold', 15), fill=GRAPH + (255,), anchor='mm')
def screen(d, w, h, im):  # rover display: used by an emissive material
    G2, D = (150, 226, 214), (8, 14, 16); d.rectangle([0, 0, w, h], fill=D + (255,)); f = lambda s, n='Inter-Medium': F(n, s)
    d.text((14 * SS, 8 * SS), 'MULE 06', font=f(16, 'Inter-Bold'), fill=G2 + (255,)); d.text((w - 14 * SS, 8 * SS), 'SOL 212', font=f(16), fill=G2 + (255,), anchor='ra'); d.line([(12 * SS, 32 * SS), (w - 12 * SS, 32 * SS)], fill=G2 + (255,), width=SS)
    cx, cy, r = w * .32, h * .6, h * .3; d.arc([cx - r, cy - r, cx + r, cy + r], 140, 400, fill=(60, 96, 94, 255), width=8 * SS); d.arc([cx - r, cy - r, cx + r, cy + r], 140, 300, fill=G2 + (255,), width=8 * SS); d.text((cx, cy), '0.0', font=f(44, 'Inter-Bold'), fill=(235, 244, 240, 255), anchor='mm'); d.text((cx, cy + 34 * SS), 'm/s', font=f(15), fill=G2 + (255,), anchor='mm')
    for i, (l, v) in enumerate([('BATT', .82), ('MOT L', .5), ('MOT R', .52), ('TILT', .2)]):
        y = (48 + i * 36) * SS; x = w * .6; d.text((x, y), l, font=f(14), fill=G2 + (255,)); d.rectangle([x, y + 19 * SS, w - 16 * SS, y + 26 * SS], fill=(36, 60, 60, 255)); d.rectangle([x, y + 19 * SS, x + (w - 16 * SS - x) * v, y + 26 * SS], fill=(LIME if i == 0 else G2) + (255,))
def solar(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=(16, 20, 38, 255)); n = 4; c = w / n
    for i in range(n):
        for j in range(n):
            x, y = i * c, j * c; k = 9 * SS; m = 2 * SS; t = (i * 7 + j * 5) % 4; col = (18 + t * 3, 24 + t * 3, 48 + t * 5, 255)
            d.polygon([(x + m + k, y + m), (x + c - m - k, y + m), (x + c - m, y + m + k), (x + c - m, y + c - m - k), (x + c - m - k, y + c - m), (x + m + k, y + c - m), (x + m, y + c - m - k), (x + m, y + m + k)], fill=col)
            for q in range(1, 16): yy = y + c * q / 16; d.line([(x + m, yy), (x + c - m, yy)], fill=(70, 78, 104, 255), width=1)
            for q in (.28, .72): d.line([(x + c * q, y), (x + c * q, y + c)], fill=(176, 180, 186, 255), width=3 * SS)
def seeds(d, w, h, im): d.rounded_rectangle([0, 0, w - 1, h - 1], 8 * SS, fill=BONE + (255,)); d.rectangle([0, 0, w, h * .3], fill=(70, 104, 58, 255)); d.text((12 * SS, 7 * SS), 'SEED STOCK', font=F('Inter-ExtraBold', 24), fill=BONE + (255,)); d.text((12 * SS, h * .36), 'Tray C / chard, radish', font=F('Inter-Medium', 15), fill=GRAPH + (255,)); d.text((12 * SS, h * .58), 'Keep above 4 C', font=F('Inter-Medium', 15), fill=GRAPH + (255,))
decal('screen', 384, 216, (8, 14, 16), screen); decal('solar', 512, 512, (16, 20, 38), solar); decal('emblem', 256, 256, TEAL, emblem(TEAL, True)); decal('emblem_w', 256, 256, BONE, emblem(BONE, True)); decal('cairn', 160, 200, TEAL, emblem(TEAL, False)); decal('cairn_w', 160, 200, BONE, emblem(BONE, False))
decal('mule', 400, 128, GRAPH, text('MULE', 'InterDisplay-Black', 116, GRAPH, track=2)); decal('mule_w', 400, 128, BONE, text('MULE', 'InterDisplay-Black', 116, BONE, track=2)); decal('n06', 176, 128, TEAL, text('06', 'InterDisplay-Black', 116, TEAL, track=0)); decal('n06_w', 176, 128, BONE, text('06', 'InterDisplay-Black', 116, BONE, track=0))
decal('station', 520, 60, GRAPH, text('CAIRN STATION', 'InterDisplay-Bold', 46, GRAPH, track=8)); decal('station_w', 520, 60, BONE, text('CAIRN STATION', 'InterDisplay-Bold', 46, BONE, track=8))
decal('wayfarer', 900, 120, GRAPH, text('WAYFARER', 'InterDisplay-Black', 104, GRAPH, track=30)); decal('wayfarer_v', 100, 100, GRAPH, text('W2', 'InterDisplay-Black', 60, GRAPH))
decal('hazard', 512, 48, AMBER, hazard(AMBER, GRAPH)); decal('hazard_t', 512, 48, TEAL, hazard(BONE, TEAL))
decal('tiedown', 220, 84, AMBER, plate(AMBER, GRAPH, 'TIE DOWN', ['Max 400 N per ring'], 26, 15)); decal('volt', 240, 96, AMBER, plate(AMBER, GRAPH, '340 V DC', ['Isolate before service', 'Discharge 5 min'], 26, 14, icon=bolt)); decal('hot', 220, 84, RED, plate(RED, BONE, 'HOT', ['Radiator surface'], 28, 15, icon=tri)); decal('pinch', 220, 84, AMBER, plate(AMBER, GRAPH, 'PINCH', ['Keep gloves clear'], 28, 15, icon=tri)); decal('lift', 200, 70, GRAPH, plate(BONE, GRAPH, 'LIFT HERE', [], 28)); decal('nostep', 200, 70, RED, plate(BONE, RED, 'NO STEP', [], 32))
decal('barcode', 220, 96, BONE, barcode); decal('oxygen', 360, 92, BONE, plate(TEAL, BONE, 'OXYGEN', ['30 MPa / 2.1 kg / breathing grade'], 36, 15)); decal('water', 360, 92, TEAL, plate(BONE, TEAL, 'WATER', ['Potable / 10 L / thaw before use'], 36, 15, icon=drop)); decal('ration', 420, 220, BONE, plate(BONE, GRAPH, 'Day ration', ['Lentil, rice, dried tomato', 'Oat bar x2 / tea / salt', '9.8 MJ', '', 'Pack 31 of 60'], 44, 20)); decal('patch', 420, 120, BONE, plate(LIME, GRAPH, 'HULL PATCH', ['Peel, press 60 s, weld edge'], 44, 20)); decal('cell', 300, 120, BONE, plate(GRAPH, LIME, 'CELL 2.4 kWh', ['Li-S / keep 0 to 45 C'], 28, 17, icon=bolt)); decal('sample', 260, 110, GRAPH, plate(BONE, GRAPH, 'SAMPLE', ['Site ______  Depth ____', 'Sol ______'], 28, 16)); decal('clay', 260, 110, GRAPH, plate(BONE, GRAPH, 'HYDRATED', ['Clay / bake at 400 C', 'Net 6 kg'], 28, 16)); decal('seeds', 260, 110, BONE, seeds); decal('gauge', 128, 128, BONE, gauge)
decal('relay', 420, 80, BONE, text('RELAY 2', 'InterDisplay-Black', 66, BONE, track=4)); decal('relay_g', 420, 80, GRAPH, text('RELAY 2', 'InterDisplay-Black', 66, GRAPH, track=4)); decal('cargo', 420, 96, GRAPH, text('CARGO', 'InterDisplay-Black', 84, GRAPH, track=6)); decal('pod', 420, 96, BONE, text('DROP 7', 'InterDisplay-Black', 84, BONE, track=4)); decal('open', 260, 72, GRAPH, text('PULL TO OPEN', 'Inter-Bold', 30, GRAPH)); decal('open_w', 260, 72, BONE, text('PULL TO OPEN', 'Inter-Bold', 30, BONE))
def arrow(d, w, h, im): d.polygon([(0, h * .32), (w * .6, h * .32), (w * .6, 0), (w, h * .5), (w * .6, h), (w * .6, h * .68), (0, h * .68)], fill=RED + (255,))
def keys(d, w, h, im):
    d.rounded_rectangle([0, 0, w - 1, h - 1], 6 * SS, fill=(24, 25, 27, 255)); r = np.random.default_rng(5)
    for j in range(3):
        for i in range(6): x, y = (14 + i * 34) * SS, (12 + j * 34) * SS; d.rounded_rectangle([x, y, x + 26 * SS, y + 24 * SS], 4 * SS, fill=[(70, 72, 74), (70, 72, 74), TEAL, (150, 146, 138)][int(r.integers(4))] + (255,)); d.rectangle([x + 6 * SS, y + 9 * SS, x + 20 * SS, y + 12 * SS], fill=(214, 210, 200, 255))
def pcb(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=(20, 62, 52, 255)); r = np.random.default_rng(8)
    for _ in range(90):
        x, y = r.uniform(0, w), r.uniform(0, h); pts = [(x, y)]
        for _ in range(4): 
            a = int(r.integers(8)) * math.pi / 4; l = r.uniform(10, 50) * SS; x += math.cos(a) * l; y += math.sin(a) * l; pts.append((x, y))
        d.line(pts, fill=(52, 116, 92, 255), width=2 * SS); d.ellipse([x - 3 * SS, y - 3 * SS, x + 3 * SS, y + 3 * SS], fill=(196, 168, 96, 255))
    for i in range(24): d.rectangle([(12 + i * 9.6) * SS, h - 12 * SS, (18 + i * 9.6) * SS, h], fill=(204, 172, 90, 255))
decal('arrow', 160, 80, RED, arrow); decal('keys', 220, 116, GRAPH, keys); decal('pcb', 256, 180, (20, 62, 52), pcb)
def stripe(c): return lambda d, w, h, im: d.rectangle([0, 0, w, h], fill=c + (255,))
decal('teal', 32, 32, TEAL, stripe(TEAL)); decal('lime', 32, 32, LIME, stripe(LIME)); decal('bone', 32, 32, BONE, stripe(BONE)); decal('graph', 32, 32, GRAPH, stripe(GRAPH)); decal('red', 32, 32, RED, stripe(RED))
sheet.save(f'{ROOT}/assets/tex/kit_decals.webp', quality=90, method=6, exact=True); json.dump(rects, open(f'{ROOT}/tools/blender/props_decals.json', 'w'))
print('decals used rows', cur[1] + cur[2], os.path.getsize(f'{ROOT}/assets/tex/kit_decals.webp'))
Image.alpha_composite(Image.new('RGBA', (A, A), (120, 118, 110, 255)), sheet).convert('RGB').resize((1024, 1024)).save('/tmp/claude-0/s/263135059510/scratchpad/props/decals.jpg'); im.resize((256, 2048)).save('/tmp/claude-0/s/263135059510/scratchpad/props/detail.jpg')
