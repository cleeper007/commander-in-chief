import sys,numpy as np,time,os
from PIL import Image
from scipy.ndimage import gaussian_filter,zoom
from sim import *
OUT=os.path.join(here,'../../assets/tex/'); TMP=os.environ.get('FXTMP','/tmp/claude-0/s/263135059510/scratchpad/fx')
N=144; CELL=128; COLS=8; NF=64
def grid():
    g=(np.arange(N,dtype=np.float32)-(N-1)/2)/(N/2); return np.meshgrid(g,g,g,indexing='ij') # z,y,x
Z,Y,X=grid(); R=np.sqrt(X*X+Y*Y+Z*Z)
wall=np.clip((1-np.maximum(np.maximum(abs(X),abs(Y)),abs(Z)))/.12,0,1).astype(np.float32)
def save(name,fr):
    a=np.stack([f[1] for f in fr]); 
    rgbp=[];rgbn=[]
    for l,al in fr:
        k=l/np.maximum(al,1e-3)
        # dilate colour where alpha ~0
        w=np.clip(al*20,0,1); b=gaussian_filter(np.where(w>0,k*w,0),(0,5,5))/np.maximum(gaussian_filter(w,5),1e-4)
        k=np.where(w>.5,k,b); k=np.clip(k,0,1)
        rgbp.append(np.dstack([k[0],k[1],k[2],al])[::-1]); rgbn.append(np.dstack([k[3],k[4],k[5],al])[::-1])
    for nm,r in (('p',rgbp),('n',rgbn)):
        s=(np.clip(tosheet(r,COLS),0,1)*255+.5).astype(np.uint8)
        im=Image.fromarray(s,'RGBA'); im.save(f'{TMP}/fx_{name}_{nm}.png'); 
        im.save(f'{OUT}fx_{name}_{nm}.webp',quality=82,alpha_quality=88,method=6,exact=True); print(name,nm,os.path.getsize(f'{OUT}fx_{name}_{nm}.webp')//1024,'KB')
def shrink(d): 
    f=CELL/N; return zoom(d,(f,f,f),order=1)
def run(name,seed,sig,setup,force,steps=2,dt=1.0,eps=.25,diss=.0):
    rng=np.random.default_rng(seed); d,u,v,w=setup(rng); fr=[]; t0=time.time()
    for f in range(NF):
        for s in range(steps):
            t=(f+s/steps)/NF
            u,v,w=vort(u,v,w,eps); u,v,w,d=force(t,u,v,w,d,rng)
            u,v,w=project(u*wall,v*wall,w*wall)
            u2,v2,w2=[adv(a,u,v,w,dt) for a in (u,v,w)]; d=adv(d,u,v,w,dt)*np.minimum(wall,np.clip((1-R)/.3,0,1)*.02+.98); u,v,w=u2,v2,w2; d*=1-diss
        s=sig(f/NF) if callable(sig) else sig
        fr.append(six_way(shrink(d),s*N/CELL))
        if f%16==0: print(name,f,'%.0fs'%(time.time()-t0),'max',d.max(),'mass',d.sum(),'vel',abs(u).max(),flush=True)
    return fr
def puff_setup(rng):
    n1=curl_noise(X.shape,40,rng); n2=curl_noise(X.shape,11,rng)
    blobs=np.zeros_like(X); u=np.zeros_like(X);v=u.copy();w=u.copy()
    for i in range(20):
        c=rng.normal(size=3); c*=rng.uniform(.08,.27)/np.linalg.norm(c); r=rng.uniform(.06,.14)
        g=np.exp(-((X-c[0])**2+(Y-c[1])**2+(Z-c[2])**2)/r**2); blobs+=g*rng.uniform(.5,1.2)
        k=c/np.linalg.norm(c)*rng.uniform(.7,2.3); u+=g*k[0];v+=g*k[1];w+=g*k[2]
    env=np.exp(-(R/.33)**2); u+=env*(n1[0]*1.5+n2[0]*.9); v+=env*(n1[1]*1.5+n2[1]*.9); w+=env*(n1[2]*1.5+n2[2]*.9)
    w0=blobs.sum()
    u=u-np.exp(-(R/.4)**2)*(u*blobs).sum()/w0; v=v-np.exp(-(R/.4)**2)*((v*blobs).sum()/w0); w=w-np.exp(-(R/.4)**2)*(w*blobs).sum()/w0
    u*=.72;v*=.72;w*=.72
    return (blobs*(1+.5*n2[0]).clip(.1)).astype(np.float32),*(a.astype(np.float32) for a in (u,v,w))
turb={}
def puff_force(t,u,v,w,d,rng):
    k=.972; 
    if 'p' not in turb: turb['p']=curl_noise(X.shape,22,rng)
    n=turb['p']; a=(.02+.045*t)*np.exp(-(R/.62)**2)
    return u*k+n[0]*a,v*k+n[1]*a,w*k+n[2]*a,np.maximum(d*(1-.004)-.0005-.0042*t*t,0)
def bill_setup(rng):
    n=curl_noise(X.shape,46,rng); n2=curl_noise(X.shape,14,rng)
    d=np.clip((.44-R+n2[0]*.035+n[0]*.06)*14,0,1).astype(np.float32); e=np.exp(-(R/.6)**2)
    return d,*((e*(n[i]*1.6+n2[i]*.7)).astype(np.float32) for i in range(3))
def bill_force(t,u,v,w,d,rng):
    if 'b' not in turb: turb['b']=(curl_noise(X.shape,30,rng),curl_noise(X.shape,12,rng))
    a,b=turb['b']; e=np.exp(-(R/.6)**2)
    c=.045*e; g=.03*e; return u*.985+a[0]*c+b[0]*g,v*.985+a[1]*c+b[1]*g,w*.985+a[2]*c+b[2]*g,d
which=sys.argv[1:] or ['puff','billow']
if 'puff' in which: save('puff',run('puff',5,lambda t:.13*(1-.35*t),puff_setup,puff_force,steps=3,eps=.22))
if 'billow' in which: save('billow',run('billow',11,.09,bill_setup,bill_force,steps=1,eps=.2,dt=.8))
