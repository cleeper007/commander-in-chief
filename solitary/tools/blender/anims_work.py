"""Hands-on clips: interact, pickups, kneeling jobs, tools, push."""
import numpy as np
from anims_ctl import *
from anims_idle import stand, reach_to, X, TAU, BOTH
from anims_loco import walk, meta, cos
def vib(c, amp, f=11.7, k=0): return amp*(np.sin(TAU*f*c.t+k)+.6*np.sin(TAU*f*1.73*c.t+k*2.1)+.35*np.sin(TAU*f*2.41*c.t+k*3.7))
def loopf(T, f): return round(T*f)/T

def interact():
    c = stand(2.4); H = (-.36, .90, .08); A = (-.10, 1.235, .44); T_ = (-.085, 1.235, .505)
    reach_to(c, 'R', [(0, H), (.32, (-.36, 1.08, .30)), (.62, A), (.80, T_), (.95, A), (1.12, (-.125, 1.17, .45)), (1.28, (-.115, 1.17, .505)), (1.42, A), (1.60, (-.16, 1.18, .42)), (2.1, H)], [(0, (0, -1, .2)), (.6, (.12, .08, 1)), (1.6, (.12, .08, 1)), (2.1, (0, -1, .2))], [(0, (1, 0, 0)), (.6, (.45, -.9, 0)), (1.6, (.45, -.9, 0)), (2.1, (1, 0, 0))], w=[(0, 0), (.3, .9), (.5, 1), (1.6, 1), (2.15, 0)], hax=[(0, 0), (.6, 14), (1.6, 14), (2.1, 0)])
    c.key('spit', [(0, 2.5), (.2, 1), (.7, 9), (1.4, 9), (2.1, 2.5)]).key('hpit', [(0, 1.5), (.7, 5), (1.4, 5), (2.1, 1.5)]).key('hz', [(0, 0), (.7, .035), (1.4, .035), (2.1, 0)]).key('syaw', [(0, 0), (.2, -3), (.75, 11), (1.4, 10), (2.1, 0)]).key('npit', [(0, 2), (.4, 11), (1.4, 11), (2.0, 2)]).key('nyaw', [(0, 0), (.4, -3), (1.5, -3), (2, 0)]).key('spR', [(0, 0), (.7, 12), (1.4, 12), (2.1, 0)]).key('grR', [(0, .42), (.6, .62), (1.5, .62), (2.1, .42)]).key('elL', [(0, 26), (.8, 38), (1.5, 38), (2.2, 26)]).key('abL', [(0, 23), (.8, 27), (1.6, 26), (2.2, 23)]); c.ease(1.1)
    return dict(name='interact', c=c, x=X(False, [(.80, 'press'), (1.28, 'press')], hands='R', reach=[[0, 0], [.3, 0], [.7, 1], [1.45, 1], [1.8, 0]]))

def pickup():
    c = stand(1.9); H = (-.36, .90, .08); G = (-.10, .88, .50)
    reach_to(c, 'R', [(0, H), (.42, (-.18, .98, .44)), (.66, G), (.80, G), (1.15, (-.17, 1.10, .36)), (1.7, H)], [(0, (0, -1, .2)), (.5, (.10, -.45, 1)), (1.1, (.2, .0, 1)), (1.7, (0, -1, .2))], [(0, (1, 0, 0)), (.5, (.6, -.8, 0)), (1.1, (.8, -.3, 0)), (1.7, (1, 0, 0))], w=[(0, 0), (.3, 1), (1.2, 1), (1.75, 0)], hax=12)
    c.key('hpit', [(0, 1.5), (.65, 17), (.82, 17), (1.4, 1.5)]).key('spit', [(0, 2.5), (.65, 11), (.82, 11), (1.4, 2)]).key('hz', [(0, 0), (.65, -.06), (.8, -.06), (1.5, 0)]).key('hy', [(0, -.012), (.65, -.075), (.8, -.07), (1.5, -.012)]).key('syaw', [(0, 0), (.65, 10), (.85, 9), (1.5, 0)]).key('npit', [(0, 2), (.4, 20), (.8, 18), (1.3, 12), (1.8, 2)]).key('spR', [(0, 0), (.65, 10), (1.4, 0)]).key('grR', [(0, .42), (.45, .12), (.64, .15), (.78, .78), (1.4, .75), (1.9, .5)]).key('flL', [(0, 0), (.7, -14), (1.5, 0)]).key('abL', [(0, 23), (.7, 32), (1.5, 23)]); c.ease(1.1)
    return dict(name='pickup', c=c, x=X(False, [(.76, 'grab')], hands='R', reach=[[0, 0], [.25, 0], [.62, 1], [.84, 1], [1.15, 0]]))

