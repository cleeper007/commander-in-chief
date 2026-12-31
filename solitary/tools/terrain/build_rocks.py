"""Scanned CC0 rocks (Poly Haven) -> 3 LODs with normals baked from the scan, one shared 2-page atlas.
usage: python3 -I build_rocks.py <scratch> <out_assets>   out: data/rocks.bin(+.json), tex/ground_rocks{0,1}.webp (grey stack nx,ny,lum)"""
import bpy,sys,os,json,zlib,numpy as np
from PIL import Image
S,OUT=sys.argv[1],sys.argv[2]; R=S+'/terrain/src/'; W=S+'/terrain/bake'; os.makedirs(W,exist_ok=True)
B,M,C,P=(3000,800,170,48),(1100,300,80,28),(9000,2400,500,160),(260,70,24,12)
# name, folder, object name match, slot(page,x,y,size), lods, group
L=[('b03','namaqualand_boulder_03','',(0,0,0,1024),B),('b04','namaqualand_boulder_04','',(0,1024,0,1024),B),('b06','namaqualand_boulder_06','',(0,0,1024,1024),B),('c02','namaqualand_cliff_02','',(0,1024,1024,1024),C),
 ('c01','namaqualand_cliff_01','',(1,0,0,1024),C),('b05','namaqualand_boulder_05','',(1,1024,0,1024),B)]
