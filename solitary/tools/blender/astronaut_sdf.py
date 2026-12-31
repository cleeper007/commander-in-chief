"""Heron suit: signed distance models of every hard part, boots and gloves (metres, Blender axes, -Y is forward)."""
import numpy as np, math
from numba import njit, prange
from math import sqrt, sin, cos, atan2, floor, exp, pi

J = dict(nogil=True, fastmath=True, cache=True)
SH = (0.192, 0.065, 1.441)          # shoulder joint (left, +x)
_a = np.array([0.84, -0.16, -0.40]); SCYE = tuple(_a / np.linalg.norm(_a))
SCYE_OFF, SCYE_R = 0.030, 0.1135
HC = (0.0, -0.020, 1.742)           # helmet bubble centre
HR = 0.170
NECK = (0.0, -0.016, 1.583)

@njit(**J)
def clamp(x, a, b): return a if x < a else (b if x > b else x)
@njit(**J)
def ss(a, b, x):
    t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3 - 2 * t)
@njit(**J)
def mix(a, b, t): return a + (b - a) * t
@njit(**J)
def smin(a, b, k):
    h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25
@njit(**J)
def smax(a, b, k): return -smin(-a, -b, k)
@njit(**J)
def rbox(x, y, z, hx, hy, hz, r):
    qx, qy, qz = abs(x) - hx + r, abs(y) - hy + r, abs(z) - hz + r
    return sqrt(max(qx, 0)**2 + max(qy, 0)**2 + max(qz, 0)**2) + min(max(qx, max(qy, qz)), 0.) - r
@njit(**J)
def rbox2(x, y, hx, hy, r):
    qx, qy = abs(x) - hx + r, abs(y) - hy + r
    return sqrt(max(qx, 0)**2 + max(qy, 0)**2) + min(max(qx, qy), 0.) - r
@njit(**J)
def caps(px, py, pz, ax, ay, az, bx, by, bz, ra, rb):
    ux, uy, uz = bx - ax, by - ay, bz - az; wx, wy, wz = px - ax, py - ay, pz - az
    t = clamp((wx * ux + wy * uy + wz * uz) / (ux * ux + uy * uy + uz * uz), 0., 1.)
    return sqrt((wx - ux * t)**2 + (wy - uy * t)**2 + (wz - uz * t)**2) - mix(ra, rb, t)
@njit(**J)
def cyl(h, r, H, R, rd):            # h along axis (0 centred), r radial
    qx, qy = r - R + rd, abs(h) - H + rd
    return sqrt(max(qx, 0)**2 + max(qy, 0)**2) + min(max(qx, qy), 0.) - rd
@njit(**J)
def knots(z, Z, V):                 # monotone-ish catmull through knots
    n = len(Z)
    if z <= Z[0]: return V[0]
    if z >= Z[n - 1]: return V[n - 1]
    i = 0
    while z > Z[i + 1]: i += 1
    h = Z[i + 1] - Z[i]; t = (z - Z[i]) / h
    m0 = (V[i + 1] - V[i - 1]) / (Z[i + 1] - Z[i - 1]) * h if i > 0 else V[i + 1] - V[i]
    m1 = (V[i + 2] - V[i]) / (Z[i + 2] - Z[i]) * h if i < n - 2 else V[i + 1] - V[i]
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * V[i] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * V[i + 1] + (t3 - t2) * m1
@njit(**J)
def superell(x, y, a, b, n):
    return ((abs(x / a)**n + abs(y / b)**n)**(1. / n) - 1.) * min(a, b)
@njit(**J)
def rev(px, py, pz, cx, cy, cz, nx, ny, nz):   # -> height along axis, radial distance
    wx, wy, wz = px - cx, py - cy, pz - cz; h = wx * nx + wy * ny + wz * nz
    return h, sqrt(max(wx * wx + wy * wy + wz * wz - h * h, 0.))

# ---------------------------------------------------------------- hard upper torso
HZ = np.array([1.10, 1.145, 1.21, 1.30, 1.39, 1.47, 1.53, 1.575, 1.62])
HA = np.array([.150, .163, .184, .203, .204, .186, .166, .155, .154])
HF = np.array([.128, .138, .160, .182, .184, .164, .145, .139, .139])   # front depth from y=0 (minus sign applied)
HB = np.array([.112, .122, .136, .148, .148, .140, .126, .109, .109])

@njit(**J)
def hut_shell(x, y, z):
    ax = abs(x); a = knots(z, HZ, HA); f = knots(z, HZ, HF); b = knots(z, HZ, HB)
    y0 = -.008; d = superell(ax, y - y0, a, (f + y0) if y < y0 else (b - y0), 2.5 if z < 1.5 else mix(2.5, 2.0, ss(1.5, 1.57, z)))
    # keel: soft vertical crease in the breastplate
    # scye boss
    h, r = rev(ax, y, z, SH[0], SH[1], SH[2], SCYE[0], SCYE[1], SCYE[2])
    boss = cyl(h + .05, r, .05 + SCYE_OFF - .004, .1225 - .10 * min(h, 0.) * .4, .006)
    d = smin(d, boss, .045)
    return d
