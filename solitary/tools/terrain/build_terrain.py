"""SOLITARY terrain pipeline: real Jezero elevation + orthophoto -> compact game data.
usage: build_terrain.py <scratch_dir_with_assets> <out_assets_dir>
Sources (public domain): USGS/NASA HiRISE 1 m DTM + 25 cm orthomosaic, CTX 20 m DEM."""
import sys, os, json, zlib, numpy as np, rasterio
from rasterio.windows import Window
from scipy import ndimage as nd
from PIL import Image
S, OUT = sys.argv[1], sys.argv[2]; T=S+'/terrain'
OX, OZ = 12220, 12020; RM=3390000.0
g=nd.gaussian_filter
smooth=lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
rng=np.random.default_rng(7)

def fbm(n, cell0, octv, seed, tile=False):
    """value-noise fbm on an n x n grid, period n when tile"""
    r=np.random.default_rng(seed); out=np.zeros((n,n),'f4'); amp=1; tot=0; c=cell0
    for _ in range(octv):
        m=max(2,int(round(n/c))); k=r.standard_normal((m,m)).astype('f4')
        out+=amp*nd.zoom(np.pad(k,3,mode='wrap'),n/m,order=3,mode='grid-wrap',grid_mode=True)[int(3*n/m):int(3*n/m)+n,int(3*n/m):int(3*n/m)+n]
        tot+=amp**2; amp*=.5; c/=2
        if c<1.5: break
    return out/np.sqrt(tot)

# ---------- raw rasters -------------------------------------------------------------------------
d=rasterio.open(S+'/assets/jez_dtm_1m.tif')
P=2300
raw=d.read(1,window=Window(OX-P,OZ-P,2*P+1,2*P+1)).astype('f8'); Y0=float(g(raw,3)[P,P])
raw-=Y0
# mid ring 16 m from the full DTM, far from CTX
MR,MS=8192,16; FR,FS=40960,128
def ctx(xs,zs):
    c=rasterio.open(S+'/assets/jez_ctx_20m.tif'); a=c.read(1).astype('f8'); bad=a<-1e30
    if bad.any():
        idx=nd.distance_transform_edt(bad,return_distances=False,return_indices=True); a=a[tuple(idx)]
    a=g(a,1.0); k=np.cos(np.radians(18.4663))
    X=(d.bounds.left+OX+xs)*k; Y=d.bounds.top-OZ-zs
    ci=(X-c.bounds.left)/20-.5; ri=(c.bounds.top-Y)/20-.5
    return nd.map_coordinates(a,[ri,ci],order=1,mode='nearest'), (ci<0)|(ri<0)|(ci>c.width-1)|(ri>c.height-1)
ax=np.arange(-MR,MR+1,MS); mx,mz=np.meshgrid(ax,ax)
mid=np.full(mx.shape,np.nan)
for j,z in enumerate(ax):
    r0=int(OZ+z-8); 
    w=d.read(1,window=Window(OX-MR-8,max(r0,0),2*MR+17,16),boundless=False) if OX-MR-8>=0 and OX+MR+9<=d.width and r0+16<=d.height else None
    if w is None: continue
    w=np.where(w<-1e30,np.nan,w.astype('f8'))
    w=w[:,:len(ax)*16].reshape(w.shape[0],len(ax),16)
    ok=np.isfinite(w).sum((0,2)); mid[j]=np.where(ok>120,np.nansum(w,(0,2))/np.maximum(ok,1),np.nan)
mid-=Y0
cm,_=ctx(mx,mz); cm-=Y0
bad=~np.isfinite(mid); off=np.where(bad,0,mid-cm); wt=(~bad).astype('f8')
dc=g(off,20)/np.maximum(g(wt,20),1e-3); dc=np.where(g(wt,20)<1e-3,np.nanmedian(np.where(bad,np.nan,off)),dc)
wm=smooth(0,6,nd.distance_transform_edt(~bad)); mid=np.where(bad,cm+dc,mid*wm+(cm+dc)*(1-wm))
bias=float(np.median((mid-cm)[~bad])); print('CTX bias',bias,'mid bad',bad.mean())
fx=np.arange(-FR,FR+1,FS); X,Z=np.meshgrid(fx,fx)
sub=np.stack([ctx(X+dx,Z+dz)[0] for dx in(-48,-16,16,48) for dz in(-48,-16,16,48)]).mean(0); outm=ctx(X,Z)[1]
far=sub-Y0+bias
# beyond CTX coverage: hold the rim, erode it into procedural highlands
D=nd.distance_transform_edt(outm)*FS
far=far+np.where(outm,1,0)*(fbm(len(fx),40,5,3)*90*smooth(0,6000,D)-D*.004)
# ---------- inner square: denoise, ledges, pads ---------------------------------------------------
gx=nd.gaussian_filter1d(raw,3,axis=1,order=1); gz=nd.gaussian_filter1d(raw,3,axis=0,order=1)
slope=np.hypot(g(gx,2),g(gz,2))
soft=g(raw,1.6); keep=smooth(.02,.12,g(np.abs(raw-g(raw,6)),4)); h=soft*(1-keep)+g(raw,.8)*keep
c=np.arange(-P,P+1); XX,ZZ=np.meshgrid(c,c)
np.save(T+'/slope1m.npy',slope.astype('f4'))
sm=np.tan(np.radians(1))
# sedimentary benches on the steep scarp faces: quantise height with noisy layer thickness
steep=smooth(.40,.62,g(slope,2))*smooth(4,14,h)       # tan(slope)
n1=fbm(2*P+1,90,4,11); n2=fbm(2*P+1,14,3,12)
lay=2.7; n0=fbm(2*P+1,400,3,13); hh=h+n0*2.2+n1*1.3+n2*.4+.02*XX-.012*ZZ
q=hh/lay; f=q-np.floor(q); terr=(np.floor(q)+smooth(.30,.86,f)*1.0)*lay
bench=(terr-hh)*np.clip(.55+.8*fbm(2*P+1,60,3,14),0,1.25)
sites_free=np.ones_like(h)
FREE=[]   # filled from route below
def corridor(poly,w0,w1):
    im=np.full(h.shape,1e9)
    for (x0,z0),(x1,z1) in zip(poly[:-1],poly[1:]):
        vx,vz=x1-x0,z1-z0; L=vx*vx+vz*vz+1e-9; t=np.clip(((XX-x0)*vx+(ZZ-z0)*vz)/L,0,1)
        im=np.minimum(im,np.hypot(XX-x0-t*vx,ZZ-z0-t*vz))
    return im
