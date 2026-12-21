import subprocess, os
A = '/Users/carsonleeper/commander-in-chief/audio'
W = os.path.dirname(os.path.abspath(__file__))
TOTAL = 82.0
MUSIC_AT, MUSIC_FROM = 8.2, 91.2
# (file, at seconds, volume, max duration or None)
cues = [
    ('radio-chatter-1.m4a', 0.0, 0.55, 8.0),
    ('klaxon.wav', 1.8, 0.7, None),
    ('impact.wav', 3.6, 1.0, None),
    ('retaliation.wav', 3.65, 0.8, None),
    ('target-marked.mp3', 12.6, 0.8, None),
    ('strike-force-initiated.mp3', 13.9, 1.1, None),
    ('launch.wav', 17.3, 0.9, None),
    ('launch.wav', 19.1, 0.9, None),
    ('radio-chatter-2.m4a', 22.4, 0.45, 5.4),
    ('impact.wav', 28.0, 1.0, None),
    ('impact.wav', 29.5, 0.9, None),
    ('impact.wav', 30.7, 1.0, None),
    ('impact.wav', 31.9, 0.9, None),
    ('retaliation.wav', 33.2, 1.0, None),
    ('bda-report.mp3', 35.8, 0.9, None),
    ('klaxon.wav', 38.9, 0.8, None),
    ('hormuz-closure.mp3', 40.6, 1.15, None),
    ('phone-ring.m4a', 45.1, 0.9, None),
    ('phone-ring.m4a', 47.0, 0.6, 1.8),
    ('nuclear-alert.mp3', 48.8, 0.8, None),
    ('nuclear-alert.mp3', 50.3, 0.8, None),
    ('nuclear-alert.mp3', 51.8, 0.7, None),
    ('nuclear-alert.mp3', 53.3, 0.6, None),
    ('nsa-nuclear-call.mp3', 55.0, 1.25, None),
    ('retaliation.wav', 58.7, 0.7, None),
    ('cable.wav', 65.0, 0.7, None),
    ('launch.wav', 72.0, 1.0, None),
    ('impact.wav', 74.5, 1.0, None),
    ('impact.wav', 75.0, 0.8, None),
]
duck = [(13.8, 19.4), (40.5, 43.9), (54.9, 66.2)]
dexpr = '+'.join(f'between(t,{a},{b})' for a, b in duck)
inputs, fc, labels = [], [], []
# music
inputs += ['-i', f'{A}/soundtrack.mp3']
mlen = TOTAL - MUSIC_AT
fc.append(f"[0:a]atrim={MUSIC_FROM}:{MUSIC_FROM + mlen},asetpts=PTS-STARTPTS,afade=in:d=0.6,"
          f"afade=out:st={mlen - 3.5}:d=3.5,adelay={int(MUSIC_AT * 1000)}:all=1,"
          f"volume='if({dexpr},0.32,0.85)':eval=frame[m]")
labels.append('[m]')
for i, (f, at, vol, mx) in enumerate(cues, start=1):
    inputs += ['-i', f'{A}/{f}']
    trim = f'atrim=0:{mx},' if mx else ''
    fade = f'afade=out:st={mx - 0.6}:d=0.6,' if mx else ''
    fc.append(f'[{i}:a]aformat=sample_rates=48000:channel_layouts=stereo,{trim}{fade}volume={vol},adelay={int(at * 1000)}:all=1[c{i}]')
    labels.append(f'[c{i}]')
fc.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0:duration=longest,atrim=0:{TOTAL},"
          f"aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11[out]")
subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-i', f'{W}/video_only.mp4', '-filter_complex', ';'.join(fc),
                '-map', f'{len(cues) + 1}:v', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k',
                '-ar', '48000', '-movflags', '+faststart', '-shortest', f'{W}/trailer.mp4'], check=True)
print('ok')
