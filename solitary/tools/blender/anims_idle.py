"""Standing, air and gesture clips."""
import numpy as np
from anims_ctl import *
TAU = 2*np.pi
BOTH = [dict(foot='L', p0=0, p1=1), dict(foot='R', p0=0, p1=1)]
def X(loop, ev=(), contacts=BOTH, **k): return dict(loop=loop, speed=0, contacts=list(contacts), events=[dict(t=t, name=n) for t, n in ev], **k)
def stand(T, loop=False, lift=0):
    """relaxed suited stance: wide, knees soft, arms held off by the suit's bulk; left foot a little ahead"""
    c = Ctl(T, loop=loop); c['fxL'] = .055; c['fxR'] = .05; c['fzL'] = .135; c['fzR'] = .045; c['fwL'] = 9; c['fwR'] = 15; c['hy'] = -.012; c['hz'] = .0; c['hpit'] = 1.5; c['spit'] = 2.5; c['npit'] = 2; c['hyaw'] = -3; c['headfollow'] = .15; c['ksL'] = 5; c['ksR'] = 6
    c['abL'] = 23; c['abR'] = 24; c['elL'] = 26; c['elR'] = 30; c['flL'] = 0; c['flR'] = 3; c['twL'] = 20; c['twR'] = 22; c['wfL'] = 6; c['wfR'] = 6; c['grL'] = .38; c['grR'] = .42; return c
def reach_to(c, S, pos, finger, palm, w=None, space=None, hax=0, sm=0):
    """pos: [(t,(x,y,z))], finger/palm: [(t,vec)] or vec"""
    f = (lambda ks: c.key('_q', ks).c.pop('_q'));
    for i, a in enumerate('xyz'): c['hp'+a+S] = f([(t, p[i]) for t, p in pos])
    # orientation keys are merged and slerped so a hand never tumbles through a degenerate frame
    ft = finger if isinstance(finger, list) else [(0, finger)]; pt = palm if isinstance(palm, list) else [(0, palm)]; ts = sorted({t for t, _ in ft} | {t for t, _ in pt})
    at = lambda ks, t: np.array([np.interp(t, [k[0] for k in ks], [k[1][i] for k in ks]) for i in range(3)], float); Q = []
    for t in ts: z = nrm(at(ft, t)); y = at(pt, t); y = nrm(y-y.dot(z)*z); Q.append(qfrombasis(np.cross(y, z), y, z))
    if c.loop and len(ts) > 1: ts, Q = [ts[-1]-c.T]+ts+[ts[0]+c.T], [Q[-1]]+Q+[Q[0]] # wrap
    q = np.zeros((c.F, 4))
    for i, t in enumerate(c.t):
        j = max(0, min(np.searchsorted(ts, t, 'right')-1, len(ts)-2)); 
        if len(ts) == 1: q[i] = Q[0]; continue
        u = np.clip((t-ts[j])/(ts[j+1]-ts[j]), 0, 1); q[i] = slerp(Q[j], Q[j+1], u*u*(3-2*u))
    vv = lambda ax: qrot(q, np.array(ax, float))
    c.hu[S] = np.stack([vv([0, 0, 1]), vv([0, 1, 0])], 1); c['hax'+S] = hax if np.isscalar(hax) else f(hax); c['hw'+S] = 1 if w is None else f(w)
    if space: c.space[S] = space

def idle():
    c = stand(4.0, True); c.sin('hx', .013, 1, .1).sin('hy', .0025, 2, .2).sin('hrol', .9, 1, .1).sin('srol', -.9, 1, .07).sin('spit', .7, 1, .55).sin('syaw', 1.4, 1, .32).sin('nyaw', 1.6, 1, .5).sin('npit', .8, 2, .15).sin('abL', .9, 1, .5).sin('abR', .9, 1, .42).sin('flL', 1.3, 1, .7).sin('flR', 1.2, 1, .2).sin('elL', 1.6, 1, .62).sin('elR', 1.5, 1, .1).sin('grL', .05, 1, .3).sin('grR', .05, 1, .8).sin('seL seR', .5, 1, .5)
    return dict(name='idle', c=c, x=X(True))

