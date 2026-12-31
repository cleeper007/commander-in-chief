"""Pull the play square of the 25 cm HiRISE orthomosaic (public domain, NASA/USGS) and a sparse whole-mosaic overview."""
import rasterio, numpy as np, sys, os, threading, time
from concurrent.futures import ThreadPoolExecutor
from rasterio.windows import Window
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MULTIRANGE='YES',
  GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES', VSI_CACHE='FALSE', GDAL_HTTP_MAX_RETRY='6', GDAL_HTTP_RETRY_DELAY='1', CPL_VSIL_CURL_CHUNK_SIZE='1048576')
U='/vsicurl/https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/mars2020_trn/HiRISE/JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first.tif'
out=sys.argv[1]; tl=threading.local()
def ds():
    if not hasattr(tl,'d'): tl.d=rasterio.open(U)
    return tl.d
d=ds(); print(d.profile, d.bounds, flush=True)
# world px (DTM) -> ortho px
L,T=4577366.0,1106618.0
def px(col,row): 
    x=L+col; y=T-row; return int(round((x-d.bounds.left)/d.res[0])), int(round((d.bounds.top-y)/d.res[1]))
c0,r0=px(12220-2048,12020-2048); N=16384; print(c0,r0, flush=True)
A=np.lib.format.open_memmap(out+'/ortho_play.npy','w+','u1',(N,N))
B=128; t0=time.time(); done=[0]
def job(i):
    for k in range(5):
        try:
            A[i:i+B]=ds().read(1,window=Window(c0,r0+i,N,B)); break
        except Exception as e:
            print(i,e,flush=True); tl.__dict__.clear(); time.sleep(2)
    done[0]+=1
    if done[0]%8==0: print(done[0]*B,'/',N,f'{time.time()-t0:.0f}s',flush=True)
def ov():
    S=32; H=d.height//S; W=d.width//S; O=np.zeros((H,W),'u1')
    def j(i):
        for k in range(5):
            try:
                r=ds().read(1,window=Window(0,i*S+S//2,W*S,1)).reshape(W,S).astype('f4'); m=(r>0); O[i]=np.where(m.sum(1)>0,(r*m).sum(1)/np.maximum(m.sum(1),1),0); break
            except Exception as e: tl.__dict__.clear(); time.sleep(2)
    with ThreadPoolExecutor(16) as ex: list(ex.map(j,range(H)))
    np.save(out+'/ortho_over.npy',O); print('overview done',O.shape,flush=True)
with ThreadPoolExecutor(12) as ex: list(ex.map(job,range(0,N,B)))
A.flush(); print('play done',flush=True); ov()
