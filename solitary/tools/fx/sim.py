"""Small 3D smoke solver used to bake dust sprites (numpy + a C advector). FX-owned."""
import numpy as np, ctypes, os, subprocess, tempfile
from scipy import fft as sf
from scipy.ndimage import gaussian_filter
here=os.path.dirname(os.path.abspath(__file__))
so=os.path.join(os.environ.get('FXTMP','/tmp/claude-0/s/263135059510/scratchpad/fx'),'adv.so')
subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-fopenmp','-shared','-fPIC',os.path.join(here,'adv.c'),'-o',so,'-lm'])
L=ctypes.CDLL(so); P=np.ctypeslib.ndpointer(np.float32,flags='C')
L.advect.argtypes=[P,P,P,P,P]+[ctypes.c_int]*3+[ctypes.c_float]+[ctypes.c_int]*2
def adv(f,u,v,w,dt,per=0,mac=1):
    o=np.empty_like(f); nz,ny,nx=f.shape; L.advect(f,o,u,v,w,nx,ny,nz,dt,per,mac); return o
def project(u,v,w,per=1):
    # periodic FFT projection (velocities decay to 0 near walls so wrap is harmless)
    s=u.shape; kz=sf.fftfreq(s[0])[:,None,None]; ky=sf.fftfreq(s[1])[None,:,None]; kx=sf.rfftfreq(s[2])[None,None,:]
    U,V,W=[sf.rfftn(a,workers=4) for a in (u,v,w)]; k2=kx*kx+ky*ky+kz*kz; k2[0,0,0]=1
    d=(kx*U+ky*V+kz*W)/k2; r=[sf.irfftn(a,s=s,workers=4).astype(np.float32) for a in (U-kx*d,V-ky*d,W-kz*d)]
    return r
def curl_noise(shape,scale,rng,slope=1.8):
    """divergence-free gaussian field, spectrum peaked at wavelength `scale` cells, unit rms"""
    k=[sf.fftfreq(shape[0])[:,None,None],sf.fftfreq(shape[1])[None,:,None],sf.rfftfreq(shape[2])[None,None,:]]
    km=np.sqrt(k[0]**2+k[1]**2+k[2]**2)+1e-9; k0=1/scale
    amp=np.where(km<k0,(km/k0)**2,(km/k0)**(-slope-1)).astype(np.float32); amp[0,0,0]=0
    f=[sf.irfftn(sf.rfftn(rng.standard_normal(shape).astype(np.float32),workers=4)*amp,s=shape,workers=4).astype(np.float32) for _ in range(3)]
    f=project(*f); r=np.sqrt(np.mean(f[0]**2+f[1]**2+f[2]**2)); return [a/r for a in f]
def vort(u,v,w,eps):
    gz=lambda a:np.gradient(a,axis=0); gy=lambda a:np.gradient(a,axis=1); gx=lambda a:np.gradient(a,axis=2)
    ox=gy(w)-gz(v); oy=gz(u)-gx(w); oz=gx(v)-gy(u); m=np.sqrt(ox*ox+oy*oy+oz*oz)
    nx,ny,nz=gx(m),gy(m),gz(m); l=np.sqrt(nx*nx+ny*ny+nz*nz)+1e-5; nx/=l;ny/=l;nz/=l
    return [(u+eps*(ny*oz-nz*oy)).astype(np.float32),(v+eps*(nz*ox-nx*oz)).astype(np.float32),(w+eps*(nx*oy-ny*ox)).astype(np.float32)]
def six_way(d,sig,oct=((1,1),(.5,.35),(.3,.1))):
    """d[z,y,x] density. View along +z (camera at z=0 side looking to +z). returns premult light [6] and alpha."""
    def T(axis,rev):
        a=np.flip(d,axis) if rev else d
        tau=(np.cumsum(a,axis=axis)-a*.5)*sig
        if rev: tau=np.flip(tau,axis)
        s=[1.6]*3; s[axis]=0
        tau=gaussian_filter(tau,s); l=0; tot=0
        for amp,ext in oct: l=l+amp*np.exp(-tau*ext); tot+=amp
        return l/tot
    tv=(np.cumsum(d,axis=0)-d*.5)*sig; Tv=np.exp(-tv); wv=(1-np.exp(-d*sig))*Tv*np.exp(d*sig*.5)
    alpha=1-np.exp(-d.sum(0)*sig)
    # light from +x: integrate from the +x side => reversed cumsum on axis 2
    dirs=[(2,True),(1,True),(0,False),(2,False),(1,False),(0,True)]  # +x,+y,front(camera),-x,-y,back
    out=[(wv*T(a,r)).sum(0) for a,r in dirs]
    return np.stack(out),alpha
def tosheet(frames,cols):
    n=len(frames); h,w=frames[0].shape[:2]; rows=(n+cols-1)//cols
    s=np.zeros((rows*h,cols*w)+frames[0].shape[2:],np.float32)
    for i,f in enumerate(frames): s[(i//cols)*h:(i//cols+1)*h,(i%cols)*w:(i%cols+1)*w]=f
    return s