# ---- kneeling base: right knee on the ground, left foot planted. k(t) 0..1
KN = dict(hy=-.455, hz=-.13, hx=.0, hpit=14, spit=16, npit=22, fxL=.075, fzL=.30, fpL=0, fxR=.065, fzR=-.36, fpR=66, fwR=3, fwL=8, ksL=9, ksR=2, hyaw=-4)
def kneel(c, a=None):
    """a: list of (t, amount) or None for always kneeling"""
    base = {k: float(c[k][0]) for k in KN}
    if a is None:
        for k, v in KN.items(): c[k] = v
        return
    w = c.key('_w', a).c.pop('_w')
    for k, v in KN.items(): c[k] = base[k]+(v-base[k])*w
    # right foot steps back before the weight goes down and steps up after it has come off
    ts = np.array([t for t, _ in a]); lead = lambda d: np.interp(np.clip(c.t+d, 0, c.T), c.t, w); down = np.where(c.t < c.T/2, lead(.16), lead(-.16)); f = np.clip(down*1.9, 0, 1); f = f*f*(3-2*f)
    for k in ('fzR', 'fxR', 'fwR'): c[k] = base[k]+(KN[k]-base[k])*f
    c['fpR'] = KN['fpR']*np.clip(down*1.25, 0, 1); c['fyR'] = .055*np.sin(np.pi*f)
    f2 = np.clip(down*1.5, 0, 1); f2 = f2*f2*(3-2*f2); c['fzL'] = base['fzL']+(KN['fzL']-base['fzL'])*f2; c['fyL'] = .02*np.sin(np.pi*f2)*0
    c['hx'] = c['hx']+.035*np.sin(np.pi*f)
FIXL = [dict(foot='L', p0=0, p1=1), dict(foot='R', p0=0, p1=1)]

def pickup_ground():
    T = 3.2; c = stand(T); kneel(c, [(0, 0), (.22, 0), (1.02, .97), (1.15, 1), (1.42, 1), (2.35, .04), (2.6, 0)]); H = (-.36, .90, .08); G = (-.10, .14, .42)
    reach_to(c, 'R', [(0, H), (.6, (-.34, .55, .34)), (1.1, G), (1.36, G), (1.75, (-.16, .62, .36)), (2.4, (-.22, 1.06, .32)), (3.0, H)], [(0, (0, -1, .2)), (.7, (.1, -.9, .6)), (1.4, (.1, -.9, .6)), (2.4, (.25, .0, 1)), (3.0, (0, -1, .2))], [(0, (1, 0, 0)), (.7, (.5, -.6, -.6)), (1.4, (.5, -.6, -.6)), (2.4, (.6, .5, 0)), (3.0, (1, 0, 0))], w=[(0, 0), (.45, .9), (.9, 1), (2.4, 1), (3.1, 0)], hax=16)
    reach_to(c, 'L', [(0, (.36, .9, .08)), (.8, (.205, .70, .28)), (1.8, (.20, .70, .27)), (2.5, (.33, .9, .12))], [(0, (0, -1, .2)), (.8, (-.05, -.35, 1)), (1.9, (-.05, -.35, 1)), (2.5, (0, -1, .2))], [(0, (-1, 0, 0)), (.8, (0, -1, -.35)), (1.9, (0, -1, -.35)), (2.5, (-1, 0, 0))], w=[(0, 0), (.35, 0), (.85, 1), (1.85, 1), (2.45, 0)], hax=24)
    c.key('syaw', [(0, 0), (1.1, 12), (1.4, 11), (2.3, 0)]).key('spit', [(0, 0), (1.1, 13), (1.4, 12), (2.0, 3), (2.6, 0)], add=True).key('npit', [(0, 0), (1.0, 14), (1.4, 12), (2.3, 6), (3, 0)], add=True).key('grR', [(0, .42), (.8, .1), (1.12, .12), (1.32, .8), (2.6, .75), (3.1, .5)]).key('spR', [(0, 0), (1.1, 14), (1.4, 12), (2.1, 0)]); c.ease(1.3)
    return dict(name='pickup_ground', c=c, x=X(False, [(1.32, 'grab')], contacts=[dict(foot='L', p0=.34, p1=.45), dict(foot='R', p0=.35, p1=.45)], hands='R'))

