"""Post pass for lying/kneeling clips: keep a bulky suit above y=0. Torso spheres lift the whole pose, limbs are re-solved so knees, boots, elbows and gloves rest on the ground."""
from anims_ctl import *
TORSO = [('DEF-head', (0, 1.71, .0), .185), ('DEF-hips', (.09, .92, 0), .13), ('DEF-hips', (-.09, .92, 0), .13), ('DEF-spine.003', (.16, 1.40, 0), .13), ('DEF-spine.003', (-.16, 1.40, 0), .13),
         ('DEF-spine.003', (.13, 1.12, -.30), .04), ('DEF-spine.003', (-.13, 1.12, -.30), .04), ('DEF-spine.003', (.13, 1.58, -.30), .04), ('DEF-spine.003', (-.13, 1.58, -.30), .04)]
def at(D, P, b, p): k = I[b]; return P[:, k]+qrot(D[:, k], np.array(p)-rig.P0[k])
def torso_gap(D, P): return np.min([at(D, P, b, p)[:, 1]-r for b, p, r in TORSO], 0)
def swing(d, D, P, chain, r_mid, r_end, end_pts):
    """chain = (upper, lower, end) bones. raise the end above ground, then rotate the elbow/knee about the root-end line by the least angle that clears it"""
    a, b, e = (I[n] for n in chain); par = rig.parent[a]; F = len(d); A, B, E = P[:, a], P[:, b], P[:, e]; l1 = np.linalg.norm(B-A, axis=-1); l2 = np.linalg.norm(E-B, axis=-1)
    low = np.min([(E+qrot(D[:, e], np.array(p)))[:, 1] for p in end_pts]+[E[:, 1]-r_end], 0); up = np.maximum(-low, 0)
    if F > 8: up = np.maximum(gaussian_filter1d(up, 2, mode='nearest'), up)
    T = E.copy(); T[:, 1] += up; v = T-A; L = np.linalg.norm(v, axis=-1); Lc = np.clip(L, abs(l1-l2)+.02, (l1+l2)*.998); u = nrm(v); x = (l1**2-l2**2+Lc**2)/(2*Lc); y = np.sqrt(np.maximum(l1**2-x**2, 0))
    pole = B-A; pole = nrm(pole-np.sum(pole*u, -1, keepdims=True)*u); ang = np.zeros(F)
    cand = np.array(sorted(range(-176, 177, 4), key=abs)); best = np.zeros(F)
    H = np.stack([(A+u*x[:, None]+qrot(qaxis(u, np.full(F, float(c))), pole)*y[:, None])[:, 1] for c in cand], 1) # knee height for each swivel
    ok = H >= r_mid-1e-3
    for f in range(F):
        w = np.where(ok[f])[0]; prev = best[f-1] if f else 0
        best[f] = cand[w[np.argmin(np.abs(cand[w])+.6*np.abs(cand[w]-prev))]] if len(w) else cand[np.argmax(H[f])]
    ang = gaussian_filter1d(best, 2.5, mode='nearest') if F > 8 else best
    K = A+u*x[:, None]+qrot(qaxis(u, ang), pole)*y[:, None]; En = A+u*Lc[:, None]
    R1 = qmul(qaxis(u, ang), D[:, a]); d1 = qrot(qinv(D[:, a]), B-A); R1 = qmul(qbetween(nrm(qrot(R1, d1)), nrm(K-A)), R1)
    R2 = qmul(qaxis(u, ang), D[:, b]); d2 = qrot(qinv(D[:, b]), E-B); R2 = qmul(qbetween(nrm(qrot(R2, d2)), nrm(En-K)), R2)
    d[:, a] = qmul(qinv(D[:, par]), R1); d[:, b] = qmul(qinv(R1), R2); d[:, e] = qmul(qinv(R2), D[:, e]); return up.max(), np.abs(ang).max()
def settle(d, hip, name='', rest=()):
    """rest: [(t0, t1)] spans in which the torso must actually lie on the ground (also lowered onto it)"""
    d, hip = d.copy(), hip.copy(); D, P = rig.fk(d, hip); g = torso_gap(D, P); F = len(d); t = np.arange(F)/FPS; w = np.zeros(F)
    for a, b in rest: w = np.maximum(w, np.clip((t-a)/.35+1, 0, 1)*np.clip((b-t)/.35+1, 0, 1))
    lift = np.where(g < 0, -g, -g*w); s = gaussian_filter1d(lift, 2, mode='nearest'); s = np.where(g < 0, np.maximum(s, lift), s); s = gaussian_filter1d(s, 1.2, mode='nearest'); hip[:, 1] += s; log = [f'torso {g.min()*100:.1f}cm']
    for S in 'LR':
        D, P = rig.fk(d, hip); m = (lambda v: v) if S == 'L' else mirv; f0 = rig.P0[I['DEF-foot.'+S]]
        log.append('leg'+S+' %.3f/%.0f' % swing(d, D, P, ('DEF-thigh.'+S, 'DEF-shin.'+S, 'DEF-foot.'+S), .085, .055, [m(HEEL)-f0, m(BALL)-f0]))
        log.append('arm'+S+' %.3f/%.0f' % swing(d, D, P, ('DEF-upper_arm.'+S, 'DEF-forearm.'+S, 'DEF-hand.'+S), .07, .05, [m(np.array([.10, 0, 0]))]))
    print('   settle', name, *log); return d, hip