def shade(c, t0, t1, t2, t3):
    """right glove rises on an arc and shades the visor"""
    H = (-.37, .92, .08); m = (t0+t1)/2; reach_to(c, 'R', [(t0, H), (m, (-.40, 1.28, .36)), (t1, (-.185, 1.735, .275)), (t2, (-.18, 1.73, .28)), ((t2+t3)/2, (-.40, 1.25, .34)), (t3, H)], [(t0, (0, -1, .15)), (m, (-.1, .2, 1)), (t1, (.86, .30, .28)), (t2, (.86, .30, .28)), ((t2+t3)/2, (-.1, -.1, 1)), (t3, (0, -1, .15))], [(t0, (1, 0, 0)), (m, (.7, -.7, 0)), (t1, (.1, -.75, -.4)), (t2, (.1, -.75, -.4)), ((t2+t3)/2, (.7, -.7, 0)), (t3, (1, 0, 0))], w=[(t0, 0), (t0+.3*(t1-t0), .8), (t1, 1), (t2, 1), (t3-.3*(t3-t2), .8), (t3, 0)], space='chest', hax=[(t0, 0), (t1, 38), (t2, 38), (t3, 0)])
    c.key('grR', [(t0, .42), (t1, .10), (t2, .10), (t3, .42)]).key('seR', [(t0, 0), (t1, 9), (t2, 9), (t3, 0)]).key('spR', [(t0, 0), (t1, 7), (t2, 7), (t3, 0)])

def idle_look():
    c = stand(8.0, True)
    c.key('nyaw', [(0, 0), (.7, 0), (1.5, 34), (2.9, 38), (3.9, -30), (5.3, -36), (6.3, -4), (7.2, 0)]).key('syaw', [(0, 0), (.85, 0), (1.8, 13), (3.0, 15), (4.2, -12), (5.4, -14), (6.7, 0)]).key('hyaw', [(0, -3), (1.0, -3), (2.0, 3), (3.1, 3), (4.4, -8), (5.6, -8), (6.9, -3)])
    c.key('npit', [(0, 2), (1.5, 0), (2.4, -4), (3.4, 4), (4.3, -2), (5.1, -9), (5.7, -8), (6.5, 3), (7.4, 2)]).key('nrol', [(0, 0), (2, 3), (3.4, 0), (4.6, -3), (6, 0)])
    c.key('hx', [(0, 0), (1.1, 0), (2.1, .034), (3.2, .034), (4.6, -.036), (5.7, -.036), (7.0, 0)]).key('hy', [(0, -.012), (1.6, -.018), (2.4, -.012), (3.8, -.026), (4.9, -.014), (6.4, -.022), (7.2, -.012)]).key('hrol', [(0, 0), (2.1, 2.4), (3.2, 2.4), (4.6, -2.6), (5.7, -2.6), (7, 0)]).key('srol', [(0, 0), (2.3, -2.6), (3.4, -2.4), (4.8, 2.8), (5.9, 2.6), (7.2, 0)])
    # right hand comes up to shade the visor while looking right
    shade(c, 3.9, 4.75, 5.55, 6.7)
    c.sin('elL', 2, 2).sin('flL', 1.4, 2, .2); c.ease(1.6); return dict(name='idle_look', c=c, x=X(True, hands='R'))

def idle_tired():
    """folded over, gloves braced on the thighs, whole upper body heaving"""
    c = stand(2.4, True); c['fxL'] = .10; c['fxR'] = .10; c['fzL'] = .12; c['fzR'] = .06; c['ksL'] = c['ksR'] = 10; b = np.sin(TAU*c.p); b2 = np.sin(TAU*(c.p-.09))
    c['hy'] = -.105+.008*b; c['hz'] = -.125; c['hpit'] = 27+1.2*b; c['spit'] = 15-4.5*b2; c['npit'] = 26-3.5*b2; c['headfollow'] = .1; c['seL'] = c['seR'] = 5+4*b2; c['spL'] = c['spR'] = 5; c['hx'] = .006*np.sin(TAU*c.p+1)
    for S in 'LR':
        sg = SIDE[S]; reach_to(c, S, [(0, (sg*.175, .700, .205))], (sg*.10, -.75, .66), (0, -.66, -.75), hax=30); c['gr'+S] = .32
    return dict(name='idle_tired', c=c, x=X(True))

def crouch_idle():
    c = stand(4.0, True); c['hy'] = -.42; c['hz'] = -.10; c['hpit'] = 22; c['spit'] = 13; c['npit'] = 2; c['fxL'] = .085; c['fxR'] = .07; c['fzL'] = .25; c['fzR'] = -.10; c['fpR'] = 30; c['ksL'] = 12; c['ksR'] = 13; c['fwL'] = 12
    c.sin('hy', .006, 1, .1).sin('spit', 1.2, 1, .3).sin('hx', .008, 1, .5).sin('nyaw', 2, 1, .2)
    reach_to(c, 'L', [(0, (.20, .67, .30))], (.0, -.25, 1), (0, -1, -.2), hax=22); c['grL'] = .3; c['flR'] = 24; c['abR'] = 28; c['elR'] = 48; c.sin('elR', 2, 1, .4); return dict(name='crouch_idle', c=c, x=X(True))

