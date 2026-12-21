import subprocess, os, json
R = '/Users/carsonleeper/commander-in-chief'
W = os.path.dirname(os.path.abspath(__file__))
SEG = f'{W}/seg'; os.makedirs(SEG, exist_ok=True)
FPS = 30
ENC = ['-c:v', 'libx264', '-crf', '15', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', str(FPS), '-an']
GRADE = 'eq=contrast=1.12:saturation=0.9,noise=alls=7:allf=t,vignette=PI/4.5'

def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)

def fades(d, fi=0.0, fo=0.0):
    f = []
    if fi: f.append(f'fade=in:st=0:d={fi}')
    if fo: f.append(f'fade=out:st={d - fo:.3f}:d={fo}')
    return f

def card(name, d, fi=0.25, fo=0.25, zoom=0.0006):
    n = int(d * FPS)
    vf = [f"zoompan=z='1+{zoom}*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1920x1080:fps={FPS}", *fades(d, fi, fo)]
    out = f'{SEG}/{len(segs):02d}_{name}.mp4'
    ff('-loop', '1', '-i', f'{W}/cards/{name}.png', '-t', str(d), '-vf', ','.join(vf), *ENC, out)
    segs.append((out, d))

def raw(name, ss, d, fi=0.0, fo=0.0, speed=1.0):
    vf = [f'setpts=PTS/{speed}', 'scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos', 'crop=1920:1080', GRADE, f'fps={FPS}', *fades(d, fi, fo)]
    out = f'{SEG}/{len(segs):02d}_{name}.mp4'
    ff('-ss', str(ss), '-i', f'{R}/video/{name}.mp4', '-t', str(d * speed), '-vf', ','.join(vf), '-t', str(d), *ENC, out)
    segs.append((out, d))

def rec(tag, rdir, a, b, crop=None, zoom=(1.0, 1.0), fi=0.0, fo=0.0, speed=1.0):
    """Screen recording slice; optional crop box (x,y,w,h) and a slow push from zoom[0] to zoom[1]."""
    tmp = f'{SEG}/_tmp.mp4'
    subprocess.run(['python3', f'{W}/clip.py', rdir, str(a), str(b), tmp], check=True, cwd=W)
    d = (b - a) / speed
    vf = [f'setpts=PTS/{speed}']
    if crop: vf.append(f'crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]},scale=1920:1080:flags=lanczos')
    if zoom != (1.0, 1.0):
        z0, z1 = zoom
        z = f'({z0}+({z1}-{z0})*t/{d})'
        vf.append(f"scale=w='trunc(1920*{z}/2)*2':h='trunc(1080*{z}/2)*2':eval=frame:flags=lanczos,crop=1920:1080")
    vf += [f'fps={FPS}', 'noise=alls=3:allf=t', *fades(d, fi, fo)]
    out = f'{SEG}/{len(segs):02d}_{tag}.mp4'
    ff('-i', tmp, '-vf', ','.join(vf), '-t', f'{d:.3f}', *ENC, out)
    segs.append((out, d))

def black(d):
    out = f'{SEG}/{len(segs):02d}_black.mp4'
    ff('-f', 'lavfi', '-i', f'color=black:s=1920x1080:r={FPS}', '-t', str(d), *ENC, out)
    segs.append((out, d))

segs = []
SCOPE = (20, 85, 1380, 776)   # the four-feed tactical scope, cropped off the sidebar

# ---- cold open ----
card('c1', 3.6, fi=0.6)                                          # 0
card('c2', 2.2, fi=0.05, zoom=0.0012)                            # 1  boom
card('c3', 2.4)                                                  # 2
rec('board', 't1', 3.2, 6.0, zoom=(1.0, 1.12), fi=0.2)           # 3  music in
rec('strike', 't1', 11.4, 15.9, zoom=(1.35, 1.5))               # 4  authorize natanz
card('c4', 1.6)                                                  # 5
raw('carrier-launch', 0.6, 1.9)                                  # 6
raw('tlam-launch', 0.8, 1.8)                                     # 7
raw('b52-launch', 1.0, 1.6)                                      # 8
rec('scope', 't1', 30.0, 35.5, crop=SCOPE, zoom=(1.0, 1.06))     # 9
# ---- impacts ----
raw('airdefense-hit-a', 1.2, 1.5)                                # 10
raw('naval-hit-a', 0.6, 1.2)                                     # 11
raw('tel-hit-a', 0.8, 1.2)                                       # 12
raw('ship-hit-b', 1.2, 1.3)                                      # 13
raw('irgc-hq-kill', 2.4, 2.6)                                    # 14
rec('bda', 't1', 62.2, 65.4, zoom=(1.3, 1.42))                  # 15
# ---- they answer ----
card('c5', 1.6)                                                  # 16
rec('report5', 'w1', 98.4, 101.4, zoom=(1.3, 1.42))             # 17  hormuz vo
card('c6', 1.6)                                                  # 18
rec('call', 'w1', 3.9, 7.6, zoom=(1.45, 1.65))                     # 19  phone
# ---- the bomb ----
card('c7', 1.8)                                                  # 20  alarm
rec('nsa', 'w1', 114.6, 119.2, zoom=(1.5, 1.75))                 # 21
rec('feed', 'w1', 121.6, 125.0, zoom=(1.3, 1.45))                # 22  nsa call starts
raw('nuclear-test', 6.0, 6.4)                                    # 23
rec('football', 'w1', 135.9, 139.6, zoom=(1.25, 1.4))            # 24
card('c8', 3.2)                                                  # 25
raw('slbm-launch', 2.0, 2.6, fo=0.1)                             # 26
black(0.5)                                                       # 27
card('title', 7.0, fi=0.4, fo=1.2, zoom=0.0003)                  # 28

with open(f'{SEG}/list.txt', 'w') as f:
    for p, _ in segs: f.write(f"file '{p}'\n")
starts = []; t = 0
for p, d in segs: starts.append(round(t, 3)); t += d
json.dump({'starts': starts, 'total': t}, open(f'{SEG}/timing.json', 'w'))
ff('-f', 'concat', '-safe', '0', '-i', f'{SEG}/list.txt', '-c', 'copy', f'{W}/video_only.mp4')
print('total', round(t, 2)); print(list(enumerate(starts)))