@njit(**J)
def sd_hut(x, y, z):
    d = hut_shell(x, y, z); ax = abs(x)
    # breastplate: raised armour panel with soft shoulder line
    pf = rbox2(ax, z - 1.335, .128 - .12 * (1.335 - z) * .45, .098, .035)
    if y < 0: d = smin(d, smax(d - .0055, pf, .006), .003)
    # shoulder yoke raised strip running over to the hatch
    # ends
    tl = z - 1.576 + (y + .016) * .17 * -1.
    d = smax(d, tl, .008); d = smax(d, 1.139 - z, .008)
    dx, dy, dz = ax - SH[0], y - SH[1], z - SH[2]
    d = smax(d, .1165 - sqrt(dx * dx + dy * dy + dz * dz), .004)
    return d

@njit(**J)
def hut_sec(x, y, z, off):
    a = knots(z, HZ, HA); f = knots(z, HZ, HF); b = knots(z, HZ, HB); y0 = -.008
    return superell(x, y - y0, a + off, ((f + y0) if y < y0 else (b - y0)) + off, 2.5)
@njit(**J)
def sd_waistring(x, y, z):          # composite waist bearing, graphite
    s = hut_sec(x, y, 1.145, 0.); d = smax(max(s - .0085, -s - .012), abs(z - 1.1405) - .0125, .003)
    d = max(d, -max(abs(z - 1.1405) - .0018, .0065 - s))
    d = min(d, smax(max(s - .0045, -s - .012), abs(z - 1.122) - .0065, .003))
    return d
@njit(**J)
def sd_hliner(x, y, z):             # padded inside of the helmet shell
    b = sd_bubble(x, y, z); dy, dz = y - HC[1], z - HC[2]; pl = dy * VN[1] + dz * VN[2]; edge = pl - .004 - .040 * ss(.02, .15, -dz)
    q = 1.5 * atan2(x, -dy + 1e-9)
    d = smax(abs(b + .0045) - .0025, edge, .002); return max(d, 1.590 - z)
@njit(**J)
def sd_head(x, y, z):               # comm cap, balaclava and the plain planes of a face in shadow
    ax = abs(x)
    q = (sqrt((x / .0765)**2 + ((y - .004) / .0955)**2 + ((z - 1.752) / .0870)**2) - 1.) * .078            # cranium
    d = smin(q, (sqrt((x / .0615)**2 + ((y + .030) / .0640)**2 + ((z - 1.700) / .0800)**2) - 1.) * .058, .030)   # face block
    d = smin(d, caps(ax, y, z, .044, -.012, 1.676, .014, -.070, 1.650, .020, .017), .028)                 # jaw to chin
    d = smin(d, caps(ax, y, z, .034, -.066, 1.708, .026, -.072, 1.690, .017, .012), .020)                 # cheeks
    d = smin(d, caps(ax, y, z, .012, -.090, 1.748, .044, -.072, 1.746, .0075, .0065), .014)               # brow
    d = smax(d, -caps(ax, y, z, .026, -.100, 1.732, .034, -.094, 1.732, .0125, .0110), .012)              # sockets
    d = smin(d, sqrt((ax - .030)**2 + (y + .073)**2 + (z - 1.731)**2) - .0125, .003)                      # lids
    d = smin(d, caps(x, y, z, 0., -.090, 1.738, 0., -.108, 1.706, .0052, .0075), .010); d = smin(d, caps(ax, y, z, .004, -.099, 1.703, .009, -.094, 1.703, .006, .005), .006)
    d = smin(d, caps(ax, y, z, 0., -.0955, 1.6835, .017, -.0885, 1.6825, .0060, .0035), .006); d = smin(d, caps(ax, y, z, 0., -.0935, 1.6745, .013, -.0880, 1.6755, .0062, .0040), .006)
    neck = caps(x, y, z, 0., .018, 1.665, 0., .012, 1.57, .054, .062); d = smin(d, neck, .025)
    o = head_open(x, y, z); hood = smax(d - .0042, -o, .003); d = min(d, hood)
    h = ax - .078; r = sqrt((y - .008)**2 + (z - 1.722)**2); d = min(d, cyl(h, r, .011, .031, .006)); d = max(d, -max(abs(r - .021) - .0012, .0855 - ax))
    d = min(d, max(d - .003, max(abs(x) - .011, .0 - (z - 1.77))))                                         # crown seam band
    m = caps(x, y, z, -.084, -.014, 1.706, -.066, -.070, 1.676, .0032, .0028); m = min(m, caps(x, y, z, -.066, -.070, 1.676, -.026, -.112, 1.672, .0028, .0028)); m = min(m, caps(x, y, z, -.030, -.111, 1.6725, -.020, -.116, 1.6725, .0062, .0062))
    return min(d, m)
@njit(**J)
def head_open(x, y, z):             # <0 inside the hood's face opening
    return max(sqrt((x / .0530)**2 + ((z - 1.706) / .0600)**2) * .055 - .055, y + .030)

# ---------------------------------------------------------------- backpack
@njit(**J)
def pack_outline(x, z, inset):      # 2D outline in the back plane, tapered with cut top shoulders
    t = (z - 1.33) / .29
    w = .187 + .010 * t - .016 * max(-t, 0.)**2 - inset
    d = rbox2(x, z - 1.328, w, .278 - inset, .070)
    k = (abs(x) * .62 + (z - 1.328) * .785) - (.292 - inset); return smax(d, k, .035)
@njit(**J)
def pack_y(x, z):                   # y of the outer back surface
    t = z - 1.33
    return .333 - .62 * x * x - .25 * t * t - .10 * max(z - 1.46, 0.) * (z - 1.46) * 6. - .018 * ss(1.12, 1.05, z)