def kneel_work():
    """both gloves busy with something low in front: ratcheting, then steadying and looking closer"""
    T = 4.8; c = stand(T, True); kneel(c); r = .5-.5*np.cos(TAU*c.t/.8); on = np.interp(c.t, [0, .1, 3.0, 3.3, 4.6, 4.8], [0, 1, 1, 0, 0, 0]); on = on*on*(3-2*on)
    tx, ty, tz = -.045, .40, .50; a = np.radians(-38+62*r*on); R_ = .115
    c['hpxR'] = tx-R_*np.cos(a)*.9; c['hpyR'] = ty+R_*np.sin(a)+.05; c['hpzR'] = tz-.03; c['hwR'] = 1; c['haxR'] = 20
    c.hu['R'] = np.stack([np.stack([.55+0*a, -.25+.35*np.sin(a), .8+0*a], -1), np.tile([.45, -.85, -.1], (c.F, 1))], 1)
    c.hu['L'] = np.stack([np.tile([-.55, -.35, .75], (c.F, 1)), np.tile([-.35, -.9, -.15], (c.F, 1))], 1); c['hwL'] = 1; c['haxL'] = 22; c['hpxL'] = .10+.004*np.sin(TAU*c.t/.8); c['hpyL'] = .43; c['hpzL'] = .47
    c.key('hpzL', [(3.0, 0), (3.6, .03), (4.2, .02), (4.7, 0)], add=True); c['grR'] = .85; c['grL'] = .6; c['syaw'] = 4+3.2*np.roll(r*on, 1); c['srol'] = 1.6*np.roll(r*on, 2); c['spit'] = c['spit']+4-1.4*np.roll(r*on, 2); c.key('spit', [(3.0, 0), (3.7, 6), (4.3, 5), (4.75, 0)], add=True).key('npit', [(3.0, 0), (3.6, 7), (4.3, 6), (4.75, 0)], add=True).key('nrol', [(3, 0), (3.6, -7), (4.3, -6), (4.75, 0)]).key('nyaw', [(0, 0), (3.5, 5), (4.3, 4), (4.8, 0)]); c['hy'] = c['hy']+.004*np.sin(TAU*2*c.p); c['seR'] = 2*r*on; c.ease(1.0)
    return dict(name='kneel_work', c=c, x=X(True, [(.4+.8*i, 'click') for i in range(4)], hands='LR'))

