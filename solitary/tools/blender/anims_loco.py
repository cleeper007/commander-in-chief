"""Locomotion for ~170 kg suited mass at 3.71 m/s^2. Feet are planted analytically (they travel at exactly -v), flight arcs are true
Martian parabolas and the hips spring through stance with matched velocity, so nothing slides and hang time is honest."""
import numpy as np
from scipy.interpolate import CubicSpline
from anims_ctl import *
GM = 3.71
TAU = 2*np.pi
def cos(p, ph, n=1): return np.cos(TAU*n*(p-ph))

def foot_track(c, S, off, D, v, T, zf, swing, stance_pitch, xw=.035, dirv=(0, 1), end=(-1., -.9), yaw0=7, swing_yaw=0):
    """swing: [(phase, along, lift, pitch, side)] for phases in (D,1). stance_pitch: [(phase, pitch)] on [0,D]. Everything along travel direction."""
    p = (c.p-off) % 1.0; st = p <= D; zb = zf-v*T*D; ph = [D]+[s[0] for s in swing]+[1.0]; al = [zb]+[s[1] for s in swing]+[zf]; k = v*T
    fz = CubicSpline(ph, al, bc_type=((1, end[0]*k), (1, end[1]*k))); lf = CubicSpline(ph, [0]+[s[2] for s in swing]+[0], bc_type=((1, .15), (1, -.35))); sd = CubicSpline(ph, [0]+[s[4] if len(s) > 4 else 0 for s in swing]+[0], bc_type='clamped')
    pp = [a for a, _ in stance_pitch]+[s[0] for s in swing]+[1.0]; pv = [b for _, b in stance_pitch]+[s[3] for s in swing]+[stance_pitch[0][1]]
    pit = PchipInterpolator(pp, pv)(p); a = np.where(st, zf-k*p, fz(p)); side = np.where(st, 0, sd(p)); sg = SIDE[S]
    c['fx'+S] = xw+side+sg*dirv[0]*a; c['fz'+S] = dirv[1]*a+(0 if abs(dirv[1]) > .5 else 0)+(BALL[2]-.06 if abs(dirv[1]) < .5 else 0); c['fy'+S] = np.where(st, 0, np.maximum(lf(p), 0)); c['fp'+S] = pit; c['fw'+S] = yaw0+np.where(st, 0, swing_yaw*np.sin(np.pi*np.clip((p-D)/(1-D), 0, 1)))

def hop(c, tc, base):
    """hips height for a gait with flight: spring stance + ballistic flight. phase 0 and .5 are touch-downs"""
    T = c.T; h = T/2; tf = h-tc; vy = GM*tf/2; t = (c.t % h); y = np.where(t < tc, -vy*tc/np.pi*np.sin(np.pi*t/tc), vy*(t-tc)-GM*(t-tc)**2/2); c['hy'] = base+y; return vy

def swing_arms(c, amp, el, abd, lead, f0=0, elA=10, bob=6, amp2=None):
    for S, o in (('L', 0), ('R', .5)):
        ph = c.p-o; c['fl'+S] = f0+amp*cos(ph, lead)+.12*amp*cos(ph, lead+.12, 2); c['el'+S] = el+elA*cos(ph, lead+.10)+3*cos(ph, .1, 2)
        c['ab'+S] = abd-bob*spring(np.gradient(np.gradient(c['hy'], c.t), c.t)/GM, 1.15, .45, True, c.T)*.35+2.5*cos(ph, lead+.5); c['tw'+S] = 16+7*cos(ph, lead); c['pr'+S] = 14; c['wf'+S] = 6-7*cos(ph, lead+.18); c['sp'+S] = 4*cos(ph, lead); c['se'+S] = 1.5-1.5*cos(c.p, .30, 2)

def meta(c, D, v, dirv=(0, 1), a=.16, b=.12, **k):
    ct = [dict(foot='L', p0=round(a*D, 4), p1=round(D*(1-b), 4)), dict(foot='R', p0=round(.5+a*D, 4), p1=round(.5+D*(1-b), 4))]
    return dict(loop=True, speed=v, dir=list(dirv), contacts=ct, duty=round(D, 4), events=[dict(t=0.0, p=.0, name='stepL'), dict(t=round(c.T/2, 4), p=.5, name='stepR')], **k)