@njit(**J)
def sd_pack(x, y, z):
    ax = abs(x); o = pack_outline(x, z, 0.); sy = pack_y(x, z)
    # main shell, crowned with big radii
    r = .042; a1, b1 = o + r, y - sy + r
    d = sqrt(max(a1, 0)**2 + max(b1, 0)**2) + min(max(a1, b1), 0.) - r
    d = smax(d, .150 - y, .006)
    # step line around the shell at y=.215 (lower tub is inset 4 mm)
    d = max(d, -max(abs(y - .222) - .0016, -(d + .0035)))
    # hatch flange
    fl = rbox2(x, z - 1.335, .2045 - .03 * max(1.30 - z, 0.), .262, .075)
    a2, b2 = fl + .006, abs(y - .151) - .0135 + .006
    f = sqrt(max(a2, 0)**2 + max(b2, 0)**2) + min(max(a2, b2), 0.) - .006
    d = min(d, f)
    # spine channel, recessed, holds the status column
    ch = rbox2(x, z - 1.352, .0385, .172, .018)
    d = smax(d, -max(ch, -(y - (sy - .0095))), .0035)
    # status bezel standing in the channel
    bz = rbox(x, y - (sy - .0095), z - 1.408, .0285, .0085, .088, .006); d = min(d, bz)
    for i in range(5):
        d = max(d, -rbox(x, y - (sy - .001), z - (1.340 + i * .034), .0205, .0028, .0118, .0022))
    # radiator louvres
    if y > .24:
        lz = z - 1.180; lx = ax - .1085
        lp = rbox2(lx, lz, .054, .074, .014)
        d = smax(d, -max(lp, -(y - (sy - .0045))), .002)
        n = clamp(float(round((lz) / .0168)), -3., 3.); q = lz - n * .0168
        dy = y - (sy - .0045)
        # slanted blade
        c, s = .82, .57; u, v = dy * c + q * s, -dy * s + q * c
        slot = rbox(lx, u + .002, v, .045, .0105, .0036, .0015)
        d = max(d, -slot)
    # upper doors: raised pads left and right of the channel
    if y > .24:
        dl = rbox2(ax - .1075, z - 1.385, .0545, .096, .016)
        k = (ax * .62 + (z - 1.328) * .785) - .247; dl = smax(dl, k, .016)
        d = min(d, smax(dl, y - (sy + .0042), .004)) if y > sy - .01 else d
        g = max(abs(dl - .0032) - .0013, -(y - (sy - .0030))); d = max(d, -g)
    # side tie-down rails
    rail = rbox(ax - (.1905 + .010 * (z - 1.33) / .29), y - .250, z - 1.335, .0075, .011, .115, .005)
    rail = max(rail, -rbox(ax - .1985, y - .250, z - 1.335 - .046 * clamp(float(round((z - 1.335) / .046)), -2., 2.), .010, .0055, .0145, .004))
    d = min(d, rail)
    # tank domes and connectors under the pack
    for i in range(2):
        cx = .072 if i == 0 else .148; R = .036 if i == 0 else .017
        ex = ax - cx; ey = y - .232; rr = sqrt(ex * ex + ey * ey)
        if i == 0:
            t = sqrt(rr * rr + (z - 1.066)**2) - R; t = smin(t, cyl(z - 1.085, rr, .03, R, .002), .002)
            t = min(t, cyl(z - 1.0275, rr, .010, .012, .002))
        else: t = cyl(z - 1.058, rr, .018, R, .003)
        d = min(d, t)
    # over-centre latches on the hatch flange
    for i in range(3):
        zz = 1.205 if i == 0 else (1.335 if i == 1 else 1.462)
        xx = ax - (.2045 - .03 * max(1.30 - zz, 0.)) - (.0 if i < 2 else -.003)
        b = rbox(xx - .002, y - .151, z - zz, .0085, .0205, .0165, .003)
        lv = rbox(xx - .0095, y - .158, z - zz - .003, .0045, .017, .0085, .003)
        pn = cyl(z - zz, sqrt((xx - .008)**2 + (y - .137)**2), .0205, .0055, .0015)
        d = min(d, min(b, min(lv, pn)))
    # grab handle on top
    hx = ax; hz = z - (1.612 + .026 * sqrt(max(1 - (hx / .082)**4, 0.)))
    if ax < .082: hd = sqrt(hz * hz + (y - .236)**2) - .0078
    else: hd = 1.
    hd = min(hd, caps(ax, y, z, .078, .236, 1.575, .078, .236, 1.618, .0085, .0085))
    hd = min(hd, cyl(z - 1.594, sqrt((ax - .078)**2 + (y - .236)**2), .010, .0155, .003))
    d = min(d, hd)
    # hose elbows low on the sides
    e = caps(ax, y, z, .165, .205, 1.142, .197, .196, 1.142, .0205, .0205)
    e = min(e, cyl(ax - .196, sqrt((y - .196)**2 + (z - 1.142)**2), .006, .0245, .002))
    d = min(d, e)
    return d