def plant():
    """kneeling at a planter or furrow: scoop aside, seat the seedling, press soil with both palms"""
    T = 5.2; c = stand(T, True); kneel(c); y = .22
    reach_to(c, 'R', [(0, (-.14, y+.10, .47)), (.45, (-.05, y-.02, .52)), (.80, (-.19, y+.02, .47)), (1.15, (-.05, y-.02, .53)), (1.5, (-.20, y+.03, .46)), (2.1, (-.25, y+.30, .30)), (2.7, (-.02, y+.13, .50)), (3.05, (-.02, y+.05, .51)), (3.5, (-.10, y+.03, .50)), (3.75, (-.085, y-.015, .50)), (4.0, (-.10, y+.03, .50)), (4.25, (-.085, y-.015, .505)), (4.7, (-.13, y+.09, .48))], [(0, (.3, -.6, .8)), (1.6, (.4, -.6, .7)), (2.1, (.2, -.3, 1)), (2.7, (.2, -.9, .5)), (3.3, (.25, -.55, .8))], [(0, (.8, -.4, -.5)), (1.6, (.85, -.3, -.5)), (2.1, (.7, .5, 0)), (2.7, (.8, 0, -.5)), (3.4, (.15, -.85, -.55))], hax=[(0, 18), (2.1, 28), (3, 16)])
    reach_to(c, 'L', [(0, (.16, y+.10, .46)), (.8, (.15, y+.04, .47)), (1.6, (.15, y+.05, .47)), (2.6, (.12, y+.05, .48)), (3.05, (.09, y+.05, .50)), (3.5, (.10, y+.035, .50)), (3.85, (.085, y-.015, .50)), (4.1, (.10, y+.03, .50)), (4.35, (.085, y-.015, .505)), (4.75, (.14, y+.09, .47))], (-.25, -.55, .8), (-.15, -.85, -.55), hax=18)
    c['grL'] = .3; c.key('grR', [(0, .4), (1.5, .45), (2.05, .7), (3.0, .65), (3.3, .25), (4.8, .3)]).key('spit', [(0, 7), (.5, 11), (1.6, 9), (2.1, 3), (2.9, 11), (3.75, 14), (4.3, 14), (4.8, 8)], add=True).key('syaw', [(0, 0), (.5, 7), (1.5, 2), (2.1, -9), (2.9, 7), (3.8, 1), (4.7, 0)]).key('npit', [(0, 6), (2.1, 2), (3, 12), (4.3, 9), (4.8, 6)], add=True).key('nyaw', [(0, 0), (2.1, -13), (2.8, 2), (4.2, 0)]).key('hy', [(0, 0), (2.1, .012), (3.75, -.012), (4.3, -.012)], add=True).key('seR', [(0, 0), (3.6, 5), (4.3, 5), (4.8, 0)]).key('seL', [(0, 0), (3.6, 5), (4.3, 5), (4.8, 0)]); c.ease(1.5)
    return dict(name='plant', c=c, x=X(True, [(.45, 'dig'), (1.15, 'dig'), (3.05, 'place'), (3.75, 'pat'), (4.25, 'pat')], hands='LR'))

def water():
    """standing, half bent, a can or hose in the right glove sweeping slowly along the row"""
    T = 4.4; c = stand(T, True); s = np.sin(TAU*c.p); s2 = np.sin(TAU*(c.p-.06)); c['hpit'] = 13; c['spit'] = 11+1.2*np.sin(TAU*2*c.p); c['npit'] = 24; c['hz'] = -.045; c['hy'] = -.055; c['fxL'] = .085; c['fxR'] = .07; c['hx'] = .022*s2; c['hrol'] = 1.5*s2; c['srol'] = -1.5*s2; c['syaw'] = 9+9*s; c['hyaw'] = -3+3*s2; c['nyaw'] = 3+11*np.sin(TAU*(c.p+.03))
    reach_to(c, 'R', [(0, (-.10, 1.0, .46))], (.18, -.22, 1), (.95, .05, .1), hax=20); c['hpxR'] = -.10+.13*s; c['hpyR'] = 1.005+.012*np.sin(TAU*2*c.p+1); c['hpzR'] = .47-.02*np.abs(s); c['grR'] = .85; tl = np.radians(10*np.sin(TAU*2*c.p+.5)); c.hu['R'][:, 1] = np.stack([np.cos(tl), np.sin(tl), 0*tl], -1)
    reach_to(c, 'L', [(0, (.19, .725, .20))], (.05, -.7, .7), (0, -.7, -.7), hax=26); c['grL'] = .3; c.ease(1); return dict(name='water', c=c, x=X(True, hands='R'))

