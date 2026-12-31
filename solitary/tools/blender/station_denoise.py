"""OIDN lightmap denoise in its own process (its TBB clashes with bpy's). usage: station_denoise.py in.npy out.npy"""
import sys, os
import importlib.util
D = os.path.dirname(importlib.util.find_spec('oidn').origin)
if D+'/lib.linux.x64' not in os.environ.get('LD_LIBRARY_PATH', ''):
    if not os.path.exists(D+'/lib.linux.x64/libtbb.so.12'): os.symlink('libtbb.so.12.5', D+'/lib.linux.x64/libtbb.so.12')
    os.environ['LD_LIBRARY_PATH'] = D+'/lib.linux.x64'; os.execv(sys.executable, [sys.executable]+sys.argv)
import oidn, numpy as np
src = np.ascontiguousarray(np.load(sys.argv[1]).astype(np.float32)); dst = np.zeros_like(src); h, w = src.shape[:2]
d = oidn.NewDevice(); oidn.CommitDevice(d); f = oidn.NewFilter(d, 'RTLightmap'); oidn.SetSharedFilterImage(f, 'color', src, oidn.FORMAT_FLOAT3, w, h); oidn.SetSharedFilterImage(f, 'output', dst, oidn.FORMAT_FLOAT3, w, h); oidn.CommitFilter(f); oidn.ExecuteFilter(f); print('oidn', src.mean(), dst.mean()); assert dst.max() > 0; np.save(sys.argv[2], dst)
