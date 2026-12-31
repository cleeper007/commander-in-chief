"""Regrade CC0 scans (Poly Haven, ambientCG) into Mars ground layers.
out: tex/ground_c{i}.webp (sRGB albedo) + tex/ground_n{i}.webp (grey, stacked planes nx, ny, height). usage: build_ground.py <scratch> <out_assets>"""
import sys,numpy as np
from PIL import Image
from scipy import ndimage as nd
S,OUT=sys.argv[1],sys.argv[2]; R=S+'/terrain/src/g/'; N=1024
lin=lambda c: np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); srgb=lambda c: np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055)
hx=lambda s: lin(np.array([int(s[i:i+2],16) for i in(1,3,5)])/255.)
wg=lambda a,s: nd.gaussian_filter(a,s,mode='wrap')
def rd(n,m,mode='RGB',rot=False):
    a=Image.open(R+n+'_'+m+'.jpg').convert(mode); 
    return np.asarray(a.resize((N,N),Image.LANCZOS)).astype('f8')/255
SPOTS=[(200,575,58,170,70),(528,190,48,120,60),(30,712,48,100,60),(225,50,48,150,120),(1360,500,48,-140,60),(1325,920,45,-150,60),(480,1340,40,-120,-30),(560,1320,30,120,-40),(685,1345,30,110,-60)]
def clean(a):
    y,x=np.mgrid[:N,:N]; b=a.copy()
    for cx,cy,r,dx,dy in SPOTS:
        k=N/1400; d=np.hypot((x-cx*k+N/2)%N-N/2,(y-cy*k+N/2)%N-N/2); w=np.clip((r*k-d)/6,0,1); s=np.roll(a,(-int(dy*k),-int(dx*k)),(0,1)); w=w[...,None] if a.ndim==3 else w; b=b*(1-w)+s*w
    return b
# palette (albedo). lit by a warm sun these land on the sampled butterscotch / rust-brown of the reference
v3=lambda *a: np.array(a); SOIL=v3(.30,.186,.111); SOIL_HI=v3(.43,.295,.19); SOIL_LO=v3(.14,.086,.052); SAND=v3(.195,.132,.088); BASALT=v3(.150,.150,.146); PALE=v3(.52,.415,.295); ROCK=v3(.34,.238,.158); ROCKD=v3(.12,.086,.061)
def ratio(L,s,g,lo,hi):
    r=L/np.maximum(wg(L,s),1e-4); return np.clip(r,lo,hi)**g
def save(i,col,nr,h):
    Image.fromarray((np.clip(srgb(col),0,1)*255+.5).astype('u1')).save(f'{OUT}/tex/ground_c{i}.webp',quality=82,method=6)
    h=h-wg(h,N/5); s=np.percentile(abs(h),99.5); h=np.clip(.5+.5*h/s,0,1)
    P=np.concatenate([nr[...,0],nr[...,1],h]); Image.fromarray((np.clip(P,0,1)*255+.5).astype('u1')).save(f'{OUT}/tex/ground_n{i}.webp',quality=78,method=6)
    print(i,'mean srgb',(srgb(col.mean((0,1)))*255).astype(int))
def mix(a,b,t): return a*(1-t[...,None])+b*t[...,None]
lum=lambda c: c@np.array([.2126,.7152,.0722])
# 0 dusty soil with grit
d=clean(rd('gravelly_sand','diff')); c=lin(d); L=lum(c); n=clean(rd('gravelly_sand','nor_gl')); h=clean(rd('gravelly_sand','disp','L')); ao=clean(rd('gravelly_sand','ao','L'))
r=ratio(L,60,.8,.35,2.6); sat=(c[...,0]-c[...,2])/np.maximum(c.sum(-1),1e-4); grey=np.clip((wg(sat,40)-sat)*9,0,1)*np.clip((r-1)*2,0,1)
col=mix(np.broadcast_to(SOIL,c.shape),SOIL_HI*1.0*np.ones_like(c),np.clip((r-1.2)*.8,0,1)); col=mix(col,BASALT*1.25*np.ones_like(c),grey*.7); col=mix(col,SOIL_LO*np.ones_like(c),np.clip((.8-r)*1.4,0,1)*.6)
save(0,col*(r*(.6+.4*ao))[...,None],n,h)
# 1 rippled sand, dark grains
c=lin(rd('aerial_beach_01','diff')); L=lum(c); n=rd('aerial_beach_01','nor_gl'); h=rd('aerial_beach_01','disp','L'); g0=lum(lin(clean(rd('gravelly_sand','diff')))); gr=ratio(np.roll(g0,(300,170),(0,1)),14,.55,.5,2)
hh=h-wg(h,40); hh/=np.abs(hh).max(); r=ratio(L,50,1.2,.5,1.8)*gr; col=mix(SAND*np.ones_like(c),SOIL*np.ones_like(c),np.clip(.45-hh*1.6,0,1)*.7); n0=clean(rd('gravelly_sand','nor_gl')); n=n.copy(); n[...,:2]+=(np.roll(n0,(300,170),(0,1))[...,:2]-.5)*.55
save(1,col*r[...,None],n,h)
# 2 pebbly regolith, basalt chips in soil
d=rd('Ground022','diff'); c=lin(d); L=lum(c); n=rd('Ground022','nor_gl'); h=rd('Ground022','disp','L'); ao=rd('Ground022','ao','L')
bl=(d[...,2]-d[...,0]); st=np.clip((bl-np.percentile(bl,62))*9,0,1); st=np.maximum(st,np.clip((L/wg(L,50)-1.35)*2.2,0,1)); r=ratio(L,50,1.0,.3,2.4)
v=wg(np.random.default_rng(2).standard_normal((N,N)),14); v=v/v.std(); tone=mix(BASALT*np.ones_like(c),PALE*.8*np.ones_like(c),np.clip(v*.6-.2,0,1)); tone=mix(tone,SOIL_HI*np.ones_like(c),np.clip(-v*.6+.15,0,1)*.8)
col=mix(SOIL*np.ones_like(c)*.96*r[...,None],tone*(np.clip(r,.5,2.)**.75)[...,None],st*.9); save(2,col*(.55+.45*ao)[...,None],n,h)
# 3 bedrock pavement
c=lin(rd('Rock005','diff')); L=lum(c); n=rd('Rock005','nor_gl'); h=rd('Rock005','disp','L'); ao=rd('Rock005','ao','L'); r=ratio(L,70,.9,.25,2.4); hn=np.clip((h-wg(h,40))/np.std(h-wg(h,40))*.3+.5,0,1)
col=mix(SOIL*np.ones_like(c),ROCK*1.1*np.ones_like(c),np.clip(hn*1.5-.2,0,1)); save(3,col*(r*(.5+.5*ao))[...,None],n,h)
# 4 layered scarp rock
c=lin(rd('Rock022','diff')); L=lum(c); n=rd('Rock022','nor_gl'); h=rd('Rock022','disp','L'); ao=rd('Rock022','ao','L'); r=ratio(L,60,.85,.2,2.6); band=wg(L,(5,60)); band=(band-band.mean())/band.std()
col=mix(ROCK*np.ones_like(c),PALE*np.ones_like(c),np.clip(.35+band*.35,0,1)); col=mix(col,ROCKD*np.ones_like(c),np.clip(-band*.4-.1,0,1)*.7); save(4,col*(r*(.45+.55*ao))[...,None],n,h)