# ---------------------------------------------------------------- stowed antenna (right side of the pack, x<0)
@njit(**J)
def sd_antenna(x, y, z):
    px, py = -.1985, .283
    r = sqrt((x - px)**2 + (y - py)**2)
    d = cyl(z - 1.300, r, .021, .0155, .003)
    d = min(d, cyl(z - 1.334, r, .016, .0105, .002))
    d = min(d, cyl(z - 1.50, r, .165, .0056 - .0018 * ss(1.40, 1.45, z) - .0012 * ss(1.56, 1.58, z), .001))
    d = min(d, cyl(z - 1.678, r, .018, .0072, .004))
    d = min(d, rbox(x - px - .008, y - py + .004, z - 1.30, .016, .013, .014, .003))
    d = min(d, rbox(x - px - .009, y - py + .004, z - 1.515, .017, .0095, .008, .003))
    return d

# ---------------------------------------------------------------- helmet shell
VN = (0., -cos(0.33), sin(0.33))       # visor opening normal
@njit(**J)
def bubble_r(z):                       # radius of the glass at height z
    dz = z - HC[2]
    if dz >= -.015: return sqrt(max(HR * HR - dz * dz, 0.))
    r0 = sqrt(HR * HR - .015 * .015); t = clamp((-.015 - dz) / .145, 0., 1.)
    return r0 - .021 * t**1.7
@njit(**J)
def sd_bubble(x, y, z):
    dx, dy, dz = x, y - HC[1], z - HC[2]
    if dz > -.015: return sqrt(dx * dx + dy * dy + dz * dz) - HR
    return sqrt(dx * dx + dy * dy) - bubble_r(z)
@njit(**J)
def sd_helmet(x, y, z):
    ax = abs(x); dy, dz = y - HC[1], z - HC[2]
    b = sd_bubble(x, y, z)
    pl = dy * VN[1] + dz * VN[2]                  # + toward visor
    edge = pl + .012 - .055 * ss(.0, .16, -dz) * 1.0      # opening plane, sweeps forward low at the cheeks
    edge = pl - .010 - .040 * ss(.02, .15, -dz)
    th = .0125 + .0055 * ss(-.02, -.16, pl)
    shell = smax(b - th, edge, .007); shell = max(shell, -(b - .0025))
    # rim band around the opening
    rim = max(abs(edge + .011) - .0125, abs(b - .0105) - .0065); rim = smax(abs(edge + .011) - .0125, abs(b - .0095) - .0080, .006)
    d = min(shell, rim)
    # crown keel running front to back
    if pl < -.02:
        kw = .030 - .010 * ss(-.03, -.16, pl)
        d = smin(d, smax(b - th - .0065, max(ax - kw, edge + .022), .007), .005)
    # occipital vent block
    vb = rbox(x, y - .158, z - 1.672, .052, .020, .034, .010); d = smin(d, vb, .012)
    n = clamp(float(round((z - 1.672) / .0135)), -1., 1.)
    d = max(d, -rbox(x, y - .180, z - 1.672 - n * .0135, .036, .012, .0033, .0025))
    d = smax(d, 1.592 - z, .003)
    # ear pivots
    pr = sqrt((y + .004)**2 + (z - 1.728)**2)
    d = min(d, cyl(ax - .1845, pr, .0075, .0285, .0035))
    d = max(d, -max(abs(pr - .020) - .0012, .190 - ax)) if ax > .16 else d
    # lamp pods
    d = min(d, sd_lamp(ax, y, z))
    # sun-visor hinge bar over the brow
    return d
@njit(**J)
def sd_lamp(ax, y, z):
    # slim pod lying fore-aft above the ear pivot
    ly, lz, lx = y + .035, z - 1.775, ax - .1985
    ly2 = ly; q = rbox(lx, ly, lz, .0145, .056, .0205, .012)
    q = smax(q, -(ly + .052), .003)
    # front bezel recess
    q = max(q, -rbox(lx, ly + .052, lz, .0098, .0055, .0155, .007))
    arm = rbox(ax - .183, y + .012, z - 1.752, .008, .020, .018, .004)
    fin = 1.
    for i in range(4): q = max(q, -rbox(lx - .0145, ly - .012 - i * .0085, lz, .003, .0018, .013, .0008))
    return min(q, arm)

# ---------------------------------------------------------------- chest pieces
@njit(**J)
def hut_front_y(x, z):
    a = knots(z, HZ, HA); f = knots(z, HZ, HF); return -.008 - (f - .008) * max(1 - abs(x / a)**2.5, 0.)**(1 / 2.5) - .0055
@njit(**J)
def sd_chest(x, y, z):
    ax = abs(x)
    # display and control module, tilted up so the wearer can read it with a mirror
    c, s = cos(-.22), sin(-.22); y1, z1 = y + .197, z - 1.300
    yy, zz = y1 * c - z1 * s, y1 * s + z1 * c
    d = rbox(x, yy, zz, .070, .030, .044, .012)
    d = smax(d, -(rbox(x + .018, yy + .031, zz - .006, .036, .004, .024, .004)), .0015)
    for i in range(3):
        kx = .036 + (i % 2) * .0; kz = .024 - i * .0225
        r = sqrt((x - .043)**2 + (zz - kz)**2)
        d = min(d, cyl(yy + .034, r, .009, .0078 - .0008 * (cos(14 * atan2(zz - kz, x - .043)) > 0), .0015))
    for i in range(4): d = min(d, rbox(x + .043 - i * .0165, yy + .031, zz + .030, .0058, .003, .0045, .0015))
    # guards
    d = min(d, rbox(ax - .064, yy + .030, zz, .004, .012, .034, .004))
    d = min(d, rbox(x, yy - .030, zz, .080, .012, .050, .008))
    # hose bayonets
    bx, bz = .115, 1.232; by = hut_front_y(.115, 1.232)
    nx, ny, nz = .45, -.875, -.18; h, r = rev(ax, y, z, bx, by, bz, nx, ny, nz)
    e = cyl(h - .004, r, .014, .0262, .003); e = min(e, cyl(h - .018, r, .013, .0205, .003))
    e = max(e, -max(abs(h - .009) - .0016, .0245 - r))
    ca = atan2(z - bz, ax - bx)
    e = min(e, cyl(h - .026, r, .005, .0225 - .0022 * (cos(8 * ca) > .55), .0015))
    return min(d, e)