def drill():
    """rock drill: braced stance, both gloves on the tool, bit driven down and forward, body rides the vibration and leans in twice per loop"""
    T = 2.4; c = stand(T, True); f = loopf(T, 11.7); v = lambda a, k=0: a*(np.sin(TAU*f*c.t+k)+.6*np.sin(TAU*loopf(T, 7.9)*c.t+k*2)); lean = .5-.5*np.cos(TAU*c.p)
    c['fxL'] = .10; c['fxR'] = .11; c['fzL'] = .30; c['fzR'] = -.16; c['fpR'] = 6; c['fwR'] = 24; c['ksL'] = 8; c['ksR'] = 8; c['hy'] = -.125-.022*lean+v(.0012); c['hz'] = .015+.03*lean; c['hpit'] = 15+3*lean; c['spit'] = 13+3*lean+v(.35, 1); c['npit'] = 24+v(.5, 2); c['syaw'] = 9+v(.25, 3); c['hyaw'] = -10; c['nyaw'] = 0; c['srol'] = 2
    y = .905-.055*lean+v(.0022, 1); z = .40+.035*lean
    reach_to(c, 'R', [(0, (-.10, .9, .36))], (.28, -.55, .8), (.9, .2, -.2), hax=30); c['hpyR'] = y; c['hpzR'] = z-.045+v(.001, 2); c['hpxR'] = -.085+v(.0012, 4); reach_to(c, 'L', [(0, (.10, .8, .5))], (-.55, -.45, .7), (-.75, -.1, -.65), hax=24); c['hpyL'] = y-.075; c['hpzL'] = z+.14; c['hpxL'] = .075+v(.0012, 5)
    c['grR'] = .9; c['grL'] = .85; c['seR'] = 6+v(.5, 2); c['seL'] = 4+v(.4, 4); c['spR'] = c['spL'] = 8; return dict(name='drill', c=c, x=X(True, [(.05, 'contact'), (.85, 'contact'), (1.65, 'contact')], hands='LR', tool=dict(hand='R', dir=[.0, -.62, .78])))

def hammer():
    """one-handed swing: slow heavy lift (mass, not weight, is what you fight here), fast drive, rebound, settle"""
    T = 1.5; c = stand(T, True); t0 = .80
    reach_to(c, 'R', [(0, (-.17, 1.02, .46)), (.22, (-.27, 1.22, .36)), (.52, (-.37, 1.62, .00)), (.64, (-.37, 1.65, -.02)), (.73, (-.26, 1.45, .33)), (t0, (-.12, 1.04, .515)), (.87, (-.13, 1.075, .505)), (1.05, (-.16, 1.03, .47)), (1.3, (-.17, 1.015, .455))], [(0, (.1, .1, 1)), (.25, (0, .55, .8)), (.55, (.1, 1, -.35)), (.65, (.1, 1, -.35)), (.74, (.05, .6, .9)), (t0, (.1, -.18, 1)), (1.0, (.1, .05, 1))], [(0, (1, 0, 0)), (.55, (1, -.1, 0)), (1.0, (1, 0, 0))], hax=[(0, 10), (.55, 24), (t0, 8), (1.2, 10)])
    c.key('syaw', [(0, 0), (.25, -8), (.58, -19), (.70, -8), (t0, 11), (.95, 8), (1.3, 0)]).key('hyaw', [(0, -4), (.5, -11), (.70, -3), (t0+.02, 4), (1.3, -4)]).key('spit', [(0, 7), (.5, -3), (.64, -3), (t0, 17), (.92, 14), (1.3, 7)]).key('srol', [(0, 0), (.55, 5), (t0, -3), (1.2, 0)]).key('hpit', [(0, 5), (.55, 0), (t0+.02, 10), (1.2, 5)]).key('hy', [(0, -.055), (.55, -.022), (t0+.03, -.085), (1.2, -.055)]).key('hz', [(0, 0), (.55, -.035), (t0+.03, .035), (1.2, 0)]).key('npit', [(0, 12), (.55, 8), (t0, 12), (.88, 15), (1.1, 12)]).key('seR', [(0, 0), (.55, 14), (t0, -2), (1.2, 0)]); c['fxL'] = .09; c['fxR'] = .10; c['fzL'] = .25; c['fzR'] = -.09; c['fwR'] = 22; c['grR'] = .95
    c['hpit'] = c.smooth(c['hpit'], 1); reach_to(c, 'L', [(0, (.20, .98, .43)), (.55, (.24, 1.02, .38)), (t0, (.20, .965, .43)), (.88, (.20, .975, .43)), (1.2, (.20, .98, .43))], (-.35, -.1, 1), (-.3, -.95, 0), hax=16); c['grL'] = .5; c.ease(.55); return dict(name='hammer', c=c, x=X(True, [(t0, 'hit')], hands='LR'))