def walk(v=1.25, T=1.20, D=.60, zf=.41, lean=4.5, base=-.062, arms=19, carry=False, name='walk'):
    c = Ctl(T, loop=True); p = c.p
    for S, o in (('L', 0), ('R', .5)):
        foot_track(c, S, o, D, v, T, zf, [(D+.175*(1-D), zf-v*T*D-.03, .035, 62, .012), (D+.475*(1-D), -.02, .062, 34, .02), (D+.775*(1-D), zf, .052, -8, .008), (D+.915*(1-D), zf+.055, .022, -19, 0)],
                   [(0, -17), (.075, 0), (.30, 0), (.42, 9), (D-.05, 34), (D, 50)], xw=.034)
    c['hy'] = base+.019*cos(p, .295, 2)+.004*cos(p, .1, 1)*0; c['hx'] = .026*np.sin(TAU*(p-.055)); c['hz'] = .012*cos(p, .62, 2)
    c['hyaw'] = -7*cos(p, .02); c['hpit'] = lean*.55+1.0*cos(p, .56, 2); c['hrol'] = 3.2*np.sin(TAU*(p-.03))+.6*np.sin(TAU*2*p)
    c['syaw'] = 11.5*cos(p, .045); c['spit'] = lean*.55+1.3*cos(p, .62, 2); c['srol'] = -3.6*np.sin(TAU*(p-.05)); c['headfollow'] = .22; c['npit'] = 2+1.0*cos(p, .68, 2); c['nrol'] = -.8*np.sin(TAU*(p-.05))
    if not carry:
        swing_arms(c, arms, 27, 23, .53, f0=1, elA=7, bob=5)
    return dict(name=name, c=c, x=meta(c, D, v))

def lope():
    v, T, tc = 2.85, 1.40, .25; D = tc/T; c = Ctl(T, loop=True); p = c.p; zf = .28; hop(c, tc, -.028)
    for S, o in (('L', 0), ('R', .5)):
        foot_track(c, S, o, D, v, T, zf, [(D+.055, zf-v*T*D-.075, .10, 76, .004), (D+.17, -.52, .245, 80, .012), (D+.30, -.30, .30, 62, .016), (D+.43, .12, .285, 30, .012), (D+.56, .43, .235, 4, .004), (.86, .50, .155, -9, 0), (.95, .39, .045, -11, 0)],
                   [(0, -7), (.03, 0), (.085, 0), (.125, 14), (D, 46)], xw=.02, end=(-1.0, -.93))
    c['hx'] = .016*np.sin(TAU*(p+.05)); c['hz'] = -.012*cos(p, .06, 2)
    c['hyaw'] = -10*cos(p, .93); c['hpit'] = 7+3.2*cos(p, .20, 2); c['hrol'] = 3.4*np.sin(TAU*(p+.05))
    c['syaw'] = 17*cos(p, .95); c['spit'] = 5.5+2.6*cos(p, .11, 2); c['srol'] = -4.2*np.sin(TAU*(p+.03)); c['headfollow'] = .28; c['npit'] = 2.5+2.6*cos(p, .16, 2); c['nyaw'] = -1.5*cos(p, .95)
    swing_arms(c, 27, 44, 27, .42, f0=5, elA=13, bob=9); c['flL'] = c['flL']*1.06; c['abR'] = c['abR']+1.5
    return dict(name='lope', c=c, x=meta(c, D, v, a=.12, b=.2, flight=round(T/2-tc, 3)))

def sprint():
    v, T, tc = 4.70, 1.26, .165; D = tc/T; c = Ctl(T, loop=True); p = c.p; zf = .27; hop(c, tc, -.030)
    for S, o in (('L', 0), ('R', .5)):
        foot_track(c, S, o, D, v, T, zf, [(D+.04, zf-v*T*D-.07, .13, 78, 0), (D+.15, -.54, .36, 92, .01), (D+.28, -.38, .44, 86, .014), (D+.41, .06, .40, 50, .010), (D+.54, .44, .335, 12, 0), (D+.66, .57, .25, -6, 0), (.90, .53, .115, -12, 0), (.965, .42, .03, -9, 0)],
                   [(0, -4), (.02, 0), (.055, 2), (.09, 18), (D, 50)], xw=.008, end=(-1.0, -.9))
    c['hz'] = -.03-.012*cos(p, .05, 2); c['hx'] = .01*np.sin(TAU*(p+.05))
    c['hyaw'] = -13*cos(p, .93); c['hpit'] = 13+4*cos(p, .17, 2); c['hrol'] = 3.6*np.sin(TAU*(p+.06))
    c['syaw'] = 23*cos(p, .945); c['spit'] = 9+3*cos(p, .08, 2); c['srol'] = -4.6*np.sin(TAU*(p+.04)); c['headfollow'] = .30; c['npit'] = 1+3*cos(p, .13, 2); c['nyaw'] = -2*cos(p, .945)
    swing_arms(c, 38, 62, 29, .42, f0=6, elA=16, bob=10); return dict(name='sprint', c=c, x=meta(c, D, v, a=.1, b=.25, flight=round(T/2-tc, 3)))