# ---------------------------------------------------------------- boots (left; centre x=.089)
BY = np.array([-.245, -.238, -.215, -.18, -.12, -.06, .0, .06, .10, .118, .126])
BW = np.array([.012, .030, .047, .0565, .0605, .0575, .0525, .0515, .0465, .034, .012])
BX = np.array([-.006, -.006, -.005, -.003, .001, .003, .002, .0, .0, .0, .0])
BTY = np.array([-.245, -.22, -.18, -.13, -.09, -.04, .02, .126])
BT = np.array([.050, .070, .084, .094, .110, .136, .16, .16])
@njit(**J)
def boot_plan(x, y):
    w = knots(y, BY, BW); cx = .089 + knots(y, BY, BX)
    # distance-like in plan
    e = superell(x - cx, 0., w, 1., 2.); yy = max(-.238 - y, y - .120)
    return smax(abs(x - cx) - w, yy, .02)
@njit(**J)
def boot_lift(y): return .55 * max(-y - .165, 0.)**1.35 + .25 * max(y - .085, 0.)**1.4      # toe spring and heel bevel
@njit(**J)
def boot_shell(x, y, z):                                       # upper without soles and overlays
    pl = boot_plan(x, y); top = knots(y, BTY, BT); cx = .089 + knots(y, BY, BX); w = knots(y, BY, BW)
    lx = (x - cx) / w; crown = top - .040 * min(abs(lx), 1.3)**2.3 * ss(.0, .06, top)
    up = smax(pl + .006 + .10 * max(z - .05, 0.), z - crown, .038)
    ay = .036 - .034 * (z - .104); r = sqrt((x - .089)**2 + ((y - ay - .004) * .94)**2)
    R = .0645 + .0095 * ss(.13, .25, z) + .003 * exp(-((z - .105) / .03)**2)
    # ankle bellows: four soft pleats, deepest at the front and back where the joint folds
    fb = .55 + .45 * abs(y - ay) / max(r, .02); q = (z - .118) / .0165
    if 0. < q < 4.: R += .0034 * fb * (abs(sin(pi * q))**.7 - .35)
    return smin(up, smax(r - R, -(z - .05), .02), .045)
@njit(**J)
def boot_toecap(x, y, z): return y + .158 + .35 * abs(x - .089) * abs(x - .089) / .05 + .30 * (z - .05)   # <0 inside the cap
@njit(**J)
def boot_strap(x, y, z, k):
    if k == 0: return abs((y + .036) * .62 + (z - .114) * .78) - .0125
    return abs(z - .204 - (y - .030) * .08) - .0125
@njit(**J)
def sd_boot(x, y, z):
    pl = boot_plan(x, y); cx = .089 + knots(y, BY, BX); d = boot_shell(x, y, z); zl = z - boot_lift(y)
    r = sqrt((x - .089)**2 + (y - .032)**2)
    d = smax(d, z - .262, .006)
    d = smin(d, smax(d - .0075, abs(z - .245) - .0155, .007), .004)                                  # padded collar
    d = smin(d, smax(d - .0052, max(boot_toecap(x, y, z), -(z - .03)), .004), .002)                  # moulded toe cap
    d = smin(d, smax(d - .0042, max(max(.066 - y, z - .118 + .4 * abs(x - .089)), -(z - .03)), .004), .002)   # heel counter
    for k in range(2):
        st = boot_strap(x, y, z, k); d = smin(d, smax(d - .0040, st, .0025), .0015)
        if k == 0: bx, by, bz = .089 + .0545, -.022, .1065
        else: bx, by, bz = .089 + .0735, .026, .204
        u, v, w = x - bx, y - by, z - bz; c, q = (.84, .54) if k == 0 else (1., 0.)
        d = min(d, max(rbox(u * c + w * q, v, w * c - u * q, .0055, .0165, .0155, .0030), -rbox(u * c + w * q - .0055, v + .001, w * c - u * q, .0022, .0095, .0085, .002)))
    # rand
    d = smin(d, smax(pl - .0010, zl - .056 + .10 * abs(y + .05) * 0., .008), .003); d = smax(d, .02 - z, .003)
    # midsole: thick, slightly flared, waisted by one groove
    bulge = .0085 - .22 * abs(zl - .030)
    mid = smax(pl - bulge, abs(zl - .0295) - .0115, .0045); mid = max(mid, -max(abs(zl - .0335) - .0014, -(pl - bulge + .0030)))
    d = min(d, mid)
    # outsole: big chevron lugs that wrap onto the sidewall
    ph = y + .06 + .42 * abs(x - cx) * (1. if y < .02 else -1.); n = float(round(ph / .0315)); g = abs(ph - n * .0315) - .0110
    lug = smax(smax(pl - .0075, abs(zl - .0105) - .0105, .003), g, .002)
    lug = max(lug, (.0042 - abs(x - cx)) if abs(y + .115) < .075 else lug)
    side = smax(smax(abs(pl - .004) - .0065, abs(zl - .0165) - .0115, .002), g + .0012, .002)                 # lug shoulders on the wall
    base = smax(pl - .0045, abs(zl - .0165) - .0065, .003)
    d = min(d, min(base, min(lug, side)))
    return max(d, -z)