def look_up():
    c = stand(4.4); c.key('npit', [(0, 2), (.25, 6), (1.0, -34), (2.0, -38), (3.0, -36), (3.9, 2)]).key('spit', [(0, 2.5), (.3, 5), (1.2, -10), (3.0, -11), (3.9, 2.5)]).key('hpit', [(0, 1.5), (1.2, -3), (3.0, -3), (3.9, 1.5)]).key('hz', [(0, 0), (1.2, .03), (3.0, .03), (3.9, 0)]).key('nyaw', [(0, 0), (1.2, 4), (2.2, -8), (3, -6), (3.9, 0)])
    shade(c, .3, 1.15, 3.0, 4.0)
    c.key('abL', [(0, 23), (1.3, 29), (3, 28), (4, 23)]).key('flL', [(0, 0), (1.3, -7), (3, -6), (4, 0)]).ease(1.8); return dict(name='look_up', c=c, x=X(False))

def wave():
    c = stand(3.4); t = c.t; osc = np.where((t > .85) & (t < 2.55), np.sin(TAU*1.45*(t-.85)), 0)
    c.key('abR', [(0, 24), (.18, 19), (.85, 122), (2.55, 124), (3.1, 28), (3.4, 24)]).key('flR', [(0, 3), (.2, -3), (.85, 22), (2.5, 22), (3.1, 6), (3.4, 3)]).key('elR', [(0, 30), (.2, 40), (.85, 50), (2.55, 48), (3.0, 40), (3.4, 30)]).key('twR', [(0, 22), (.8, -78), (2.5, -78), (3.1, 22)]).key('grR', [(0, .42), (.7, .05), (2.5, .05), (3.1, .42)]).key('seR', [(0, 0), (.8, 13), (2.5, 13), (3.1, 0)])
    c['elR'] = c['elR']+27*osc; c['wdR'] = 10*np.roll(osc, 2); c['srol'] = c['srol']+1.6*np.roll(osc, 3); c.key('srol', [(0, 0), (.8, 5), (2.5, 5), (3.2, 0)], add=True).key('hx', [(0, 0), (.8, .024), (2.5, .024), (3.2, 0)]).key('nyaw', [(0, 0), (.5, -5), (2.6, -4), (3.2, 0)]).key('npit', [(0, 2), (.8, -5), (2.5, -5), (3.2, 2)]); c['elL'] = c['elL']+3*np.roll(osc, 4)*.5
    c.lag('abR flR', 2.2, .7, .8).ease(1.3); return dict(name='wave', c=c, x=X(False, hands='R'))

def wrist_check():
    """left forearm comes up across the chest in front of the visor, right hand taps the screen twice, a beat to read, then lowers"""
    c = stand(4.2); T = c.t
    L0 = (.36, .95, .05); Lu = (.02, 1.41, .385); reach_to(c, 'L', [(0, L0), (.14, (.37, .95, .06)), (.80, Lu), (3.15, (.02, 1.405, .385)), (3.9, L0)], [(0, (.13, -.92, .36)), (.10, (.13, -.92, .36)), (.80, (-.93, .24, .12)), (3.15, (-.93, .24, .12)), (3.95, (.13, -.92, .36))], [(0, (-.77, -.33, -.56)), (.10, (-.77, -.33, -.56)), (.80, (.10, -.72, .66)), (3.15, (.10, -.72, .66)), (3.95, (-.77, -.33, -.56))], w=[(0, 0), (.42, 1), (3.35, 1), (4.1, 0)], space='chest', hax=[(0, 0), (.7, 26), (3.2, 26), (4, 0)])
    R0 = (-.35, .96, .09); h = (.035, 1.47, .470); tap = (.045, 1.443, .440); off = (-.03, 1.46, .490)
    reach_to(c, 'R', [(0, R0), (.35, R0), (1.02, off), (1.22, tap), (1.36, h), (1.62, off), (1.80, (.075, 1.44, .443)), (1.95, h), (2.5, (-.07, 1.36, .47)), (2.75, (-.075, 1.355, .465)), (3.5, R0)], [(0, (-.1, -.89, .45)), (.35, (-.1, -.89, .45)), (1.0, (.72, -.10, -.30)), (2.6, (.72, -.10, -.30)), (3.5, (-.1, -.89, .45))], [(0, (.74, -.37, -.56)), (.35, (.74, -.37, -.56)), (1.0, (.1, -.75, -.7)), (2.6, (.1, -.75, -.7)), (3.5, (.74, -.37, -.56))], w=[(0, 0), (.35, 0), (.75, 1), (2.85, 1), (3.6, 0)], space='chest', hax=[(0, 0), (1, 14), (2.7, 14), (3.6, 0)])
    c.key('grR', [(0, .42), (.8, .55), (2.7, .5), (3.6, .42)]).key('grL', [(0, .38), (.7, .55), (3.2, .5), (4, .38)]).key('npit', [(0, 2), (.25, 3), (.85, 13), (3.0, 13), (3.7, 2)]).key('nyaw', [(0, 0), (.8, 7), (3.0, 6), (3.7, 0)]).key('spit', [(0, 2.5), (.8, 6), (3.1, 6), (3.9, 2.5)]).key('syaw', [(0, 0), (.8, -5), (3.1, -5), (3.9, 0)]).key('seL', [(0, 0), (.7, 6), (3.1, 6), (3.9, 0)]).key('spL', [(0, 0), (.7, 13), (3.1, 13), (3.9, 0)]).key('seR', [(0, 0), (1, 5), (2.7, 5), (3.6, 0)]).key('spR', [(0, 0), (1, 13), (2.7, 13), (3.6, 0)]).key('hy', [(0, -.012), (.5, -.024), (1, -.017), (3.3, -.018), (4, -.012)])
    c.ease(1.3, skip=('hpxR', 'hpyR', 'hpzR')); return dict(name='wrist_check', c=c, x=X(False, [(1.22, 'tap'), (1.80, 'tap')], hands='LR'))

