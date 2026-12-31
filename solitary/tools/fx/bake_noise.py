import numpy as np,os
from PIL import Image
from scipy.ndimage import map_coordinates,gaussian_filter
from scipy import fft as sf
from sim import *
OUT=os.path.join(here,'../../assets/tex/'); rng=np.random.default_rng(3)
def eq(a,lo=1,hi=99.): 
    l,h=np.percentile(a,[lo,hi]); return np.clip((a-l)/(h-l),0,1)
# ---- 3D turbulent dye, periodic 64^3 (simulated at 128 then box-downsampled)
N=128; s=(N,)*3
u,v,w=[a*1.6 for a in curl_noise(s,50,rng,1.7)]
def fbm(sc,sl): 
    k=np.sqrt(sf.fftfreq(N)[:,None,None]**2+sf.fftfreq(N)[None,:,None]**2+sf.rfftfreq(N)[None,None,:]**2)+1e-9
    a=np.where(k<1/sc,(k*sc)**2,(k*sc)**-sl); a[0,0,0]=0
    f=sf.irfftn(sf.rfftn(rng.standard_normal(s))*a,s=s); return (f/f.std()).astype(np.float32)
d=np.clip(fbm(60,3.2)*.6+.5,-.5,1.8).astype(np.float32)
for i in range(13):
    u,v,w=project(u,v,w); u2,v2,w2=[adv(a,u,v,w,1.,1) for a in (u,v,w)]; d=adv(d,u,v,w,1.,1); u,v,w=u2,v2,w2
d=d.reshape(64,2,64,2,64,2).mean((1,3,5)); d=eq(d+.05*fbm(10,2.2).reshape(64,2,64,2,64,2).mean((1,3,5)),.5,99.5)
print('n3 mean',d.mean(),'std',d.std())
at=np.zeros((512,512),np.float32)
for z in range(64): at[(z//8)*64:(z//8+1)*64,(z%8)*64:(z%8+1)*64]=d[z]
Image.fromarray((at*255).astype(np.uint8)).save(OUT+'fx_noise3d.webp',quality=92,method=6)
# ---- 2D aeolian streamers, periodic 1024(x, along wind)x512
W,H=1024,512; yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
def n2(lx,ly,sl=3.):
    kx=np.fft.rfftfreq(W)[None,:]*lx; ky=np.fft.fftfreq(H)[:,None]*ly; k=np.sqrt(kx**2+ky**2)+1e-9
    a=np.where(k<1,k**1.,k**-sl); a[0,0]=0; f=np.fft.irfft2(np.fft.rfft2(rng.standard_normal((H,W)))*a,s=(H,W)); return f/f.std()
def lic(src,vy,L,step=2.):
    x,y=xx.copy(),yy.copy(); o=np.zeros_like(xx); tw=0
    for i in range(L):
        wgt=np.exp(-i/(L*.45)); o+=wgt*map_coordinates(src,[y%H,x%W],order=1,mode='grid-wrap'); tw+=wgt
        sv=map_coordinates(vy,[y%H,x%W],order=1,mode='grid-wrap'); x-=step; y-=step*sv
    return o/tw
vy=n2(300,130)*.13+n2(110,45)*.10+n2(40,18)*.05
fine=lic(np.exp(n2(16,6,2.2)*1.0),vy,90)
mid=lic(np.exp(n2(40,16,2.5)*1.1),vy,120)
g=n2(260,120,3.); g2=lic(n2(80,40),vy,60)
a=eq(np.log(fine),2,99.7); b=eq(np.log(mid),3,99.5); m=np.clip(.55+.35*g+.35*g2/g2.std()*.6,0,1)
st=np.clip((a*.55+b*.75-.42)*1.7,0,1)**1.35*m
r=eq(st,1,99.8)
puffy=eq(gaussian_filter(r,(3,9),mode='wrap')+.12*n2(24,14,2.4)*gaussian_filter(r,6,mode='wrap'),1,99.7)
r=eq(gaussian_filter(r,(.8,2.5),mode='wrap')*.6+puffy*.5,1,99.8)
Image.fromarray((r*255).astype(np.uint8)).save(OUT+'fx_streamers.webp',quality=86,method=6)
Image.fromarray((np.vstack([r,puffy])*255).astype(np.uint8)).save('/tmp/claude-0/s/263135059510/scratchpad/fx/streamers.png')
Image.fromarray((at*255).astype(np.uint8)).save('/tmp/claude-0/s/263135059510/scratchpad/fx/noise3d.png')