sm=[('m01','moon_rock_01','LOD0'),('m02','moon_rock_02',''),('m03','moon_rock_03',''),('m04','moon_rock_04',''),('m05','moon_rock_05',''),('m06','moon_rock_06',''),('r07','rock_07','')]
for i,(a,b,c) in enumerate(sm): L.append((a,b,c,(1,(i%4)*512,1024+(i//4)*512,512),M))
for k in 'abcde': L.append(('s'+k,'namaqualand_stones_01','_'+k,(1,3*512,1536,512),P))
ONLY=os.environ.get('ONLY','').split(',') if os.environ.get('ONLY') else None
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=16; s.cycles.use_denoising=False
def bake(name,folder,match,slot,lods):
    reset(); bpy.ops.import_scene.gltf(filepath=f'{R}{folder}/1k/{folder}_1k.gltf'); obs=[o for o in bpy.data.objects if o.type=='MESH']; hi=[o for o in obs if match in o.name][0]
    for o in obs:
        if o!=hi: bpy.data.objects.remove(o)
    hi.location=(0,0,0); bpy.context.view_layer.objects.active=hi; hi.select_set(True); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    v=np.empty(len(hi.data.vertices)*3); hi.data.vertices.foreach_get('co',v); v=v.reshape(-1,3); lo_,hi_=v.min(0),v.max(0); ctr=(lo_+hi_)/2; ctr[2]=lo_[2]; sc=1/max(hi_[0]-lo_[0],hi_[1]-lo_[1])
    v=(v-ctr)*sc; hi.data.vertices.foreach_set('co',v.ravel()); hi.data.update(); dims=((hi_-lo_)*sc).tolist()
    out=[]; n0=len(hi.data.polygons); lows=[]
    for t in lods:
        o=hi.copy(); o.data=hi.data.copy(); bpy.context.collection.objects.link(o); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        m=o.modifiers.new('d','DECIMATE'); m.ratio=min(1,t/n0); m.use_collapse_triangulate=True; bpy.ops.object.modifier_apply(modifier='d')
        if len(o.data.polygons)>t*1.3: # uv seams stall collapse on tiny targets
            m=o.modifiers.new('w','WELD'); m.merge_threshold=.004; bpy.ops.object.modifier_apply(modifier='w'); m=o.modifiers.new('d','DECIMATE'); m.ratio=t/len(o.data.polygons); m.use_collapse_triangulate=True; bpy.ops.object.modifier_apply(modifier='d')
        if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
        o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons)); lows.append(o); o.hide_render=True
    # bake scan detail into lod0's tangent space (cached)
    if os.path.exists(f'{W}/{name}.npz') and not (ONLY and name in ONLY): lods=[]
    sz=slot[3]; low=lows[0]; low.hide_render=False; mat=bpy.data.materials.new('bk'); mat.use_nodes=True; low.data.materials.clear(); low.data.materials.append(mat); nt=mat.node_tree
    res={}
    for kind in(('NORMAL','AO','DIFFUSE') if lods else ()):
        im=bpy.data.images.new('t'+kind,sz,sz,float_buffer=True,is_data=True); nd=nt.nodes.new('ShaderNodeTexImage'); nd.image=im; nt.nodes.active=nd
        bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active=low; hi.hide_render=False
        kw=dict(type=kind,use_selected_to_active=True,cage_extrusion=.03,max_ray_distance=.08,margin=6)
        if kind=='DIFFUSE': kw['pass_filter']={'COLOR'}
        if kind=='NORMAL': kw['normal_space']='TANGENT'
        bpy.context.scene.cycles.samples=24 if kind=='AO' else 4
        bpy.ops.object.bake(**kw); a=np.empty(sz*sz*4,'f4'); im.pixels.foreach_get(a); res[kind]=a.reshape(sz,sz,4)[::-1,:,:3]
    if lods: np.savez_compressed(f'{W}/{name}.npz',**res)
    for o in lows:
        me=o.data; me.calc_loop_triangles(); uvl=me.uv_layers[0].data; nl=len(me.loops); uv=np.empty(nl*2); uvl.foreach_get('uv',uv); uv=uv.reshape(-1,2); vi=np.empty(nl,'i4'); me.loops.foreach_get('vertex_index',vi)
        co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); nr=np.empty(nl*3); me.corner_normals.foreach_get('vector',nr); nr=nr.reshape(-1,3)
        tr=np.empty(len(me.loop_triangles)*3,'i4'); me.loop_triangles.foreach_get('loops',tr)
        key=np.concatenate([np.round(co[vi]*32000/1.5),np.round(uv*8192),np.round(nr*127)],1).astype('i4'); k,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
        out.append((co[vi][first],nr[first],np.clip(uv[first],0,1),inv[tr]))
    return dims,out
def main():
    blob=[]; meta=dict(types=[]); off=0
    for e in L:
        name=e[0]; c=f'{W}/{name}.geo4.npy'
        if os.path.exists(c) and not (ONLY and name in ONLY): dims,lods=np.load(c,allow_pickle=True)
        else:
            dims,lods=bake(*e); np.save(c,np.array([dims,lods],dtype=object),allow_pickle=True)
        pg,x,y,sz=e[3]; T=dict(name=name,page=pg,dims=dims,lods=[])
        for co,nr,uv,ix in lods:
            pos=np.stack([co[:,0],co[:,2],-co[:,1]],1); n=np.stack([nr[:,0],nr[:,2],-nr[:,1]],1); U=(x+np.clip(uv[:,0],.004,.996)*sz)/2048; V=(y+np.clip(1-uv[:,1],.004,.996)*sz)/2048
            a=[(np.round(pos/1.5*32767)).astype('<i2').T.tobytes(),(np.round(np.clip(n,-1,1)*127)).astype('i1').T.tobytes(),(np.round(np.stack([U,V])*65535)).astype('<u2').tobytes(),np.asarray(ix).astype('<u2').tobytes()]
            b=b''.join(a); b+=b'\0'*((-len(b))%4); T['lods'].append(dict(v=len(pos),i=len(ix),off=off)); off+=len(b); blob.append(b)
        meta['types'].append(T); print(name,[round(q,2) for q in dims],[(l['v'],l['i']//3) for l in T['lods']],flush=True)
    co=zlib.compressobj(9,zlib.DEFLATED,-15,9); z=co.compress(b''.join(blob))+co.flush(); open(OUT+'/data/rocks.bin','wb').write(z); json.dump(meta,open(OUT+'/data/rocks.json','w'))
    from scipy import ndimage as nd
    for pg in(0,1):
        P_=np.full((3,2048,2048),.5); P_[2]=.5
        for e in L:
            if e[3][0]!=pg: continue
            f=np.load(f'{W}/{e[0]}.npz'); n,ao,df=f['NORMAL'],f['AO'][...,0],f['DIFFUSE']; x,y,sz=e[3][1:]; ok=(np.abs(n).sum(-1)>.05); 
            if e[0][0]=='s' and e[0]!='sa': pass
            l=df@np.array([.35,.5,.15]); lb=nd.gaussian_filter(np.where(ok,l,0),sz/8)/np.maximum(nd.gaussian_filter(ok*1.,sz/8),1e-3); r=np.clip(l/np.maximum(lb,1e-3),.3,2.6)**.8*np.clip(lb/np.median(lb[ok]),.7,1.4)**.5*(.35+.65*ao)
            sl=(slice(y,y+sz),slice(x,x+sz)); 
            for k,v in((0,n[...,0]),(1,n[...,1]),(2,np.clip(r*.45,0,1)**(1/1.6))): P_[k][sl]=np.where(ok,v,P_[k][sl])
        Image.fromarray((np.clip(np.concatenate(P_),0,1)*255+.5).astype('u1')).save(f'{OUT}/tex/ground_rocks{pg}.webp',quality=76,method=6)
    print('rocks.bin',len(z)/1e6,[os.path.getsize(f'{OUT}/tex/ground_rocks{p}.webp')/1e6 for p in(0,1)])
main()