# ---------------------------------------------------------------- glove (left)
F0 = np.array([  # finger bones: a, b, c, tip (x,y,z); fanned a few mm off the skeleton so the padded fingers clear each other
    [[.842, .0315, 1.440], [.900, .0300, 1.439], [.934, .0292, 1.439], [.975, .0288, 1.437]],
    [[.844, .0590, 1.442], [.903, .0592, 1.441], [.937, .0595, 1.441], [.982, .0598, 1.439]],
    [[.842, .0865, 1.441], [.897, .0880, 1.441], [.928, .0890, 1.441], [.969, .0900, 1.439]],
    [[.834, .1110, 1.438], [.887, .1150, 1.439], [.914, .1170, 1.439], [.948, .1190, 1.437]]])
FR = np.array([.0156, .0160, .0154, .0140])
TH = np.array([[.772, .028, 1.424], [.800, .012, 1.399], [.839, -.008, 1.377], [.881, -.028, 1.354]])
@njit(**J)
def sd_glove_body(x, y, z):
    # palm: superelliptic slab, thicker at the heel
    t = clamp((x - .755) / .10, 0., 1.)
    hw = mix(.0425, .0585, ss(0., .8, t)); hh = mix(.0355, .0255, ss(0., 1., t)); cy = mix(.066, .0730, t); cz = mix(1.440, 1.4405, t)
    d = superell(y - cy, z - cz, hw, hh, 2.7); d = smax(d, abs(x - .800) - .056, .02)
    # thenar and hypothenar pads
    d = smin(d, caps(x, y, z, .775, .038, 1.424, .815, .032, 1.420, .019, .0165), .022)
    d = smin(d, caps(x, y, z, .775, .092, 1.426, .825, .098, 1.429, .017, .013), .02)
    # knuckle guard on the back of the hand
    return d
@njit(**J)
def sd_glove_plate(x, y, z):        # moulded back-of-hand guard: one shield, three finger tabs, a raised centre rib
    top = 1.4405 + .0270 - .0085 * ((y - .073) / .050)**2 + .0035 * ss(.85, .78, x)
    o = rbox2(x - .8035, y - .0725, .0300, .0405 - .10 * (.8035 - x) * .8, .010)
    d = smax(o, abs(z - top) - .0060, .0030)
    d = smax(d, -smax(rbox2(x - .8035, y - .0725, .0225, .0315 - .08 * (.8035 - x), .007), -(z - top - .0042), .002), .0015)
    for i in range(3):
        yy = .0445 + i * .0275; t2 = 1.4405 + .0262 - .0085 * ((yy - .073) / .050)**2 - .10 * max(x - .85, 0.)
        d = min(d, smax(rbox2(x - .8495, y - yy, .0125, .0098, .0045), abs(z - t2) - .0050, .0025))
    return d
@njit(**J)
def finger(x, y, z, a, b, c, e, r, seg):
    d1 = caps(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], r * 1.04, r)
    d2 = caps(x, y, z, b[0], b[1], b[2], c[0], c[1], c[2], r, r * .97)
    d3 = caps(x, y, z, c[0], c[1], c[2], e[0], e[1], e[2], r * .97, r * .93)
    return min(d1, min(d2, d3))
@njit(**J)
def sd_glove(x, y, z):
    d = sd_glove_body(x, y, z)
    f = 1.
    for i in range(4):
        q = finger(x, y, z, F0[i, 0], F0[i, 1], F0[i, 2], F0[i, 3], FR[i], 0)
        if q < .02:
            # convolutes: rings of fabric gathered at each joint, on the back; flat on the palm side
            up = ss(-.006, .006, z - 1.440)
            for j in range(1, 3):
                k = x - F0[i, j, 0]
                w = exp(-(k / .0098)**2); q -= .0021 * w * (.35 + .65 * cos(k * 2 * pi / .0068)) * up - .0012 * w * (1 - up)
            # rubber thimble
            tc = x - (F0[i, 3, 0] - .0225); q = smin(q, smax(q - .0016, -tc, .0008), .0006) if tc > -.006 else q
            sy = y - F0[i, 3, 1]; q = min(q, smax(q - .0022, rbox2(x - (F0[i, 1, 0] + F0[i, 2, 0]) * .5, sy, .0085, .0080, .003), .0012)) if z > 1.440 else q
        f = smin(f, q, .003)
    d = smin(d, f, .010)
    q = finger(x, y, z, TH[0], TH[1], TH[2], TH[3], .0176, 1)
    if q < .02:
        ux, uy, uz = .036 / .046, -.0185 / .046, -.0205 / .046
        t = (x - TH[2, 0]) * .76 + (y - TH[2, 1]) * -.44 + (z - TH[2, 2]) * -.47
        w = exp(-(t / .008)**2); q -= .0012 * w * (.5 + .5 * cos(t * 2 * pi / .0056))
        if t > .018: q -= .0016 * ss(.018, .0192, t)
    d = smin(d, q, .014)
    d = min(d, smin(d, sd_glove_plate(x, y, z), .0015))
    # cuff: soft gauntlet with two gathered rings
    r = sqrt((y - .066)**2 + (z - 1.4405)**2)
    R = .0425 + .0115 * ss(.778, .728, x) + .0022 * cos((x - .742) * 2 * pi / .0125) * ss(.722, .728, x) * ss(.775, .765, x)
    cu = smax(r - R, abs(x - .7415) - .032, .006); d = smin(d, cu, .012)
    # strap
    s2 = smax(r - R - .0028, abs(x - .766) - .0085, .0015); s3 = smax(d - .003, abs(x - .766) - .0085, .0015); d = min(d, s3)
    d = min(d, rbox(x - .766, y - .066, z - (1.4405 + .0480), .0112, .0145, .0040, .0018))
    return d