def carry_idle():
    from anims_loco import hold_box
    c = stand(4.0, True); c['spit'] = -5; c['hpit'] = 1; c['npit'] = 7; c['hz'] = .0; c['fxL'] = c['fxR'] = .07; c.sin('hx', .014, 1, .1).sin('hrol', 1, 1, .1).sin('srol', -1, 1, .06).sin('spit', .8, 1, .5).sin('nyaw', 3, 1, .3); hold_box(c, .006*np.sin(TAU*(c.p+.3))); return dict(name='carry_idle', c=c, x=X(True, hands='LR'))

# ---------------------------------------------------------------- air. Root height is driven by physics, so the hips stay near neutral
AIR = dict(hy=-.012, hpit=9, spit=6, npit=3, abL=50, abR=46, flL=22, flR=-2, elL=48, elR=44, twL=10, twR=12, fxL=.05, fxR=.055, fyL=.27, fyR=.115, fzL=.27, fzR=-.17, fpL=10, fpR=50, hyaw=-6, syaw=8, seL=5, seR=5)
def air(c, t0, amt=1):
    for k, v in AIR.items(): yield k, v
def jump_start():
    c = stand(.6); n = lambda ch, *k: c.key(ch, list(k)); g = {k: float(c[k][0]) for k in AIR}
    n('hy', (0, -.06), (.07, -.150), (.12, -.125), (.19, .012), (.30, .018), (.6, AIR['hy'])); n('hpit', (0, 6), (.08, 17), (.2, 5), (.6, 9)); n('spit', (0, 5), (.08, 13), (.22, 0), (.6, 6)); n('npit', (0, 2), (.1, -2), (.6, 3))
    for S, f in (('L', 1), ('R', -1)):
        n('fl'+S, (0, -8), (.08, -34), (.21, 22), (.36, 34+8*f), (.6, AIR['fl'+S])); n('ab'+S, (0, 24), (.08, 28), (.22, 46), (.36, 54), (.6, AIR['ab'+S])); n('el'+S, (0, 26), (.08, 26), (.22, 42), (.6, AIR['el'+S])); n('se'+S, (0, 0), (.22, 9), (.6, 5)); c['tw'+S] = 12
        n('fy'+S, (0, 0), (.115, 0), (.20, .03), (.34, .06 if S == 'R' else .16), (.6, AIR['fy'+S])); n('fp'+S, (0, 0), (.06, 2), (.115, 26), (.19, 58), (.34, 60 if S == 'R' else 40), (.6, AIR['fp'+S])); n('fz'+S, (0, .10 if S == 'L' else .06), (.155, .10 if S == 'L' else .06), (.26, -.02 if S == 'L' else -.06), (.6, AIR['fz'+S]))
    n('hyaw', (0, -3), (.6, -6)); n('syaw', (0, 0), (.6, 8)); c.ease(.7); return dict(name='jump_start', c=c, x=X(False, [(.1, 'launch')], contacts=[dict(foot='L', p0=0, p1=.18), dict(foot='R', p0=0, p1=.18)]))
