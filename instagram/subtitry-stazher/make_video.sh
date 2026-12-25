#!/bin/bash
# Кадри з video.html + голос, ефекти й фон → MP4 1080×1920.
set -e
cd "$(dirname "$0")"
R=${RENDER_JS:?потрібен шлях до render5.js}
python3 build_timeline.py
node "$R" "$PWD"
TOTAL=$(python3 -c "import json;print(json.load(open('audio.json'))['total'])")
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='(sin(2*PI*110*t)+0.6*sin(2*PI*164.81*t)+0.4*sin(2*PI*220*t))*(0.6+0.4*sin(2*PI*0.25*t))*0.06':s=44100:d=$TOTAL" \
  -af "lowpass=f=700,aecho=0.8:0.6:180|360:0.3|0.2,afade=t=in:d=1.5,afade=t=out:st=$(python3 -c "print($TOTAL-2)"):d=2" sfx/pad.wav
python3 - <<'PY'
import json, subprocess
a = json.load(open('audio.json')); ins = []; f = []; L = []
for i, (n, t) in enumerate(a['audio'] + a['sfx']):
    src = f'sfx/{n}.wav' if n in ('glitch', 'ding') else f'voice/{n}.wav'
    vol = {'glitch': '0.5', 'ding': '0.35'}.get(n, '1.0')
    ins += ['-i', src]; f.append(f'[{i}]aformat=sample_rates=44100:channel_layouts=mono,volume={vol},adelay={int(t*1000)}[s{i}]'); L.append(f'[s{i}]')
k = len(L); ins += ['-i', 'sfx/pad.wav']
f += [f'{"".join(L)}amix=inputs={k}:normalize=0[fg]', f'[{k}]volume=0.5[pad]', f'[fg][pad]amix=inputs=2:normalize=0,apad,atrim=duration={a["total"]},aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=7[out]']
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *ins, '-filter_complex', ';'.join(f), '-map', '[out]', '-ar', '48000', 'mix.wav'], check=True)
PY
ffmpeg -y -loglevel error -framerate 30 -i frames/%05d.jpg -i mix.wav -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -c:a aac -b:a 192k -shortest -movflags +faststart subtitry-vid-stazhera.mp4
ffmpeg -y -loglevel error -ss 8.6 -i subtitry-vid-stazhera.mp4 -frames:v 1 -q:v 2 cover.jpg
rm -rf frames mix.wav