def weld():
    """half crouch, torch held out, tiny travel along the seam, free hand shields the visor, slow pull-back to inspect"""
    T = 4.8; c = stand(T, True); go = np.interp(c.t, [0, .35, 3.6, 3.85, 4.5, 4.8], [0, 1, 1, 0, 0, 0]); go = go*go*(3-2*go); u = np.interp(c.t, [0, .35, 3.6, 4.6, 4.8], [0, 0, 1, 0, 0]); f = loopf(T, 2.9)
    c['fxL'] = .10; c['fxR'] = .09; c['fzL'] = .28; c['fzR'] = -.10; c['fpR'] = 4; c['fwR'] = 20; c['hy'] = -.20; c['hz'] = -.06; c['hpit'] = 17; c['spit'] = 14+3*go; c['npit'] = 10+3*go; c['syaw'] = 7; c['hyaw'] = -8; c['ksL'] = 10; c['ksR'] = 9; c.sin('spit', .7, 2)
    reach_to(c, 'R', [(0, (-.05, .98, .56))], (.30, -.22, 1), (.85, -.35, .1), hax=22); c['hpxR'] = -.13+.12*u+go*.006*np.cos(TAU*f*c.t); c['hpyR'] = .97+go*.006*np.sin(TAU*f*c.t); c['hpzR'] = .50+.045*go; c['grR'] = .8
    reach_to(c, 'L', [(0, (.10, 1.27, .42)), (.4, (.045, 1.36, .44)), (3.6, (.05, 1.36, .44)), (4.1, (.16, 1.12, .36)), (4.5, (.16, 1.13, .36))], [(0, (-.6, .5, .4)), (.4, (-.75, .6, .1)), (3.6, (-.75, .6, .1)), (4.2, (-.3, .4, .8))], (-.1, -.15, 1), hax=18); c['grL'] = .15; c.key('nrol', [(0, 0), (.4, 5), (3.5, 5), (4.1, -6), (4.6, 0)]).key('npit', [(0, 0), (3.6, 0), (4.1, 9), (4.5, 7), (4.8, 0)], add=True); c.ease(1.0, skip=('hpxR', 'hpyR')); return dict(name='weld', c=c, x=X(True, [(.35, 'spark_on'), (1.1, 'spark'), (1.9, 'spark'), (2.7, 'spark'), (3.6, 'spark_off')], hands='LR', tool=dict(hand='R', dir=[.3, -.35, .9])))

def push():
    g = walk(v=.60, T=1.55, D=.68, zf=.10, lean=27, base=-.17, name='push'); c = g['c']; p = c.p; c['hz'] = c['hz']-.12; c['spit'] = c['spit']+4+1.5*cos(p, .5, 2); c['npit'] = -4; c['syaw'] = c['syaw']*.45
    for S in 'LR':
        sg = SIDE[S]; reach_to(c, S, [(0, (sg*.21, 1.12, .52))], (-sg*.12, .75, .62), (sg*.05, -.55, 1), hax=34); c['gr'+S] = .12; c['hpz'+S] = .50; c['sp'+S] = 8+3*cos(p, .3 if S == 'L' else .8); c['se'+S] = 5; c['fx'+S] = c['fx'+S]+.03
    return dict(name='push', c=c, x=dict(g['x'], hands='LR'))

def ALL(): return [interact(), pickup(), pickup_ground(), kneel_work(), plant(), water(), drill(), hammer(), weld(), push()]