if os.path.exists(T+'/route.json'):
    R=json.load(open(T+'/route.json')); Dr=corridor(R,0,0); sites_free=smooth(9,26,Dr)
else: Dr=None
h=h+bench*steep*.85*sites_free
h=h-(XX**2+ZZ**2)/(2*RM)
r=np.hypot(XX,ZZ); h=h*smooth(34,55,r)
PADX,PADZ=-70,60; rp=np.hypot(XX-PADX,ZZ-PADZ); yp=float(h[(rp<14)].mean()); wp=smooth(14,26,rp); h=h*wp+yp*(1-wp); print('landing pad y',yp)
mid=mid-(mx**2+mz**2)/(2*RM); far=far-(X**2+Z**2)/(2*RM)
# far <- mid inside, blended over the last km ; inner border -> mid
def cr(a,ri,ci):  # catmull-rom, same kernel as the shader
    n0,n1=a.shape; i=np.floor(ri).astype(int); j=np.floor(ci).astype(int); u=ri-i; v=ci-j
    W=lambda t: (-.5*t**3+t*t-.5*t, 1.5*t**3-2.5*t*t+1, -1.5*t**3+2*t*t+.5*t, .5*t**3-.5*t*t)
    wu,wv=W(u),W(v); o=0
    for p in range(4):
        for q_ in range(4): o=o+a[np.clip(i+p-1,0,n0-1),np.clip(j+q_-1,0,n1-1)]*wu[p]*wv[q_]
    return o
rm=np.maximum(np.abs(mx),np.abs(mz)); w=smooth(MR-1600,MR-3*MS,rm); mid=mid*(1-w)+cr(far,(mz+FR)/FS,(mx+FR)/FS)*w
fmask=np.maximum(np.abs(X),np.abs(Z))<MR-1700; far[fmask]=nd.map_coordinates(g(mid,3),[(Z[fmask]+MR)/MS,(X[fmask]+MR)/MS],order=1)
GS=2; I=2048; sl_=slice(P-I,P+I+1,GS); inner=h[sl_,sl_]; ix,iz=XX[sl_,sl_],ZZ[sl_,sl_]
ri=np.maximum(np.abs(ix),np.abs(iz)); w=smooth(I-160,I-10,ri); inner=inner*(1-w)+cr(mid,(iz+MR)/MS,(ix+MR)/MS)*w
np.save(T+'/h_inner.npy',inner.astype('f4')); np.save(T+'/h_mid.npy',mid.astype('f4')); np.save(T+'/h_far.npy',far.astype('f4'))
# ---------- pack -----------------------------------------------------------------------------------
def pack(a,q):
    i=np.round(a/q).astype('i4'); lo=int(i.min()); i-=lo; assert i.max()<65536,(i.max())
    r=i.copy(); r[1:,1:]=i[1:,1:]-i[:-1,1:]-i[1:,:-1]+i[:-1,:-1]; r[0,1:]=np.diff(i[0]); r[1:,0]=np.diff(i[:,0])
    z=((r<<1)^(r>>31)).astype('u4')&0xffff
    return lo*q,np.concatenate([(z&255).astype('u1').ravel(),(z>>8).astype('u1').ravel()]).tobytes()
blob=b''; meta={'layers':[]}
for n,a,q,R_ in (('inner',inner,.01,I),('mid',mid,.02,MR),('far',far,.05,FR)):
    q=max(q,(a.max()-a.min())/65000)
    b,by=pack(a,q); meta['layers'].append(dict(name=n,n=a.shape[0],half=R_,step=2*R_/(a.shape[0]-1),base=b,q=q,offset=len(blob),bytes=len(by))); blob+=by
co=zlib.compressobj(9,zlib.DEFLATED,-15,9); z=co.compress(blob)+co.flush(); open(OUT+'/data/height.bin','wb').write(z)
meta['pads']={'station':[0,0,34],'landing':[PADX,PADZ,12,yp]}
json.dump(meta,open(OUT+'/data/terrain.json','w')); print('height.bin',len(z)/1e6,'MB',[ (l['name'],l['n'],round(l['base'],1),l['q']) for l in meta['layers']])