# ---------------------------------------------------------------- knee and shin guard (left)
@njit(**J)
def sd_knee(x, y, z):
    cx = .089; dx = x - cx
    # base cylinder around the knee, r ~ .097
    r = sqrt(dx * dx + (y - .002)**2); a = atan2(dx, -(y - .002)); u = a * .095; v = z - .531
    dome = .099 + .017 * max(1 - (u / .085)**2, 0.) * max(1 - (v / .100)**2, 0.) + .0
    o = rbox2(u, v, .0565 - .10 * max(-v, 0.) * .25, .078, .034)
    d = smax(r - dome - .008, max(o, dome - .008 - r), .006)
    # centre rib pads
    n = clamp(float(round(v / .034)), -1., 1.)
    p = rbox2(u, v - n * .034, .038 - .005 * abs(n), .0125, .008); d = smin(d, smax(r - dome - .0118, max(p, dome - r), .004), .003)
    return d
@njit(**J)
def sd_shin(x, y, z):
    cx = .089; dx = x - cx; cy = .001 + (.532 - z) * .082
    r = sqrt(dx * dx + (y - cy)**2); a = atan2(dx, -(y - cy)); u = a * .08; v = z - .350
    base = .0795 + .012 * ss(.27, .44, z)
    keel = .010 * max(1 - abs(u) / .040, 0.)**.8 * ss(.25, .30, z)
    o = rbox2(u, v, .049 + .06 * v, .083, .024)
    d = smax(r - base - .0085 - keel * .6, max(o, base - .006 - r), .005)
    g = rbox2(u, v - .012, .030 + .05 * v, .052, .012); d = max(d, -max(abs(g) - .0014, -(r - base - .0055 - keel * .6)))
    return d

# ---------------------------------------------------------------- belt, pouches (waist line)
@njit(**J)
def belt_sect(x, y, off): return superell(x, y + .004, .178 + off, .147 + off, 2.35)
@njit(**J)
def sd_belt(x, y, z):
    tz = z - 1.012 + .10 * y * .35; ax = abs(x)
    d = smax(belt_sect(x, y, .010), max(abs(tz) - .0205, -belt_sect(x, y, .001)), .0025)
    # buckle
    d = min(d, rbox(x, y + .164, tz, .031, .0075, .0265, .005))
    d = max(d, -rbox(x, y + .172, tz, .018, .003, .014, .003))
    # rigid stowage loops
    for i in range(2):
        px = .075 if i == 0 else .122; py = -.150 if i == 0 else -.118
        d = min(d, rbox(ax - px, y - py + .0, tz, .006, .013, .0245, .003))
    # hip clip plates
    d = min(d, rbox(ax - .190, y + .004, tz, .0055, .024, .030, .004))
    rr = sqrt((y + .004)**2 + (tz + .036)**2); d = min(d, sqrt(max(abs(rr - .0145), 0.)**2 + (ax - .1935)**2) - .0032)
    return d
@njit(**J)
def sd_pouch(x, y, z):
    # two bellows pouches at the hips toward the back, one slim tool pouch, all soft goods
    d = 1.; tz = 0.
    for i in range(3):
        if i == 0: a, hw, hh, hd, dz = 2.35, .047, .056, .024, -.010     # left hip, back quarter
        elif i == 1: a, hw, hh, hd, dz = -2.35, .047, .056, .024, -.010
        else: a, hw, hh, hd, dz = -.95, .033, .066, .019, -.026
        # centre on belt: angle measured from front, + = left
        sx, sy = sin(a), -cos(a); n = 2.35
        k = 1. / ((abs(sx) / .190)**n + (abs(sy) / .159)**n)**(1 / n)
        cx, cy = sx * k, sy * k - .004
        gx = (abs(sx * k) / .190)**(n - 1) / .190 * (1 if sx > 0 else -1); gy = (abs(sy * k) / .159)**(n - 1) / .159 * (1 if sy > 0 else -1)
        gl = sqrt(gx * gx + gy * gy); gx /= gl; gy /= gl
        px, py, pz = x - cx, y - cy, z - (1.012 + dz - .035 * cy)
        dep = px * gx + py * gy - hd * .85; lat = -px * gy + py * gx
        bul = .006 * max(1 - (lat / hw)**2, 0.) * max(1 - (pz / hh)**2, 0.)
        q = rbox(lat, dep - bul, pz, hw - .10 * max(dep, 0.), hd, hh, .012)
        # bellows pleat on the sides
        if abs(pz) < hh: q = max(q, -(max(abs(dep + .002) - .0022, (hw - .0055) - abs(lat))))
        # flap
        fl = rbox(lat, dep - bul - .0042, pz - hh * .48, hw + .0028, hd + .0008, hh * .56, .012); fl = max(fl, -(q + .0005))
        q = min(q, fl)
        q = min(q, rbox(lat, dep - hd - bul - .003, pz + hh * .10, .0095, .0042, .0105, .0025))
        d = min(d, q)
    return d