def walk_storm():
    g = walk(v=.82, T=1.36, D=.66, zf=.33, lean=21, base=-.115, arms=10, name='walk_storm'); c = g['c']; p = c.p
    c['hz'] = c['hz']-.05; c['hrol'] = c['hrol']*1.4+2*np.sin(TAU*(3*p+.1))*.4; c['spit'] = c['spit']+5+1.6*np.sin(TAU*(3*p+.3))+1.0*np.sin(TAU*(5*p)); c['syaw'] = c['syaw']*.7-7; c['srol'] = c['srol']+1.5*np.sin(TAU*(2*p+.7))
    c['npit'] = 17+2*np.sin(TAU*(2*p+.2)); c['nyaw'] = -5+2*np.sin(TAU*(p+.4)); c['headfollow'] = .35
    # left forearm shields the visor; right arm braces wide
    c['hwL'] = 1; c['hpxL'] = -.03+.012*np.sin(TAU*(2*p+.1)); c['hpyL'] = 1.72+.018*np.sin(TAU*(3*p+.2)); c['hpzL'] = .345+.012*np.sin(TAU*(2*p+.5)); c['haxL'] = 62; c.space['L'] = 'chest'; F = c.F
    c.hu['L'] = np.stack([np.tile([-.90, .34, .10], (F, 1)), np.tile([.1, .05, 1.], (F, 1))], 1); c['grL'] = .25
    c['abR'] = c['abR']+13; c['elR'] = c['elR']+16; c['grR'] = .55; c['seR'] = c['seR']+5; c['seL'] = 7; c['spL'] = 9
    for S in 'LR': c['fx'+S] = c['fx'+S]+.02
    return g

def walk_back():
    v, T, D = 1.0, 1.12, .62; c = Ctl(T, loop=True); p = c.p; zf = .30
    # travel direction is -Z: "along" is measured backwards, toe lands first
    for S, o in (('L', 0), ('R', .5)):
        foot_track(c, S, o, D, v, T, zf, [(D+.07, zf-v*T*D+.0, .03, -10, .01), (D+.20, .0, .065, 20, .02), (.93, zf+.05, .035, 30, .004)], [(0, 26), (.10, 6), (.2, 0), (D-.12, 0), (D-.02, -10), (D, -12)], xw=.05, dirv=(0, -1), end=(-1, -.9))
    for S in 'LR': c['fz'+S] = c['fz'+S]+.03
    c['hy'] = -.062+.012*cos(p, .3, 2); c['hx'] = .03*np.sin(TAU*(p-.05)); c['hyaw'] = 5*cos(p, .02); c['hpit'] = 5+.8*cos(p, .5, 2); c['hrol'] = 3*np.sin(TAU*(p-.03)); c['syaw'] = -8*cos(p, .04); c['spit'] = 6; c['srol'] = -3*np.sin(TAU*(p-.05)); c['headfollow'] = .2; c['npit'] = 3
    swing_arms(c, -9, 32, 27, .53, f0=4, elA=5, bob=4); return dict(name='walk_back', c=c, x=meta(c, D, v, (0, -1)))

