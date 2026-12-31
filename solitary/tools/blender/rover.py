"""Mule 06, the station's six wheel utility rover.  python3 tools/blender/rover.py [--fast] (fast = no occlusion bake)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props_lib import *
FAST = '--fast' in sys.argv; reset(); k = Kit(6); k.tiny_r = .0135; k.tiny_b = .0125
AX = [1.17, 0.0, -1.17]; RW = 0.37; HX = 0.865; ARM_X, ARM_Y, ARM_L = 0.50, 0.52, 0.44; KX = 0.69; NM = ['FL', 'FR', 'ML', 'MR', 'RL', 'RR']
FLOOR = 0.60; DRV = 0.36
FR = 0.030; CG = 0.0245

# ================================================================ body
k.node('body')
def frame_():
    for s in (1, -1):
        X = .40 * s
        k.tube([(X, .56, -1.55), (X, .56, 1.30), (X * .86, .62, 1.50)], FR, 'graph', 10, fil=.08)
        k.tube([(X, .56, -1.30), (X, .385, -1.08), (X, .385, 1.02), (X, .56, 1.26)], FR * .86, 'graph', 10, fil=.09)
        zs = [-1.02, -.70, -.38, -.06, .26, .58, .90]
        for i, z in enumerate(zs):
            k.strut((X, .40, z), (X, .545, z), .014, 'graph', 6)
            if i < len(zs) - 1: a, b = (.40, .545) if i % 2 else (.545, .40); k.strut((X, a, z + .015), (X, b, zs[i + 1] - .015), .013, 'graph', 6, collar=False)
        # outer sill that carries floor, dampers and cage
        k.tube([(.60 * s, .575, -.56), (.60 * s, .575, .80)], .024, 'graph', 8)
        for z in (-.50, -.05, .30, .74): k.strut((X, .56, z), (.60 * s, .575, z), .018, 'graph', 8)
        # suspension pivots and damper towers
        for z, d in ((AX[0] - ARM_L, 1), (AX[1] - ARM_L, 1), (AX[2] + ARM_L, -1)):
            k.cyl((.415 * s, ARM_Y, z), (.465 * s, ARM_Y, z), .046, 'alu', 14); k.plate([(-.055, .06), (.055, .06), (.04, -.07), (-.04, -.07)], .012, 'alu', m=T(.452 * s, ARM_Y, z) @ R('Y', 90)); k.bolts((.46 * s, ARM_Y + .045, z - .04), (.46 * s, ARM_Y + .045, z + .04), 2, (s, 0, 0), .006)
        for z, zb in ((.98, .84), (-.19, -.19), (-.98, -.80)):
            t = (.62 * s, .985, z); base = [(X, .575, z - .10), (X, .575, z + .10)] if abs(z) > .5 else [(.60 * s, .59, z - .11), (.60 * s, .59, z + .11)]
            for b in base: k.strut(b, (.605 * s, .955, z), .015, 'graph', 8)
            k.plate(k.rrect(.075, .085, .02), .008, 'alu', [(0, -.012, .009)], m=T(.627 * s, .975, z) @ R('Y', 90)); k.plate(k.rrect(.075, .085, .02), .008, 'alu', [(0, -.012, .009)], m=T(.683 * s, .975, z) @ R('Y', 90)); k.box((.064, .012, .06), (.655 * s, 1.012, z), 'alu', .002); k.cyl((.617 * s, .963, z), (.695 * s, .963, z), .011, 'steel', 8)
    for z in (1.30, .73, .10, -.44, -.73, -1.05, -1.52): k.strut((-.40, .56, z), (.40, .56, z), .026 if abs(z) > 1.2 else .020, 'graph', 8)
    for z in (-.9, -.3, .4, .9): k.strut((-.40, .385, z), (.40, .385, z), .018, 'graph', 8)
    k.strut((-.38, .56, .74), (.38, .56, 1.28), .014, 'graph', 6, collar=False); k.strut((.38, .56, -.75), (-.38, .56, -1.04), .014, 'graph', 6, collar=False)
frame_()

def battery():
    for i, z in enumerate((-.33, .33)):
        k.box((.66, .165, .60), (0, .462, z), 'bone', .012, 2); k.box((.60, .03, .54), (0, .372, z), 'darksteel', .006)
        for s in (1, -1):
            for j in range(13): k.box((.030, .125, .010), (.340 * s, .462, z - .24 + j * .04), 'alu', 0, tint=.4)
            k.box((.012, .15, .56), (.334 * s, .462, z), 'graph', .003)
    k.box((.30, .10, .11), (0, .47, 0), 'graph', .01)
    k.box((.70, .012, 1.30), (0, .345, .0), 'alu', .003)  # skid plate
    for s in (1, -1):
        for z in (-.55, -.2, .2, .55): k.bolt((.32 * s, .339, z), (0, -1, 0), .008)
    k.decal('volt', (.3565, .468, .33), (1, 0, 0), .15); k.decal('volt', (-.3565, .468, -.33), (-1, 0, 0), .15); k.decal('hot', (.3565, .468, -.33), (1, 0, 0), .14)
battery()

def floor_():
    # ribbed tread floor: two trays with raised lozenges, kick board
    for s in (1, -1):
        k.box((.54, .012, 1.00), (.305 * s, FLOOR - .006, .30), 'alu', .003, tint=.35)
        for i in range(12): k.box((.46, .005, .010), (.305 * s, FLOOR + .002, -.10 + i * .078), 'alu', 0, tint=.55)
        k.box((.012, .05, 1.0), (.572 * s, FLOOR + .016, .30), 'graph', .003)
        # sloped foot board
        k.box((.50, .010, .24), (.305 * s, FLOOR + .065, .87), 'alu', .003, rot=R('X', -32)); k.box((.44, .02, .03), (.305 * s, FLOOR + .115, .94), 'rubber', .006, rot=R('X', -32))
        # side step between front and middle wheels
        k.box((.13, .018, .30), (.70 * s, .345, .565), 'graph', .004); [k.box((.12, .006, .012), (.70 * s, .356, .455 + i * .044), 'alu', .002) for i in range(6)]
        for z in (.44, .69): k.tube([(.60 * s, .565, z), (.69 * s, .50, z), (.70 * s, .345, z)], .011, 'graph', 6, fil=.03)
        k.box((.01, .012, .24), (.767 * s, .347, .565), 'lime', .002)
floor_()

def seat(x, drv):
    y = FLOOR; z0 = .34
    # pedestal
    for s in (1, -1):
        k.tube([(x + .19 * s, y, z0 - .06), (x + .19 * s, y + .323, z0 - .07), (x + .19 * s, y + .338, z0 - .50), (x + .19 * s, y + .80, z0 - .58)], .0145, 'alu', 8, fil=.05); k.strut((x + .19 * s, y, z0 - .50), (x + .19 * s, y + .335, z0 - .46), .0135, 'alu', 8); k.strut((x + .19 * s, y + .02, z0 - .47), (x + .19 * s, y + .30, z0 - .09), .009, 'alu', 6, collar=False)
        for z in (z0 - .06, z0 - .50): k.lathe([(.035, 0), (.035, .006), (.018, .012)], 'alu', 12, T(x + .19 * s, y, z)); 
    for a, b in ((-.07, .323), (-.50, .338)): k.strut((x - .19, y + b, z0 + a), (x + .19, y + b, z0 + a), .013, 'alu', 8)
    k.strut((x - .19, y + .79, z0 - .578), (x + .19, y + .79, z0 - .578), .013, 'alu', 8)
    # padded cushion, crowned, with piping and webbing slings under it
    def cush(u, v):
        a, b = u * 2 - 1, v * 2 - 1; e = (1 - abs(a) ** 5) * (1 - abs(b) ** 5); q = .010 * abs(sin(v * pi * 4)) ** .6
        return (x + a * .185, y + .345 + .045 * e ** .5 + q * e - .012 * (1 - a * a) * (1 - b * b), z0 - .285 + b * .205)
    k.grid(cush, 10, 20, 'web', ang=70); k.box((.372, .022, .412), (x, y + .339, z0 - .285), 'rubber', .008)
    for i in range(3): k.strap([(x - .19, y + .325, z0 - .16 - i * .13), (x, y + .313, z0 - .16 - i * .13), (x + .19, y + .325, z0 - .16 - i * .13)], .05, .003, 'web_t' if drv else 'web', side=(0, 0, 1))
    # lumbar pad and pack cradle (the suit's backpack sits above it)
    k.box((.36, .17, .035), (x, y + .53, z0 - .525), 'web', .014, 2, rot=R('X', -9)); k.box((.30, .018, .10), (x, y + .635, z0 - .575), 'plastic', .006)
    for s in (1, -1): k.tube([(x + .14 * s, y + .80, z0 - .58), (x + .15 * s, y + .83, z0 - .66), (x + .15 * s, y + .98, z0 - .72)], .010, 'alu', 6, fil=.04); k.box((.05, .13, .025), (x + .15 * s, y + .97, z0 - .70), 'rubber', .008)
    # harness hanging open
    for s in (1, -1): k.strap([(x + .10 * s, y + .80, z0 - .57), (x + .13 * s, y + .60, z0 - .49), (x + .17 * s, y + .45, z0 - .42), (x + .20 * s, y + .44, z0 - .25), (x + .205 * s, y + .30, z0 - .20)], .038, .0025, 'web_t', side=(1, 0, .2), fil=.03); k.box((.045, .06, .012), (x + .206 * s, y + .27, z0 - .20), 'steel', .004, rot=R('Y', 80))
    # folded arm rest
    k.tube([(x + .215 * (1 if x > 0 else -1), y + .40, z0 - .50), (x + .215 * (1 if x > 0 else -1), y + .60, z0 - .49), (x + .215 * (1 if x > 0 else -1), y + .62, z0 - .17)], .011, 'alu', 6, fil=.04); k.box((.045, .03, .24), (x + .215 * (1 if x > 0 else -1), y + .635, z0 - .28), 'rubber', .009, 2)
seat(DRV, True); seat(-DRV, False)

CT = 2.27
def cage():
    for s in (1, -1):
        X = .60 * s
        k.tube([(X, .575, .78), (X * 1.03, 1.12, .80), (X * .97, CT, .40), (X * .97, CT, -.46), (X * 1.02, 1.20, -.56), (X, .575, -.54)], CG, 'bone', 10, fil=.13, seg=5)
        k.strut((X * 1.03, 1.17, .782), (X * 1.02, 1.17, .30), .012, 'graph', 6) if s < 0 else None
        k.strut((X * 1.015, 1.32, -.548), (X * 1.0, .60, -.28), .015, 'bone', 8); k.strut((X * .97, CT, -.10), (X * .985, 1.86, -.50), .013, 'bone', 8)
        # grab handles
        k.tube([(X * 1.02, 1.42, .705), (X * 1.12, 1.42, .72), (X * 1.12, 1.66, .635), (X * 1.0, 1.66, .612)], .009, 'lime', 6, fil=.03)
        for y, z in ((.62, .78), (.62, -.54)): k.lathe([(CG * 1.7, 0), (CG * 1.7, .012), (CG * 1.15, .035), (CG, .05)], 'bone', 10, T(X, y - .03, z)); 
        # foam sleeves on the head-height tubes
        k.tube([(X * .97, CT, .28), (X * .97, CT, -.30)], .036, 'rubber', 10); [k.lathe([(.0365, -.008), (.039, 0), (.0365, .008)], 'lime', 10, T(X * .97, CT, z) @ R('X', 90)) for z in (.2, -.02, -.22)]
    for y, z, x in ((CT, .40, .582), (CT, -.46, .582), (1.52, -.533, .60), (1.17, .795, .618), (.70, .785, .60)): k.strut((-x, y, z), (x, y, z), CG * .86, 'bone', 8)
    k.box((1.02, .10, .05), (0, 1.55, -.515), 'rubber', .02, 2)  # pack rest
    k.strut((-.585, .66, -.545), (.585, 1.48, -.535), .013, 'bone', 8, collar=False); k.strut((.585, .66, -.545), (-.585, 1.48, -.535), .013, 'bone', 8, collar=False)
    for x in (-.2, .2): k.strut((x, CT, .40), (x, CT, -.46), .013, 'bone', 8)
cage()

def roof():
    y = CT + .055
    for s in (1, -1):
        c = .292 * s
        k.box((.555, .016, .90), (c, y, -.03), 'carbon', .004); k.box((.575, .024, .022), (c, y, .43), 'alu', .004); k.box((.575, .024, .022), (c, y, -.49), 'alu', .004)
        for q in (1, -1): k.box((.018, .024, .90), (c + .280 * q, y, -.03), 'alu', .004)
        x0, y0, x1, y1, _ = DEC['solar']; e = .002
        for j in range(2): z = -.03 + (.5 - j) * .435; k.add([(c - .266, y + .0095, z + .212), (c + .266, y + .0095, z + .212), (c + .266, y + .0095, z - .212), (c - .266, y + .0095, z - .212)], [(0, 1, 2, 3)], 'solar', uv=[[(x0 + e, y1 - e), (x1 - e, y1 - e), (x1 - e, y0 + e), (x0 + e, y0 + e)]])
        k.box((.50, .010, .84), (c, y - .014, -.03), 'quilt', .004)
        for z in (-.36, .30): k.box((.04, .035, .03), (c + .2 * s, CT + .028, z), 'alu', .004); k.bolt((c + .27 * s, y + .012, z), (0, 1, 0), .006)
    k.loom([(.02, y - .01, -.48), (.02, CT - .02, -.52), (.56, CT - .06, -.50), (.60, 1.9, -.535), (.60, 1.0, -.59), (.42, .62, -.60)], .007, 'cable_t', fil=.04)
    # light bar
    k.box((1.10, .075, .070), (0, CT + .04, .485), 'graph', .012, 2); k.box((1.12, .012, .11), (0, CT + .085, .475), 'bone', .004)
    for s in (1, -1): k.plate(k.rrect(.09, .10, .015), .008, 'alu', [(0, .02, .008)], m=T(.555 * s, CT + .035, .47) @ R('Y', 90)); k.box((.03, .03, .10), (.53 * s, CT + .01, .43), 'alu', .004)
    for x in (-.42, -.28, .28, .42):
        k.lathe([(.040, 0), (.043, .004), (.043, .016), (.036, .018), (.034, .006), (0, .004)], 'darksteel', 14, T(x, CT + .04, .516) @ R('X', 90), edge=(1,))
    k.decal('cairn_w', (0, CT + .040, .521), (0, 0, 1), .045); k.decal('station_w', (-.13, CT + .040, .521), (0, 0, 1), .17); k.decal('station_w', (.13, CT + .040, .521), (0, 0, 1), .17) if 0 else None
roof()

def console():
    y = FLOOR
    # dash beam panel
    k.box((1.10, .20, .05), (0, 1.075, .815), 'bone', .014, 2, rot=R('X', -12)); k.box((1.02, .015, .09), (0, 1.178, .79), 'graph', .005)
    k.decal('mule', (.30, 1.075, .8415), (0, .2, 1), .26, off=.004); k.decal('n06', (.09, 1.075, .8415), (0, .2, 1), .11, off=.004); k.decal('emblem', (-.36, 1.075, .8415), (0, .2, 1), .13, off=.004)
    for x in (-.50, .50, 0): k.bolts((x, 1.0, .851), (x, 1.15, .819), 2, (0, .2, 1), .006)
    # driver display on a gimballed stalk
    k.tube([(DRV, 1.16, .80), (DRV, 1.24, .78), (DRV, 1.27, .74)], .016, 'graph', 8, fil=.03); 
    with k.at(T(DRV, 1.315, .715) @ R('Y', 180) @ R('X', -28)):
        k.box((.30, .185, .035), (0, 0, 0), 'graph', .010, 2); k.box((.31, .012, .06), (0, .098, .018), 'graph', .004); 
        for i in range(5): k.cyl((-.10 + i * .05, -.080, .016), (-.10 + i * .05, -.080, .026), .010, 'plastic' if i else 'lime', 8)
        for s in (1, -1): k.tube([(.158 * s, -.07, .0), (.172 * s, -.05, .03), (.172 * s, .05, .03), (.158 * s, .07, .0)], .006, 'alu', 6, fil=.015)
    # centre switch panel
    with k.at(T(0, 1.255, .765) @ R('Y', 180) @ R('X', -35)):
        k.box((.25, .15, .045), (0, 0, 0), 'graph', .008); k.decal('keys', (0, .022, .0225), (0, 0, 1), .17); k.decal('gauge', (-.085, -.045, .0225), (0, 0, 1), .045); 
        for i in range(4): k.cyl((-.03 + i * .035, -.047, .02), (-.03 + i * .035, -.047, .036), .005, 'steel', 6); k.lathe([(.009, 0), (.010, .003), (.004, .004)], 'alu', 8, T(-.03 + i * .035, -.047, .0225) @ R('X', 90))
        k.lathe([(.018, 0), (.018, .012), (.014, .016), (0, .016)], 'red', 12, T(.098, .05, .0225) @ R('X', 90))
    # steering column
    k.tube([(DRV, 1.02, .80), (DRV, 1.27, .62), (DRV, 1.47, .455)], .019, 'alu', 10, fil=.05); k.lathe([(.032, 0), (.034, .01), (.034, .05), (.028, .06), (.02, .06)], 'graph', 12, T(DRV, 1.43, .488) @ R('X', -50.5 + 90 - 90), 40)
    k.lathe([(.020, 0), (.030, .008), (.031, .05), (.026, .10), (.020, .16)], 'rubber', 10, T(DRV, 1.17, .695) @ R('X', -51), 60)
    # passenger bar and tablet clamp
    k.tube([(-.52, 1.18, .79), (-.52, 1.33, .70), (-.20, 1.33, .70), (-.20, 1.18, .79)], .013, 'alu', 8, fil=.05); k.tube([(-.46, 1.33, .70), (-.26, 1.33, .70)], .019, 'rubber', 8)
    k.box((.16, .11, .012), (-.36, 1.245, .752), 'plastic', .004, rot=R('X', 35)); 
    # brake / drive pedals at the driver's foot board
    for dx, c in ((-.07, 'rubber'), (.07, 'rubber')): k.box((.075, .012, .12), (DRV + dx, FLOOR + .10, .86), c, .004, rot=R('X', -42)); k.tube([(DRV + dx, FLOOR + .09, .90), (DRV + dx, FLOOR + .03, .95)], .008, 'steel', 6)
    # looms from dash to chassis
    for i, (dx, m) in enumerate(((.02, 'cable'), (.035, 'cable_t'), (.05, 'cable_o'))): k.loom([(dx, 1.0, .84), (dx + .01, .86, .86 + i * .008), (dx * 1.5, .70, .83), (dx * 1.4, .58, .80)], .0065, m, fil=.05)
    k.box((.09, .02, .03), (.036, .86, .852), 'plastic', .005)
console()

def nose():
    # avionics bay with louvred radiator top, sloped face
    y0 = .60; prof = [(-.34, 0), (.34, 0), (.34, .11), (.24, .235), (-.34, .235)]
    k.box((.76, .020, .66), (0, .605, 1.12), 'alu', .004)
    with k.at(T(0, .615, 1.13) @ R('Y', -90)): k.plate([(-.30, 0), (.31, 0), (.31, .10), (.20, .23), (-.30, .23)], .70, 'bone', m=T(0, 0, 0), bev=.012)
    k.box((.60, .012, .44), (0, .851, 1.07), 'graph', .004); [k.box((.56, .020, .007), (0, .862, .875 + i * .0245), 'alu', 0, rot=R('X', 28), tint=.5) for i in range(17)]
    for s in (1, -1): k.box((.018, .03, .44), (.295 * s, .862, 1.07), 'alu', .004)
    # face details
    fr = R('X', -48)  # sloped face orientation helper
    k.decal('n06', (.22, .665, 1.4405), (0, 0, 1), .10, off=.002); k.decal('cairn', (-.24, .667, 1.4405), (0, 0, 1), .062, off=.002); k.decal('nostep', (0, .787, 1.386), (0, .74, .67), .13, off=.003)
    for s in (1, -1):
        k.decal('emblem' if s > 0 else 'emblem', (.3505, .735, 1.10) if s > 0 else (-.3505, .735, 1.10), (s, 0, 0), .15, off=.002); k.decal('barcode', (.3505 * s, .70, .93), (s, 0, 0), .09, off=.002)
        k.bolts((.351 * s, .635, .86), (.351 * s, .635, 1.40), 6, (s, 0, 0), .005); k.bolts((.351 * s, .828, .86), (.351 * s, .828, 1.30), 5, (s, 0, 0), .005)
        k.box((.010, .012, .56), (.352 * s, .785, 1.11), 'teal', .002)
        # tow eyes + corner posts
        k.ring((.30 * s, .555, 1.60), (1, 0, 0), .026, .008, 'red', 12, 6)
        # headlight pods
        k.tube([(.34 * s, .62, 1.46), (.34 * s, .70, 1.53)], .012, 'graph', 6)
        k.box((.165, .115, .085), (.33 * s, .745, 1.52), 'graph', .014, 2); k.box((.175, .012, .115), (.33 * s, .808, 1.53), 'bone', .004); k.box((.150, .100, .012), (.33 * s, .745, 1.566), 'darksteel', .004)
    # bull bar and winch
    k.tube([(-.345, .62, 1.50), (-.50, .60, 1.56), (-.50, .60, 1.40), (-.40, .575, 1.28)], .017, 'graph', 8, fil=.06); k.tube([(.345, .62, 1.50), (.50, .60, 1.56), (.50, .60, 1.40), (.40, .575, 1.28)], .017, 'graph', 8, fil=.06)
    k.tube([(-.42, .56, 1.60), (-.40, .43, 1.60), (.40, .43, 1.60), (.42, .56, 1.60)], .022, 'graph', 10, fil=.07); k.strut((-.42, .56, 1.60), (.42, .56, 1.60), .022, 'graph', 10); k.strut((-.33, .60, 1.49), (-.36, .56, 1.60), .016, 'graph', 8); k.strut((.33, .60, 1.49), (.36, .56, 1.60), .016, 'graph', 8)
    for s in (1, -1): k.strut((.38 * s, .43, 1.60), (.38 * s, .39, 1.05), .015, 'graph', 8)
    k.cyl((-.10, .495, 1.555), (.10, .495, 1.555), .038, 'steel', 14); [k.lathe([(.0385, 0), (.041, .004), (.0385, .008)], 'steel', 10, T(-.09 + i * .0125, .495, 1.555) @ R('Z', -90)) for i in range(15)]
    for s in (1, -1): k.lathe([(0, 0), (.052, 0), (.055, .004), (.055, .026), (.05, .03), (0, .03)], 'graph', 16, T(.10 * s, .495, 1.555) @ R('Z', -90 * s), edge=(1, 3))
    k.box((.10, .09, .09), (.195, .495, 1.55), 'graph', .012); k.box((.09, .05, .012), (0, .495, 1.628), 'alu', .004); k.tube([(0, .495, 1.60), (0, .495, 1.645)], .006, 'steel', 6); k.ring((0, .478, 1.665), (1, 0, 0), .020, .006, 'red', 10, 5)
    k.decal('hazard_t', (-.17, .5615, 1.6235), (0, 0, 1), .22, h=.028, off=.001) 
    # hazard cameras
    for s in (1, -1): k.box((.05, .045, .05), (.17 * s, .845, 1.375), 'bone', .008); k.lathe([(.017, 0), (.018, .012), (.014, .014), (.013, .006), (0, .006)], 'graph', 12, T(.17 * s, .845, 1.40) @ R('X', 90)); k.lathe([(.013, 0), (0, .003)], 'lens', 10, T(.17 * s, .845, 1.407) @ R('X', 90))
    # folded solar blanket strapped on top of the bay
    for i in range(9): dz = .004 * (i % 2); k.box((.60, .0095, .285), (0, .902 + i * .0105, .985 + dz), 'gold' if i % 2 else 'carbon', .002, tint=(i * .37) % 1)
    k.box((.62, .014, .31), (0, .890, .985), 'alu', .004); k.box((.62, .012, .31), (0, 1.001, .985), 'bone', .004); k.decal('cairn', (.20, 1.007, .985), (0, 1, 0), .10, up=(0, 0, -1)); k.decal('station', (-.06, 1.007, .985), (0, 1, 0), .32, up=(0, 0, -1))
    for x in (-.22, .27): k.strap([(x, .875, 1.15), (x, .90, 1.147), (x, 1.010, 1.147), (x, 1.012, .823), (x, .90, .823), (x, .875, .82)], .035, .003, 'web_t', side=(1, 0, 0), fil=.008); k.box((.045, .012, .045), (x, 1.018, 1.06), 'steel', .003)
nose()

BY = .82
def cargo():
    k.box((1.16, .014, 1.02), (0, BY - .007, -1.105), 'alu', .003, tint=.3)
    for i in range(9): k.box((.055, .012, .98), (-.50 + i * .125, BY + .004, -1.105), 'graph' if i in (0, 8) else 'alu', .003, tint=.45 + .05 * (i % 2))
    for z in (-.62, -1.05, -1.52): k.box((1.12, .045, .04), (0, BY - .036, z), 'graph', .004)
    for s in (1, -1):
        for z in (-.70, -1.05, -1.50): k.strut((.40 * s, .575, z), (.50 * s, BY - .03, z), .015, 'graph', 8)
        X = .585 * s
        k.tube([(X, BY - .02, -.60), (X, BY + .25, -.60), (X, BY + .25, -1.61), (X, BY - .02, -1.61)], .0165, 'bone', 8, fil=.05); k.strut((X, BY + .115, -.60), (X, BY + .115, -1.61), .011, 'bone', 6); [k.strut((X, BY, z), (X, BY + .25, z), .011, 'bone', 6) for z in (-.94, -1.28)]
        k.box((.022, .05, 1.02), (X, BY, -1.105), 'graph', .004)
        for z in (-.72, -1.05, -1.40): k.box((.03, .012, .05), (.53 * s, BY + .010, z), 'steel', .003); k.ring((.525 * s, BY + .034, z), (1, .25 * s, 0), .021, .005, 'steel', 12, 5)
        k.decal('tiedown', (X + .012 * s, BY - .001, -.80), (s, 0, 0), .11, off=.0005, h=.040); k.decal('hazard', (X + .012 * s, BY, -1.40), (s, 0, 0), .34, h=.030, off=.0005)
        # rear lamps
        k.box((.075, .10, .045), (.50 * s, BY - .065, -1.63), 'graph', .008)
        # side panel (scuffed livery plate)
        k.plate(k.rrect(.30, .115, .018), .005, 'teal' if s > 0 else 'teal', m=T(X + .008 * s, BY + .183, -1.11) @ R('Y', 90 * s)); k.decal('mule_w', (X + .011 * s, BY + .186, -1.11 + .025 * s), (s, 0, 0), .165); k.decal('n06_w', (X + .011 * s, BY + .186, -1.11 - .095 * s), (s, 0, 0), .07)
    # tail gate, folded up
    k.tube([(-.55, BY, -1.635), (-.55, BY + .20, -1.65), (.55, BY + .20, -1.65), (.55, BY, -1.635)], .0145, 'bone', 8, fil=.04); k.strut((-.55, BY + .10, -1.643), (.55, BY + .10, -1.643), .010, 'bone', 6)
    for x in (-.35, 0, .35): k.strut((x, BY, -1.636), (x, BY + .2, -1.65), .009, 'bone', 6, collar=False)
    k.plate(k.rrect(.46, .10, .015), .005, 'bone', m=T(0, BY + .15, -1.664) @ R('Y', 180)); k.decal('station', (0, BY + .15, -1.667), (0, 0, -1), .36)
    k.strut((-.50, .56, -1.60), (.50, .56, -1.60), .022, 'graph', 10); [k.strut((.40 * s, .56, -1.52), (.40 * s, .56, -1.60), .02, 'graph', 8) for s in (1, -1)]; k.box((.10, .09, .05), (0, .55, -1.625), 'graph', .008); k.cyl((0, .55, -1.64), (0, .55, -1.70), .018, 'steel', 10); k.lathe([(0, 0), (.02, .004), (.026, .02), (.02, .04), (0, .046)], 'steel', 12, T(0, .55, -1.695) @ R('X', -90))
    # tool rack on the left rail: long scoop and geology hammer in rubber clamps
    X = .625
    k.tube([(X, BY + .29, -.66), (X, BY + .29, -1.48)], .0125, 'alu', 8); k.box((.012, .13, .17), (X, BY + .29, -1.55), 'steel', .004, rot=R('Z', 12)); k.box((.02, .05, .05), (X, BY + .29, -.67), 'rubber', .008)
    k.tube([(X + .008, BY + .335, -.70), (X + .008, BY + .335, -1.05)], .010, 'cable_o', 8); k.box((.026, .032, .13), (X + .008, BY + .335, -1.09), 'steel', .006, taper=None)
    for z in (-.80, -1.36): k.box((.045, .075, .028), (X - .012, BY + .30, z), 'rubber', .008)
    # oxygen reserve bottle + water can behind the seats, outboard on the right
    X = -.665
    k.lathe([(0, 0), (.035, .004), (.062, .025), (.068, .05), (.068, .40), (.058, .44), (.03, .462), (.018, .468), (.018, .49), (0, .49)], 'teal', 18, T(X, BY + .06, -.80), 45); 
    for y in (.12, .36): k.lathe([(.0695, 0), (.0725, .003), (.0725, .022), (.0695, .025)], 'steel', 18, T(X, BY + .06 + y - .02, -.80)); k.box((.05, .022, .03), (X + .055, BY + .05 + y, -.80), 'steel', .004)
    k.decal('oxygen', (X - .068, BY + .29, -.80), (-1, 0, 0), .115, bend=.0685, off=.001); k.cyl((X, BY + .545, -.80), (X, BY + .565, -.80), .028, 'red', 10); k.lathe([(.022, 0), (.022, .014), (0, .016)], 'alu', 10, T(X, BY + .53, -.775) @ R('X', 90)); k.loom([(X, BY + .53, -.80), (X + .01, BY + .60, -.72), (-.625, BY + .55, -.60), (-.615, BY + .30, -.575)], .006, 'cable_t', fil=.05)
    # jerry can
    with k.at(T(X - .01, BY + .16, -1.32)):
        k.box((.115, .33, .235), (0, 0, 0), 'bone', .028, 3); k.box((.120, .20, .012), (0, -.02, .05), 'bone', .003, rot=R('X', 0)); k.box((.120, .20, .012), (0, -.02, -.05), 'bone', .003); k.tube([(0, .155, -.08), (0, .20, -.07), (0, .20, .04), (0, .155, .05)], .010, 'graph', 8, fil=.02); k.cyl((0, .155, .085), (0, .185, .085), .022, 'teal', 12); k.decal('water', (-.0575, .02, 0), (-1, 0, 0), .17, off=.004)
        k.strap([(.06, -.03, .125), (-.05, -.03, .122), (-.064, -.03, .10), (-.064, -.03, -.10), (-.05, -.03, -.122), (.06, -.03, -.125)], .03, .003, 'web', side=(0, 1, 0), fil=.02)
    k.box((.10, .012, .60), (X + .02, BY - .012, -1.06), 'alu', .003); [k.box((.06, .06, .010), (X + .05, BY - .04, z), 'alu', .002) for z in (-.82, -1.3)]
    # coiled umbilical on the rear cage
    for i in range(6): k.tube([Vector((.18 + cos(tau * j / 18) * (.115 + .004 * (i % 3)), 1.27 + sin(tau * j / 18) * (.13 + .004 * ((i + 1) % 3)), -.60 - i * .0125)) for j in range(18)], .0075, 'cable_o', 4, closed=True)
    k.box((.05, .02, .13), (.18, 1.40, -.62), 'rubber', .006); [k.strap([(.18 + dx, 1.27 + dy + .03, -.585), (.18 + dx, 1.27 + dy + .03, -.69), (.18 + dx, 1.27 + dy - .03, -.69), (.18 + dx, 1.27 + dy - .03, -.585)], .02, .003, 'web', side=(1, 0, 0), fil=.01) for dx, dy in ((0, -.13),)]
cargo()

def wiring():
    # orange high voltage looms along the rails to each corner, and junction boxes
    for s in (1, -1):
        k.loom([(.24 * s, .50, .62), (.33 * s, .60, .68), (.445 * s, .60, .72), (.455 * s, .585, .73)], .0085, 'cable_o', fil=.04); k.loom([(.24 * s, .50, -.62), (.33 * s, .60, -.62), (.445 * s, .60, -.68), (.455 * s, .585, -.73)], .0085, 'cable_o', fil=.04)
        k.loom([(.43 * s, .60, 1.25), (.435 * s, .60, .2), (.435 * s, .595, -1.40)], .006, 'cable', fil=.02, clips=[((.434 * s, .60, z), (0, 0, 1)) for z in (1.0, .5, 0, -.5, -1.0)])
        k.box((.06, .045, .11), (.46 * s, .628, -.9), 'graph', .008); k.box((.06, .045, .11), (.46 * s, .628, .95), 'graph', .008)
wiring()

# mast (fixed part) rises from the right rear cage post
def mast():
    X, Z = -.655, -.50
    k.tube([(X, 1.30, Z), (X, 2.62, Z)], .0225, 'alu', 10); k.lathe([(.030, 0), (.034, .006), (.034, .03), (.030, .036)], 'graph', 12, T(X, 2.0, Z)); k.lathe([(.024, 0), (.034, .01), (.034, .05), (.026, .06)], 'graph', 12, T(X, 2.57, Z))
    for y in (1.36, 1.80, 2.18): k.box((.07, .035, .065), (X + .022, y, Z), 'graph', .008); k.bolts((X - .018, y, Z + .034), (X + .02, y, Z + .034), 2, (0, 0, 1), .005)
    k.loom([(X + .03, 1.30, Z - .02), (X + .031, 2.52, Z - .012), (X + .01, 2.60, Z - .03)], .005, 'cable', fil=.03, clips=[((X + .03, y, Z - .02), (0, 1, 0)) for y in (1.5, 1.68, 2.05, 2.35)])
    # high gain dish on the left post, fixed gimbal
    Xd = .63; k.tube([(.60, 2.10, -.50), (Xd + .05, 2.16, -.55), (Xd + .05, 2.42, -.55)], .016, 'alu', 8, fil=.05); k.box((.06, .07, .07), (Xd + .05, 2.44, -.55), 'graph', .010)
    with k.at(T(Xd + .05, 2.50, -.55) @ R('Y', 150) @ R('X', -38)):
        k.lathe([(0, .018), (.05, .020), (.10, .031), (.15, .050), (.195, .078), (.200, .080), (.198, .072), (.15, .043), (.10, .022), (.05, .010), (0, .008)], 'white', 24, R('X', 90), 50); k.lathe([(.03, -.03), (.055, .0), (.055, .012)], 'graph', 12, R('X', 90)); k.lathe([(.2005, .076), (.203, .080), (.2005, .084)], 'graph', 24, R('X', 90))
        for i in range(3): a = tau * i / 3 + .5; k.tube([(cos(a) * .15, sin(a) * .15, .05), (cos(a) * .02, sin(a) * .02, .17)], .0035, 'steel', 5)
        k.lathe([(0, .15), (.018, .155), (.026, .175), (.026, .195), (0, .20)], 'graph', 12, R('X', 90))
mast()

# ---- anchors & small moving nodes
k.node('lamp_all', use=True)
for x in (-.42, -.28, .28, .42): k.lathe([(.036, 0), (.030, .006), (0, .009)], 'lamp', 14, T(x, CT + .04, .524) @ R('X', 90))
for s in (1, -1): 
    for dx in (-.035, .035): k.lathe([(.030, 0), (.024, .007), (0, .010)], 'lamp', 14, T((.33 + dx) * s, .745, 1.572) @ R('X', 90))
k.node('brakelamp_all')
for s in (1, -1): k.box((.058, .035, .008), (.50 * s, BY - .045, -1.655), 'brakelamp', .002)
k.node('screen'); x0, y0, x1, y1, _ = DEC['screen']; e = .001
with k.at(T(DRV, 1.315, .715) @ R('Y', 180) @ R('X', -28)): k.add([(-.128, -.058, .0185), (.128, -.058, .0185), (.128, .080, .0185), (-.128, .080, .0185)], [(0, 1, 2, 3)], 'screen', uv=[[(x0 + e, y1 - e), (x1 - e, y1 - e), (x1 - e, y0 + e), (x0 + e, y0 + e)]])
k.node('yoke_base', pos=(DRV, 1.485, .440), rot=R('Y', 180) @ R('X', -38))   # local +Z faces the driver
k.node('yoke', 'yoke_base')
k.lathe([(0, -.02), (.034, -.018), (.038, 0), (.036, .022), (.026, .032), (0, .034)], 'graph', 14, R('X', 90)); k.box((.055, .055, .02), (0, 0, .026), 'teal', .008)
for s in (1, -1):
    k.tube([(.025 * s, 0, .008), (.11 * s, -.018, .010), (.172 * s, -.030, .020)], .012, 'alu', 8, fil=.03); k.tube([(.172 * s, -.075, .010), (.174 * s, -.03, .020), (.166 * s, .06, .030)], [.017, .0195, .017], 'rubber', 10); k.lathe([(.017, 0), (.019, .008), (.012, .018), (0, .020)], 'lime' if s < 0 else 'graph', 10, T(.166 * s, .06, .03) @ R('X', 18)); k.box((.012, .035, .018), (.168 * s, .035, .002), 'red' if s > 0 else 'graph', .003)
k.node('mast_head', pos=(-.655, 2.63, -.50))
k.lathe([(.024, 0), (.040, .006), (.042, .05), (.034, .06), (0, .06)], 'graph', 14); k.box((.27, .115, .13), (0, .125, .01), 'white', .016, 2); k.box((.285, .012, .17), (0, .189, .02), 'bone', .004); k.box((.23, .085, .012), (0, .122, .078), 'graph', .004)
for x, r in ((-.075, .030), (.075, .030), (0, .018)):
    k.lathe([(r * 1.25, 0), (r * 1.3, .006), (r * 1.3, .03), (r * 1.1, .034), (r * 1.02, .018), (0, .016)], 'graph', 16, T(x, .125, .078) @ R('X', 90), edge=(1,)); k.lathe([(r * 1.02, 0), (r * .7, .006), (0, .009)], 'lens', 14, T(x, .125, .095) @ R('X', 90))
k.box((.05, .05, .05), (.16, .12, -.01), 'gold', .006); k.decal('cairn', (0, .125, -.0555), (0, 0, -1), .055); k.tube([(-.15, .13, -.02), (-.175, .13, -.02), (-.175, .30, -.02)], .0045, 'steel', 6, fil=.012)
k.node('whip', pos=(-.55, BY + .24, -1.60)); k.lathe([(.016, 0), (.018, .01), (.014, .05), (.007, .07)], 'rubber', 10); k.tube([(0, .05, 0), (0, .8, -.01), (0, 1.7, -.05)], [.0042, .0032, .002], 'cable', 5); k.add(*[(lambda V: (V, [(0, 1, 2), (3, 5, 4)]))([(0.003, 1.68, -.05), (.003, 1.56, -.045), (.003, 1.60, -.23), (-.003, 1.68, -.05), (-.003, 1.56, -.045), (-.003, 1.60, -.23)])][0], 'lime')
for n, p in (('seat_driver', (DRV, FLOOR, .03)), ('seat_passenger', (-DRV, FLOOR, .03)), ('exit_left', (1.45, 0, .45)), ('exit_right', (-1.45, 0, .45)), ('cargo_0', (.27, BY + .012, -.84)), ('cargo_1', (-.27, BY + .012, -.84)), ('cargo_2', (.27, BY + .012, -1.37)), ('cargo_3', (-.27, BY + .012, -1.37)), ('cam', (0, 1.45, 0))): k.node(n, pos=p)

# ================================================================ running gear (modelled once for front-left, mirrored for the rest)
def build_arm():  # pivot at origin, knuckle at (KX-ARM_X, RW-ARM_Y, ARM_L)
    kx, ky, kz = KX - ARM_X, RW - ARM_Y, ARM_L
    k.cyl((-.035, 0, 0), (.085, 0, 0), .036, 'alu', 12); k.lathe([(0, .0), (.024, 0), (.026, .004), (.026, .012), (0, .014)], 'steel', 12, T(.085, 0, 0) @ R('Z', -90)); k.bolt((.099, 0, 0), (1, 0, 0), .010)
    ol = [(-.045, .040), (0, .052), (.12, .035), (.30, -.045), (.385, -.075), (.385, -.205), (.31, -.175), (.12, -.055), (0, -.050), (-.045, -.034)]
    for x in (.012, .070): k.plate(ol, .009, 'graph', [(.075, -.004, .022, 8), (.150, -.030, .026, 9), (.232, -.073, .029, 9), (.312, -.115, .030, 9)], m=T(x, 0, 0) @ R('Y', -90) @ S(1, 1, 1))
    for z, y in ((.115, .010), (.27, -.05), (.20, -.10)): k.cyl((.012, y, z), (.070, y, z), .011, 'alu', 8)
    # clevis to the kingpin
    k.box((.125, .030, .105), (kx - .075, ky + .072, kz - .012), 'graph', .007); k.box((.125, .030, .105), (kx - .075, ky - .062, kz - .012), 'graph', .007); k.box((.05, .16, .035), (.075, ky + .005, kz - .062), 'graph', .006)
    k.cyl((kx, ky + .055, kz), (kx, ky + .125, kz), .034, 'alu', 14); k.cyl((kx, ky - .085, kz), (kx, ky - .045, kz), .034, 'alu', 14); k.lathe([(.022, 0), (.024, .01), (.02, .02), (0, .022)], 'teal', 12, T(kx, ky + .125, kz)); k.bolts((kx - .02, ky + .0875, kz + .036), (kx + .02, ky + .0875, kz + .036), 2, (0, 0, 1), .005)
    # lower damper lug
    for dx in (-.028, .028): k.plate(k.rrect(.055, .07, .018), .007, 'alu', [(0, .008, .008)], m=T(.155 + dx, -.045, .30) @ R('Y', 90))
    k.box((.10, .02, .06), (.13, -.085, .30), 'graph', .004); k.cyl((.118, -.037, .30), (.192, -.037, .30), .009, 'steel', 8)
    # power loom to the hub motor, with service slack
    k.loom([(-.03, .075, .0), (.045, .070, .06), (.045, .055, .20), (.06, .02, .34), (.09, .075, .42), (.145, .055, .465)], .0085, 'cable_o', fil=0, sides=5, clips=[((.045, .060, .15), (0, 0, 1))]); k.loom([(-.03, .060, -.015), (.030, .062, .05), (.030, .045, .22), (.05, .0, .34), (.08, .03, .43), (.12, .02, .47)], .005, 'cable', fil=0, sides=4)
def build_knuckle():  # origin on the kingpin at axle height, wheel centre at +x
    w = HX - KX
    k.cyl((0, -.045, 0), (0, .055, 0), .030, 'steel', 14); k.box((.06, .085, .075), (.028, 0, 0), 'graph', .008)
    k.lathe([(0, 0), (.075, 0), (.098, .008), (.102, .016), (.102, .085), (.095, .092), (.06, .098)], 'graph', 16, T(.045, 0, 0) @ R('Z', -90), edge=(1, 2, 4)); [k.lathe([(.102, 0), (.112, .002), (.112, .006), (.102, .008)], 'alu', 14, T(.066 + i * .016, 0, 0) @ R('Z', -90)) for i in range(4)]
    k.cyl((.12, 0, 0), (w + .02, 0, 0), .045, 'steel', 14)
    for i in range(6): a = tau * i / 6; k.bolt((.0455, sin(a) * .062, cos(a) * .062), (-1, 0, 0), .006)
    # steering arm and actuator
    k.box((.03, .020, .12), (-.02, -.02, -.07), 'alu', .005); k.cyl((-.02, -.045, -.12), (-.02, .01, -.12), .012, 'steel', 8)
    k.box((.045, .045, .06), (.05, .102, .035), 'graph', .008); k.loom([(.05, .115, .05), (.03, .15, .055), (-.01, .14, .03)], .0085, 'cable_o', fil=.03)
    # fender: thin composite arc that steers with the wheel
    cx, r0, wd = w, .435, .150
    def fend(off): 
        def f(u, v): a = radians(-62 + 140 * v) * -1; b = u * 2 - 1; r = r0 + off - .030 * abs(b) ** 3.2; return (cx + b * wd, cos(a) * r, sin(a) * r)
        return f
    k.grid(fend(.003), 6, 14, 'bone', ang=60); k.grid(lambda u, v: fend(-.001)(1 - u, v), 6, 14, 'graph', ang=60)
    for v in (0, 1): k.tube([fend(.001)(u / 6, v) for u in range(7)], .0045, 'graph', 5)
    for u in (0, 1): k.tube([fend(.001)(u, v / 14) for v in range(15)], .0045, 'graph', 5)
    k.grid(lambda u, v: fend(.0045)(.72 + .10 * u, .02 + .96 * v), 1, 14, 'teal', ang=60)
    for v, z in ((.28, .10), (.64, -.12)): p = fend(-.004)(.16, v); k.tube([(.04, .05, z * .4), (.03, .26, z * 1.1), p], .010, 'graph', 6, fil=.06); k.box((.05, .006, .05), fend(-.003)(.18, v), 'alu', .002, rot=R('X', degrees_at(v)))
def degrees_at(v): return -(-62 + 140 * v)
def build_wheel():
    r = k.rng; W = .128
    def sec(t):  # carcass cross-section: bead -> shoulder -> crown -> shoulder -> bead
        a = (t * 2 - 1); x = W * math.copysign(abs(a) ** .62, a) * (1 - .22 * max(0, abs(a) - .72) / .28); q = max(0, (abs(a) - .30) / .70); return x, .357 - .118 * q ** 1.9
    # woven spring shell and real spring strands on top of it
    n = 84; k.grid(lambda u, v: (lambda s: (s[0], cos(tau * u) * (s[1] - .004), sin(tau * u) * (s[1] - .004)))(sec(v)), 36, 8, 'mesh', closed_u=False, ang=80, uv=(0, 0, 92, 17))
    for fam in (1, -1):
        for i in range(18):
            a0 = tau * i / 18; k.tube([(lambda s, a: (s[0], cos(a) * s[1], sin(a) * s[1]))(sec(j / 6), a0 + fam * (j / 6 - .5) * .62) for j in range(7)], .0036, 'wire', 3, caps=False, ang=80, tint=r.random())
    # chevron grousers: titanium cleats riveted through the weave
    N = 20
    for i in range(N):
        a0 = tau * (i + .5) / N
        for s in (1, -1):
            pts = []
            for j in range(4): f = j / 3; x, rr = sec(.5 + s * (.012 + .345 * f)); a = a0 + .135 * f; pts.append((x, rr, a))
            V, F = [], []
            for j, (x, rr, a) in enumerate(pts):
                h = .0165 * (1 - .35 * (j / 3) ** 2); hw = .0125 / rr; tw = .0070 / rr
                for da, dr in ((-hw, -.002), (hw, -.002), (tw, h), (-tw, h)): V.append((x, cos(a + da) * (rr + dr), sin(a + da) * (rr + dr)))
            for j in range(3):
                for q in range(4): F.append((j * 4 + q, j * 4 + (q + 1) % 4, j * 4 + 4 + (q + 1) % 4, j * 4 + 4 + q) if s > 0 else (j * 4 + 4 + q, j * 4 + 4 + (q + 1) % 4, j * 4 + (q + 1) % 4, j * 4 + q))
            F += [(3, 2, 1, 0), (12, 13, 14, 15)] if s > 0 else [(0, 1, 2, 3), (15, 14, 13, 12)]
            k.add(V, F, 'ti', 40, edge={i2 for i2 in range(12) if i2 % 4 == 2})
    X = R('Z', -90)  # lathe axis along +x
    # rim barrel with bead clamps
    k.lathe([(.205, -.105), (.236, -.112), (.240, -.106), (.240, -.092), (.222, -.086), (.214, -.05), (.214, .05), (.222, .086), (.240, .092), (.240, .106), (.236, .112), (.205, .105), (.200, .06), (.200, -.06), (.205, -.105)], 'alu', 28, X, 35, edge=(1, 9))
    for s in (1, -1): 
        for i in range(14): a = tau * i / 14; k.bolt((.110 * s, cos(a) * .222, sin(a) * .222), (s, 0, 0), .0055, washer=False, seg=5)
    k.lathe([(.241, .094), (.247, .096), (.247, .104), (.241, .106)], 'teal', 28, X, 40, edge=(1,))
    # dished web disc with lightening holes, set outboard
    hol = [(cos(tau * i / 8) * .142, sin(tau * i / 8) * .142, .033, 10) for i in range(8)] + [(cos(tau * (i + .5) / 8) * .172, sin(tau * (i + .5) / 8) * .172, .012, 6) for i in range(8)]
    k.plate([(cos(tau * i / 28) * .203, sin(tau * i / 28) * .203) for i in range(28)], .008, 'graph', hol, m=T(.045, 0, 0) @ R('Y', 90), bev=.002)
    for i in range(8): a = tau * (i + .5) / 8; k.box((.018, .010, .115), (.054, cos(a) * .125, sin(a) * .125), 'graph', 0, rot=R('X', -math.degrees(a) + 90))
    k.lathe([(.085, .045), (.082, .060), (.062, .078), (.058, .092), (.050, .100), (.02, .104), (0, .104)], 'alu', 20, X, 40, edge=(1, 3)); k.lathe([(.034, .1035), (.032, .108), (0, .109)], 'teal', 16, X, 40)
    for i in range(8): a = tau * i / 8; k.bolt((.069, cos(a) * .072, sin(a) * .072), (.8, cos(a) * .6, sin(a) * .6), .008, washer=False)
D0 = .575  # rest length of the coil-over
def build_damper():  # hangs along -Y from the top eye
    k.cyl((-.022, 0, 0), (.022, 0, 0), .017, 'steel', 12); k.cyl((0, -.012, 0), (0, -.04, 0), .012, 'steel', 8); k.cyl((0, -.035, 0), (0, -.32, 0), .021, 'steel', 12); k.lathe([(.022, -.10), (.050, -.098), (.052, -.092), (.045, -.086), (.022, -.084)], 'alu', 16); k.lathe([(.0215, -.200), (.0245, -.198), (.0245, -.185), (.0215, -.183)], 'teal', 12)
    k.cyl((.018, -.05, 0), (.050, -.05, 0), .010, 'alu', 8); k.cyl((.050, -.065, 0), (.050, -.065 - .12, 0), .013, 'teal', 10)
def build_rod(): # grows +Y from the lower eye
    k.cyl((-.020, 0, 0), (.020, 0, 0), .016, 'steel', 12); k.cyl((0, .010, 0), (0, .36, 0), .0085, 'alu', 8); k.lathe([(.010, .045), (.040, .098), (.050, .104), (.052, .110), (.045, .116), (.010, .118)], 'alu', 16); k.lathe([(.0095, .13), (.017, .135), (.017, .17), (.0095, .175)], 'rubber', 10)
def build_spring(): k.spring((0, 0, 0), (0, -(D0 - .212), 0), .037, .0058, 7, 'teal', 8, 3)
first = {}
for i in range(6):
    s = 1 if i % 2 == 0 else -1; ax = i >> 1; d = 1 if ax < 2 else -1; n = NM[i]; piv = (s * ARM_X, ARM_Y, AX[ax] - d * ARM_L); kp = (s * (KX - ARM_X), RW - ARM_Y, d * ARM_L); sc = (s, 1, d)
    def part(name, parent, pos, fn, scale):
        if fn not in first: k.node(name, parent, pos); fn(); first[fn] = name
        else: k.instance(name, first[fn], parent, pos, scale)
    part('arm_' + n, None, piv, build_arm, sc); part('knuckle_' + n, 'arm_' + n, kp, build_knuckle, sc); part('wheel_' + n, 'knuckle_' + n, (s * (HX - KX), 0, 0), build_wheel, (s, 1, 1))
    top = (s * .655, .963, [.98, -.19, -.98][ax]); part('damper_' + n, None, top, build_damper, (s, 1, 1)); part('spring_' + n, 'damper_' + n, (0, -.100, 0), build_spring, (s, 1, 1))
    k.node('damperend_' + n, 'arm_' + n, (s * .155, -.037, d * .30), use=False); part('rod_' + n, None, (s * .655, ARM_Y - .037, piv[2] + d * .30), build_rod, (s, 1, 1))
k.build()
bk = f'{TMP}/rover_bake.png'
if not FAST: k.bake(bk, 2048, dist=.45, tight=.035, samples=int(os.environ.get('SPP', 40)), skydist=1.2)
k.export(f'{ROOT}/assets/models/rover.glb', bk if os.path.exists(bk) and not FAST else None)
