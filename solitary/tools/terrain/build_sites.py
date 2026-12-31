"""Pick and verify gameplay sites on the built height field. usage: build_sites.py <scratch> <out_assets>"""
import sys,json,heapq,numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw
S,OUT=sys.argv[1],sys.argv[2]; T=S+'/terrain'
h=np.load(T+'/h_inner.npy').astype('f8'); M=np.load(T+'/masks.npy'); I=2048
gx,gz=np.gradient(h,2)[1],np.gradient(h,2)[0]; sl=np.degrees(np.arctan(np.hypot(gx,gz)))
H=lambda x,z: float(nd.map_coordinates(h,[[(z+I)/2],[(x+I)/2]],order=1)[0]); SL=lambda x,z,r=3: float(nd.maximum_filter(sl,int(r))[int(round((z+I)/2)),int(round((x+I)/2))])
def P(x,z,**k): return dict(x=round(float(x),1),y=round(H(x,z),2),z=round(float(z),1),**k)
# --- route: dijkstra on a 4 m grid
ds=4; g=h[::2,::2]; s=sl[::2,::2]; n=g.shape[0]; ix=lambda x,z:(int(round((z+I)/ds)),int(round((x+I)/ds)))
def route(a,b,ideal=13):
    D=np.full(g.shape,1e18);pr={};D[a]=0;q=[(0,a)]; nb=[(i,j) for i in range(-2,3) for j in range(-2,3) if (i or j) and np.gcd(i,j)==1]
    while q:
        d,u=heapq.heappop(q)
        if u==b:break
        if d>D[u]:continue
        for i,j in nb:
            v=(u[0]+i,u[1]+j)
            if not(0<=v[0]<n and 0<=v[1]<n):continue
            L=np.hypot(i,j)*ds; gr=np.degrees(np.arctan(abs(g[v]-g[u])/L)); c=L*(1+(s[v]/24)**4+(gr/ideal/1.3)**3)+(400 if s[v]>30 else 0)
            if d+c<D[v]:D[v]=d+c;pr[v]=u;heapq.heappush(q,(d+c,v))
    p=[b]
    while p[-1]!=a:p.append(pr[p[-1]])
    return np.array([(q[1]*ds-I,q[0]*ds-I) for q in p[::-1]],float)
# relay: a rim point near the headland with the best downhill view of the station
cands=[(x,z) for x in range(-300,-150,6) for z in range(-470,-360,6) if SL(x,z,3)<9]
def view(x,z): # clear line of sight to the station roof
    y=H(x,z)+1.7; t=np.linspace(.02,.98,120); return min((y+(2.5-y)*u)-H(x*(1-u),z*(1-u)) for u in t)
best=max(cands,key=lambda c:H(*c)*.25+min(view(*c),2)*8-.02*np.hypot(c[0]+230,c[1]+415)); print('relay',best,H(*best),view(*best))
A=(-116,-100); p=route(ix(*A),ix(*best))
p=nd.gaussian_filter1d(p,2.0,axis=0,mode='nearest'); 
seg=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; tt=np.arange(0,seg[-1],12); R=np.stack([np.interp(tt,seg,p[:,0]),np.interp(tt,seg,p[:,1])],1); R=np.r_[R,[best]]
S_=[SL(x,z,1) for x,z in p]; print('route len',seg[-1],'max local slope',max(S_),'mean',np.mean(S_))
json.dump([list(map(float,q)) for q in R],open(T+'/route.json','w'))
def nearest(x0,z0,rad,score):
    b=None
    for dx in np.arange(-rad,rad+1,4):
        for dz in np.arange(-rad,rad+1,4):
            x,z=x0+dx,z0+dz; 
            if dx*dx+dz*dz>rad*rad: continue
            j,i=int((z+I)/2),int((x+I)/2); v=score(x,z,j,i)
            if b is None or v>b[0]: b=(v,x,z)
    return b[1],b[2]
mx=lambda j,i: sl[max(j-1,0):j+2,i-1:i+2].max()
clay=lambda x,z,j,i: M[j,i,1]*2-max(mx(j,i)-17,0)*.3-M[j,i,0]*.5
flat=lambda x,z,j,i: -sl[max(j-3,0):j+4,i-3:i+4].max()-M[j,i,1]*4
sites=dict(
  relaySite=P(*best,view='station'), routeUp=[P(*q) for q in R], cliffBase=P(*A),
  hydratedClay=[P(*nearest(x,z,40,clay)) for x,z in((-318,36),(-226,-196),(-372,190),(-128,-330))],
  boulderField=P(*nearest(-205,-205,30,flat),r=60), overhang=P(*nearest(-300,-70,36,lambda x,z,j,i:-abs(mx(j,i)-16)),r=9),
  oldRover=P(*nearest(560,330,40,flat),yaw=2.2),
  pods=[P(*nearest(330,-250,30,flat)),P(*nearest(-60,560,30,flat)),P(*nearest(860,-120,30,flat))],
  ripples=P(-62,-62,r=50), littleBowl=P(730,480,r=170), littleBowlRim=P(*nearest(590,380,60,lambda x,z,j,i:h[j,i])), anvil=P(-1170,1550), anvilBase=P(*nearest(-1010,1420,60,flat)), spurTip=P(*nearest(720,-930,60,flat)),
  spurView=P(*nearest(600,-960,70,lambda x,z,j,i:h[j,i]-max(mx(j,i)-10,0)*3)), landingPad=P(-70,60,r=12), roughs=P(*nearest(900,250,50,lambda x,z,j,i:M[j,i,1])))
for k,v in sites.items(): print(k, v if isinstance(v,dict) else v[:4], [round(SL(q['x'],q['z'],3),1) for q in (v if isinstance(v,list) else [v])][:40])
json.dump(sites,open(OUT+'/data/sites.json','w'),indent=1)
hs=np.clip((1-gx*.6+gz*.3)*.6,0,1)[600:1500,600:1500]; im=Image.fromarray((np.stack([hs]*3,-1)*255).astype('u1')); d=ImageDraw.Draw(im)
f=lambda q:((q['x']+I)/2-600,(q['z']+I)/2-600)
d.line([f(q) for q in sites['routeUp']],fill=(0,255,0))
for k,v in sites.items():
    if k=='routeUp':continue
    for q in(v if isinstance(v,list) else [v]): c=f(q); d.ellipse([c[0]-3,c[1]-3,c[0]+3,c[1]+3],outline=(255,0,0)); d.text((c[0]+5,c[1]-5),k,fill=(255,255,0))
im.save(T+'/sites.png')