def jump_loop():
    c = stand(2.4, True)
    for k, v in AIR.items(): c[k] = v
    c.sin('fzL', .045, 1, .0).sin('fzR', -.05, 1, .04).sin('fyL', .03, 1, .1).sin('fyR', .025, 1, .6).sin('fpL', 6, 1, .2).sin('flL', 7, 1, .15).sin('flR', 8, 1, .6).sin('abL', 5, 1, .35).sin('abR', 5, 1, .8).sin('elL', 5, 1, .5).sin('elR', 5, 1, .05).sin('syaw', 4, 1, .55).sin('hrol', 1.5, 1, .2).sin('spit', 1.5, 2, .1).sin('npit', 1.5, 1, .4); return dict(name='jump_loop', c=c, x=X(True, contacts=[]))
def land(hard=False):
    T = 1.75 if hard else 1.0; c = stand(T); n = lambda ch, *k: c.key(ch, list(k)); b = {k: float(c[k][0]) for k in ('hy', 'hz', 'hpit', 'spit', 'npit', 'abL', 'abR', 'flL', 'flR', 'elL', 'elR')}
    if not hard:
        n('hy', (0, -.035), (.05, -.11), (.17, -.235), (.30, -.215), (.62, -.045), (.8, -.024), (T, b['hy'])); n('hz', (0, .0), (.17, -.075), (.6, 0), (T, b['hz'])); n('hpit', (0, 5), (.19, 25), (.34, 23), (.75, 1), (T, b['hpit'])); n('spit', (0, 4), (.23, 17), (.4, 14), (.85, 1), (T, b['spit'])); n('npit', (0, 4), (.24, 12), (.5, 2), (T, 2))
        for S, d in (('L', 0), ('R', .02)): n('ab'+S, (0, 46), (.16+d, 57), (.34+d, 38), (.7, 21), (T, b['ab'+S])); n('fl'+S, (0, 14), (.18+d, 30), (.40+d, 24), (.8, -4), (T, b['fl'+S])); n('el'+S, (0, 42), (.14, 30), (.30+d, 58), (.8, 26), (T, b['el'+S])); n('se'+S, (0, 6), (.1, 9), (.3, -2), (.7, 0)); c['fx'+S] = .075
    else:
        n('hy', (0, -.05), (.06, -.17), (.22, -.44), (.36, -.465), (.75, -.42), (1.35, -.05), (T, b['hy'])); n('hz', (0, 0), (.24, -.12), (.75, -.10), (1.3, 0), (T, b['hz'])); n('hpit', (0, 6), (.24, 38), (.75, 35), (1.35, 3), (T, b['hpit'])); n('spit', (0, 5), (.28, 25), (.78, 20), (1.4, 0), (T, b['spit'])); n('npit', (0, 5), (.30, 30), (.62, 4), (1.1, -6), (T, 2)); n('hx', (0, 0), (.3, -.03), (.9, -.01), (1.4, 0))
        n('abL', (0, 50), (.2, 70), (.5, 52), (1.2, 26), (T, b['abL'])); n('flL', (0, 10), (.24, -26), (.7, -14), (1.3, -4), (T, 0)); n('elL', (0, 40), (.2, 26), (.6, 40), (T, b['elL'])); n('syaw', (0, 0), (.26, 13), (.75, 10), (1.3, 0)); c['fxL'] = .10; c['fxR'] = .09; c['fzR'] = -.03; c['ksL'] = c['ksR'] = 14; n('fpR', (0, 0), (.08, 0), (.24, 22), (.8, 18), (1.2, 0))
        n('abR', (0, 46), (.1, 40), (1.2, 28), (T, b['abR'])); n('flR', (0, 14), (.2, 40), (1.1, 14), (T, b['flR'])); reach_to(c, 'R', [(0, (-.24, .5, .36)), (.10, (-.24, .32, .40)), (.24, (-.17, .075, .44)), (.74, (-.17, .078, .44)), (1.0, (-.22, .40, .38))], [(0, (0, -.7, .7)), (.24, (.12, -.18, 1)), (.74, (.12, -.18, 1))], (0, -1, -.12), w=[(0, 0), (.12, .9), (.18, 1), (.74, 1), (1.12, 0)], hax=20); n('grR', (0, .3), (.24, .06), (.8, .1), (1.2, .42))
    c.ease(.8); return dict(name='land_hard' if hard else 'land', c=c, x=X(False))

def ALL(): return [idle(), idle_look(), idle_tired(), crouch_idle(), look_up(), wave(), wrist_check(), carry_idle(), jump_start(), jump_loop(), land(), land(True)]
