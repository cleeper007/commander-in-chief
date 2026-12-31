"""Orthophoto -> de-shaded albedo + material masks, packed in the same atlas layout as the height data.
usage: build_masks.py <scratch> <out_assets>"""
import sys, numpy as np, rasterio, json
from scipy import ndimage as nd
from PIL import Image
from rasterio.enums import Resampling
S,OUT=sys.argv[1],sys.argv[2]; T=S+'/terrain'; g=nd.gaussian_filter
smooth=lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
hi=np.load(T+'/h_inner.npy').astype('f8'); hm=np.load(T+'/h_mid.npy').astype('f8'); hf=np.load(T+'/h_far.npy').astype('f8')
o1=np.load(T+'/ortho1m.npy').astype('f8')            # 4096, pixel centres at -2047.5..
raw=np.load(T+'/dtm_play.npy').astype('f8'); P=2300
def deshade(I,h,step,sg,amax=1.0):
    gx=g(h,sg,order=(0,1))/step; gz=g(h,sg,order=(1,0))/step
    ok=(I>4); m=np.median(I[ok]); 
    # fit I ~ m(1 + a gx + b gz) on moderate slopes, then divide out a lambert ratio
    sel=ok&(np.hypot(gx,gz)<.35)&(np.hypot(gx,gz)>.02); loc=g(np.where(ok,I,m),30)
    A=np.stack([gx[sel],gz[sel]],1); y=I[sel]/loc[sel]-1; c,_,_,_=np.linalg.lstsq(A,y,rcond=None); print('sun fit',c)
    sh=np.clip(1+c[0]*gx*1.0+c[1]*gz*1.0,.28,2.2); return np.where(ok,I,m)/sh, gx, gz
x=np.arange(2049)*2+.5-1; 
def to2(a): # 1 m centres -> 2 m nodes
    b=g(a,.7); xx=np.clip(np.arange(2049)*2-.5,0,4095); return nd.map_coordinates(b,np.meshgrid(xx,xx,indexing='ij'),order=1)