# ---------------------------------------------------------------- wrist computer (left forearm, top side when arm hangs = +z in T pose)
@njit(**J)
def sd_wrist(x, y, z):
    x0 = x - .628; yy = y - .058; zz = z - 1.4405
    c, s = cos(.30), sin(.30); y1, z1 = yy * c + zz * s, -yy * s + zz * c     # rolled slightly toward the face
    r = sqrt(yy * yy + zz * zz)
    d = rbox(x0, y1, z1 - .0745, .046, .0315, .0118, .007)
    d = max(d, -rbox(x0 + .006, y1, z1 - .0866, .0315, .0225, .0022, .003))
    for i in range(3): d = min(d, rbox(x0 - .037, y1 - (i - 1) * .0165, z1 - .0868, .0042, .0055, .0022, .0015))
    d = min(d, rbox(x0, y1, z1 - .066, .049, .036, .0075, .005))
    # straps
    for i in range(2):
        q = max(abs(x0 - (.032 if i == 0 else -.032)) - .0088, abs(r - .0685) - .0021); d = min(d, q)
    return d

@njit(parallel=True, fastmath=True, cache=True)
def evalp(part, P, out):
    for i in prange(P.shape[0]):
        x, y, z = P[i, 0], P[i, 1], P[i, 2]
        out[i] = sd(part, x, y, z)
@njit(**J)
def sd(part, x, y, z):
    if part == 0: return sd_hut(x, y, z)
    if part == 1: return sd_pack(x, y, z)
    if part == 2: return sd_antenna(x, y, z)
    if part == 3: return sd_helmet(x, y, z)
    if part == 4: return sd_chest(x, y, z)
    if part == 5: return sd_boot(x, y, z)
    if part == 6: return sd_glove(x, y, z)
    if part == 7: return sd_knee(x, y, z)
    if part == 8: return sd_shin(x, y, z)
    if part == 9: return sd_belt(x, y, z)
    if part == 10: return sd_pouch(x, y, z)
    if part == 11: return sd_wrist(x, y, z)
    if part == 12: return sd_waistring(x, y, z)
    if part == 13: return sd_head(x, y, z)
    if part == 14: return sd_hliner(x, y, z)
    return 1.

PARTS = dict(hut=0, pack=1, antenna=2, helmet=3, chest=4, boot=5, glove=6, knee=7, shin=8, belt=9, pouch=10, wrist=11, waistring=12, head=13, hliner=14)
BOUNDS = dict(
    hut=((-.33, -.24, 1.11), (.33, .20, 1.61)), pack=((-.23, .11, 1.00), (.23, .36, 1.67)), antenna=((-.24, .25, 1.26), (-.17, .32, 1.71)),
    helmet=((-.23, -.22, 1.57), (.23, .21, 1.955)), chest=((-.18, -.26, 1.18), (.18, -.08, 1.37)), boot=((.005, -.275, -.01), (.185, .155, .275)),
    glove=((.700, -.06, 1.32), (1.01, .145, 1.51)), knee=((-.03, -.15, .43), (.21, .03, .63)), shin=((-.02, -.13, .25), (.20, .06, .45)),
    belt=((-.22, -.19, .94), (.22, .18, 1.06)), pouch=((-.28, -.24, .90), (.28, .24, 1.09)), wrist=((.57, -.03, 1.36), (.69, .14, 1.54)),
    waistring=((-.20, -.18, 1.105), (.20, .17, 1.165)), head=((-.11, -.13, 1.575), (.11, .115, 1.86)), hliner=((-.19, -.21, 1.585), (.19, .17, 1.93)))

@njit(parallel=True, fastmath=True, cache=True)
def grid(part, lo, h, nx, ny, nz):
    G = np.empty((nx, ny, nz), np.float32)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz): G[i, j, k] = sd(part, lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)
    return G

def mesh(name, h=.0015):
    from skimage.measure import marching_cubes
    lo, hi = map(np.array, BOUNDS[name]); n = np.ceil((hi - lo) / h).astype(int) + 1
    G = grid(PARTS[name], lo.astype(float), h, *map(int, n))
    v, f, _, _ = marching_cubes(G, 0.); return v * h + lo, f

def grad(name, P, e=4e-4):
    P = P.astype(float); a = np.empty(len(P)); b = np.empty(len(P)); g = np.empty_like(P)
    for k in range(3):
        d = np.zeros(3); d[k] = e; evalp(PARTS[name], P + d, a); evalp(PARTS[name], P - d, b); g[:, k] = (a - b) / (2 * e)
    return g
def value(name, P):
    a = np.empty(len(P)); evalp(PARTS[name], P.astype(float), a); return a

def hut_in(P): return np.array([hut_sec(*map(float, p), 0.) for p in P])
def belt_in(P): return np.array([belt_sect(float(p[0]), float(p[1]), 0.) for p in P])
def bubble_in(P): return np.array([sd_bubble(*map(float, p)) for p in P])
