import json,sys,subprocess,os
# usage: clip.py recdir start end out.mp4   (seconds from first frame)
d,a,b,out=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),sys.argv[4]
idx=json.load(open(f'{d}/index.json'))['index']; t0=idx[0][1]
fr=[(n,t-t0) for n,t in idx]
lines=[]; prev=None
sel=[x for x in fr if a<=x[1]<b]
before=[x for x in fr if x[1]<a]
if before: sel=[(before[-1][0],a)]+sel
for i,(n,t) in enumerate(sel):
    t=max(t,a); nxt=sel[i+1][1] if i+1<len(sel) else b
    lines.append(f"file '{os.path.abspath(d)}/frames/{n}'\nduration {max(nxt-t,0.001):.4f}")
lines.append(f"file '{os.path.abspath(d)}/frames/{sel[-1][0]}'")
open('/tmp/_c.txt','w').write('\n'.join(lines))
subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i','/tmp/_c.txt','-vf','fps=30,scale=1920:1080:flags=lanczos,format=yuv420p','-c:v','libx264','-crf','14','-preset','fast',out],check=True)