def strafe(sgn):
    v, T, D = .85, .86, .58; c = Ctl(T, loop=True); p = c.p; zf = v*T*D/2
    for S, o in (('L', 0), ('R', .5)):
        lead = (S == 'L') == (sgn > 0); foot_track(c, S, o, D, v, T, zf, [(D+.10, -zf*.75, .035, 14, 0), (D+.21, 0, .06, 10, 0), (.90, zf*.98, .035, 2, 0)], [(0, 0), (.1, 0), (D-.12, 2), (D, 16)], xw=.115, dirv=(sgn, 0), end=(-1, -.6), yaw0=6)
        c['fz'+S] = c['fz'+S]+(.035 if lead else -.045)
    c['hy'] = -.068+.012*cos(p, .3, 2); c['hx'] = sgn*.012*cos(p, .1, 2)+.018*np.sin(TAU*(p-.05)); c['hyaw'] = -sgn*5+2*cos(p, .1); c['hpit'] = 5; c['hrol'] = -sgn*2.5+2.4*np.sin(TAU*(p-.02)); c['syaw'] = sgn*4-3*cos(p, .1); c['spit'] = 5; c['srol'] = -sgn*1-2.4*np.sin(TAU*(p-.05)); c['headfollow'] = .2; c['npit'] = 2
    swing_arms(c, 5, 34, 28, .5, f0=6, elA=4, bob=5); return dict(name='strafe_l' if sgn > 0 else 'strafe_r', c=c, x=meta(c, D, v, (sgn, 0)))

def turn(sgn):
    T, D, w = 1.15, .62, 78*sgn; c = Ctl(T, loop=True); p = c.p; c['headfollow'] = .3
    for S, o in (('L', 0), ('R', .5)):
        q = (p-o) % 1; h = D*T/2; st = q <= D; half = w*h; f = CubicSpline([D, (D+1)/2, 1.0], [-half, 0, half], bc_type=((1, -w*T), (1, -w*T*.6))); ang = np.where(st, half-w*T*q, f(q)) # foot angle relative to the body
        s = np.clip((q-D)/(1-D), 0, 1); sg = SIDE[S]; r = np.array([sg*(BALL[0]+.055), BALL[2]-.03]); a = np.radians(ang); x = r[0]*np.cos(a)+r[1]*np.sin(a); z = -r[0]*np.sin(a)+r[1]*np.cos(a)
        c['fx'+S] = sg*x-BALL[0]; c['fz'+S] = z; c['fw'+S] = sg*ang+7; c['fy'+S] = .06*np.sin(np.pi*s)**1.4; c['fp'+S] = np.where(st, PchipInterpolator([0, .12, D-.14, D], [0, 0, 0, 16])(q), 16*(1-s)**2+6*np.sin(np.pi*s))
    c['hy'] = -.055+.011*cos(p, .3, 2); c['hx'] = .035*np.sin(TAU*(p-.06)); c['hyaw'] = -sgn*4+3*np.sin(TAU*2*p); c['hrol'] = 3*np.sin(TAU*(p-.04)); c['hpit'] = 3; c['syaw'] = sgn*8; c['spit'] = 4; c['srol'] = -3*np.sin(TAU*(p-.06)); c['nyaw'] = sgn*12; c['npit'] = 3
    swing_arms(c, 6, 28, 26, .5, f0=3, elA=4, bob=5); x = meta(c, D, 0); x['speed'] = 0; x['turn'] = round(np.radians(w), 5); return dict(name='turn_l' if sgn > 0 else 'turn_r', c=c, x=x)

def hold_box(c, sway=0.0):
    """two-handed carry in front of the chest; the box rides the chest and trails it slightly"""
    F = c.F
    for S in 'LR':
        sg = SIDE[S]; c['hw'+S] = 1; c.space[S] = 'chest'; c['hpx'+S] = sg*.215; c['hpy'+S] = 1.075+sway; c['hpz'+S] = .375; c['hax'+S] = 24; c.hu[S] = np.stack([np.tile([-sg*.30, .10, .95], (F, 1)), np.tile([-sg*.85, .45, -.2], (F, 1))], 1); c['gr'+S] = .55; c['se'+S] = -1.5; c['sp'+S] = 9

def carry_walk():
    g = walk(v=1.02, T=1.20, D=.63, zf=.345, lean=0, base=-.066, carry=True, name='carry_walk'); c = g['c']; p = c.p; c['syaw'] = c['syaw']*.55; c['spit'] = -5+1.2*cos(p, .6, 2); c['hpit'] = 1+.8*cos(p, .55, 2); c['npit'] = 6; hold_box(c, .010*cos(p, .52, 2)); return g

def ALL(): return [walk(), lope(), sprint(), walk_storm(), walk_back(), strafe(1), strafe(-1), turn(1), turn(-1), carry_walk()]