h1=raw[P-2048:P+2048,P-2048:P+2048]
A1,gx,gz=deshade(o1,h1,1,3); slope=np.hypot(gx,gz)
base=np.median(A1)
lp=g(A1,60); lp6=g(A1,6)
alb=A1/base
# ---- texture statistics
bp=g(o1,.8)-g(o1,3.2); loc=np.maximum(g(o1,12),25); bp/=loc
en=np.sqrt(g(bp**2,7))
ix_=nd.sobel(g(o1,1.2),1)/loc; iz_=nd.sobel(g(o1,1.2),0)/loc
Jxx,Jzz,Jxz=g(ix_*ix_,9),g(iz_*iz_,9),g(ix_*iz_,9); coh=np.sqrt((Jxx-Jzz)**2+4*Jxz**2)/(Jxx+Jzz+1e-9)
bright=smooth(1.05,1.45,lp6/base)
# ripples: coherent band energy on gentle ground; dark aprons are sand too
ripple=smooth(.025,.075,en)*smooth(.35,.62,coh)*(1-smooth(.30,.45,slope))*(1-.75*bright)
dark=1-smooth(.50,.80,lp6/base)
hrel=g(h1,2)-g(h1,40)
sand=np.clip(np.maximum(ripple,dark*.85*(1-smooth(.42,.55,slope))),0,1)
# large dtm ripples (10 m bedforms at the scarp toe)
db=g(h1,2)-g(h1,9); de=np.sqrt(g(db**2,12)); dcx=nd.sobel(g(h1,2.5),1); dcz=nd.sobel(g(h1,2.5),0)
hp=lambda q:q-g(q,20)
dx,dz=hp(dcx),hp(dcz); a,b,c=g(dx*dx,14),g(dz*dz,14),g(dx*dz,14); dco=np.sqrt((a-b)**2+4*c*c)/(a+b+1e-9)
sand=np.maximum(sand,smooth(.07,.17,de)*smooth(.45,.7,dco)*(1-smooth(.28,.42,slope))*(1-.8*bright)*.95)
rough=smooth(.05,.12,en)*(1-smooth(.4,.65,coh))
rock=np.clip(np.maximum.reduce([smooth(.42,.62,slope), rough*.9, bright*smooth(.03,.08,en), smooth(1.35,1.9,lp6/base)*.75]),0,1)*(1-.8*sand)
rock=g(rock,2.5); sand=g(sand,3)*(1-smooth(.5,.9,rock)*.6)
dust=np.clip(.5+(lp/base-1)*1.2+ (g(h1,8)<g(h1,40))*.0,0,1)*(1-.6*sand)
# dust streaks from wind so it does not look like noise
# ---- albedo atlas
tone=lambda a: np.clip(a,0.02,None)
lo=g(alb,25); fine=np.clip(alb/np.maximum(lo,.2),.45,1.9); al=np.clip(lo,.42,2.0)**.8*fine**.85
XX,ZZ=np.meshgrid(np.arange(4096)-2047.5,np.arange(4096)-2047.5); r=np.hypot(XX,ZZ); w=smooth(24,60,r); al=al*w+np.median(al[(r>40)&(r<90)])*(1-w); sand*=smooth(26,60,r); rock*=smooth(26,60,r)
rp=np.hypot(XX+70,ZZ-60); w=smooth(12,30,rp); sand*=w; rock*=w
I2=to2(al); M=np.stack([to2(sand),to2(rock),to2(dust)],-1)
# ---- mid ring: 8 m overview -> 16 m
ov=np.load(T+'/ortho_over.npy').astype('f8'); W0=ov.shape[1]*8
OX,OZ=12220,12020; n=1025; co=np.arange(n)*16-8192
def samp(ax): return ax/8-.5
ov=np.where(ov<3,np.nan,ov); f=np.where(np.isfinite(ov),ov,0); wt=np.isfinite(ov)*1.
f=g(f,1)/np.maximum(g(wt,1),1e-3); f=np.where(g(wt,1)<.05,0,f)
Mi=nd.map_coordinates(f,np.meshgrid(samp(co+OZ),samp(co+OX),indexing='ij'),order=1,cval=0)
# ---- far: CTX 5 m
d=rasterio.open(T+'/ctx_ortho5.tif'); k=np.cos(np.radians(18.4663)); s=8; c5=d.read(1,out_shape=(d.height//s,d.width//s),resampling=Resampling.average).astype('f8'); res=d.res[0]*d.width/(d.width//s)/1.0
def ctxs(X,Z):
    ci=((4577366.0+OX+X)*k-d.bounds.left)/(d.bounds.right-d.bounds.left)*c5.shape[1]-.5; ri=(d.bounds.top-(1106618.0-OZ-Z))/(d.bounds.top-d.bounds.bottom)*c5.shape[0]-.5
    return nd.map_coordinates(c5,[ri,ci],order=1,mode='reflect')
X,Z=np.meshgrid(co,co); Cm=np.maximum(ctxs(X,Z),8); fx=np.linspace(-40960,40960,641); XF,ZF=np.meshgrid(fx,fx); Cf=np.maximum(ctxs(XF,ZF),8)
def flat(C,h,step,sg,big): # remove shading, seams and mosaicking brightness
    A,_,_=deshade(C,h,step,sg); lo=np.maximum(g(A,big),12); return np.clip(A/lo,.55,1.7)**.7*np.clip(lo/np.median(lo),.75,1.35)**.5
Mi=np.where(Mi<=3,np.nan,Mi); cm=flat(Cm,hm,16,1.2,60); mm=np.where(np.isfinite(Mi),Mi,np.nanmedian(Mi)); mm=flat(mm,hm,16,1.0,60); wv=smooth(1,8,nd.distance_transform_edt(np.isfinite(Mi))); mid=mm*wv+cm*(1-wv)
farA=flat(Cf,hf,128,1.0,40)
# match statistics near the joins
rr=np.maximum(abs(X),abs(Z)); inside=rr<2040
down=nd.map_coordinates(g(al,8),np.meshgrid(np.clip(co+2047.5,0,4095),np.clip(co+2047.5,0,4095),indexing='ij'),order=1)
ring=(rr<2000)&(rr>1500); mid*=np.median(down[ring])/np.median(mid[ring]); 
w=smooth(1700,2040,rr); mid=np.where(rr<2048,down*(1-w)+mid*w,mid)
rI=np.maximum(abs(np.arange(2049)*2-2048)[:,None],abs(np.arange(2049)*2-2048)[None]); w=smooth(1850,2044,rI)
up=nd.map_coordinates(mid,np.meshgrid((np.arange(2049)*2-2048+8192)/16,(np.arange(2049)*2-2048+8192)/16,indexing='ij'),order=1); I2=I2*(1-w)+up*w
rf=np.maximum(abs(XF),abs(ZF)); md=nd.map_coordinates(g(mid,3),[(ZF+8192)/16,(XF+8192)/16],order=1,mode='nearest'); q=(rf<8000)&(rf>5000); farA*=np.median(md[q])/np.median(farA[q]); w=smooth(6500,8100,rf); farA=np.where(rf<8192,md*(1-w)+farA*w,farA)
up=nd.map_coordinates(farA,[(Z+40960)/128,(X+40960)/128],order=1); w=smooth(7000,8180,rr); mid=mid*(1-w)+up*w
# slopes: mid/far rock mask from slope and brightness
def rk(h,step,a): gx=g(h,1,order=(0,1))/step; gz=g(h,1,order=(1,0))/step; s=np.hypot(gx,gz); return smooth(.18,.45,s)
def pack(i,m,f): 
    A=np.zeros((2049+1025,2049)); A[:2049]=i; A[2049:,:1025]=m; A[2049:2049+641,1025:1025+641]=f; A[2049:2049+641,1666:]=f[:,-1:]; A[2049+641:,1025:]=A[2049+640,1025:]; return A
ENC=lambda a: np.clip(a*.5,0,1)      # 1.0 = regional mean -> 0.5
Image.fromarray((pack(ENC(I2),ENC(mid),ENC(farA))*255+.5).astype('u1')).save(OUT+'/tex/ground_macro.webp',quality=82,method=6)
Z0=np.zeros_like(mid); ms=np.stack([pack(M[...,0],Z0,0*hf),pack(M[...,1],rk(hm,16,0),rk(hf,128,0)),pack(M[...,2],Z0+.5,0*hf+.5)],-1)
Image.fromarray((np.clip(ms,0,1)*255+.5).astype('u1')).save(OUT+'/tex/ground_mask.webp',quality=78,method=6)
np.save(T+'/masks.npy',M.astype('f4'))
import os; print([os.path.getsize(OUT+'/tex/'+f)/1e6 for f in('ground_macro.webp','ground_mask.webp')])
v=np.clip(np.stack([I2*.5]*3,-1),0,1); v2=np.clip(M,0,1); Image.fromarray((np.concatenate([v,v2],1)[::3,::3]*255).astype('u1')).save(T+'/masks.png')
Image.fromarray((np.clip(np.concatenate([mid*.5,np.pad(farA,((0,384),(0,384)))*.5],1),0,1)*255).astype('u1')).save(T+'/mids.png')
