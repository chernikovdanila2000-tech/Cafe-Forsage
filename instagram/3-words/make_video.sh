#!/bin/bash
# Рендер кадрів із video.html, зведення звуку (голос + ефекти + фон) і збірка MP4.
set -e
cd "$(dirname "$0")"
R=${RENDER_JS:?потрібен шлях до render5.js}
NODE_PATH=$(npm root -g) node "$R" "$PWD"
TOTAL=$(python3 -c "import json;print(json.load(open('audio.json'))['total'])")
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(lt(mod(t,8),4),(sin(2*PI*220*t)+sin(2*PI*261.63*t)+sin(2*PI*329.63*t)),(sin(2*PI*174.61*t)+sin(2*PI*220*t)+sin(2*PI*261.63*t)))*(0.55+0.45*sin(2*PI*0.5*t))*0.08':s=44100:d=$TOTAL" \
  -af "lowpass=f=900,aecho=0.8:0.7:120|240:0.3|0.2,afade=t=in:d=1,afade=t=out:st=$(python3 -c "print($TOTAL-1.5)"):d=1.5" sfx/pad.wav
python3 - <<'PY'
import json, subprocess
a=json.load(open('audio.json')); ins=[]; f=[]; L=[]
for i,(n,t) in enumerate(a['audio']+a['sfx']):
    src=f'sfx/{n}.wav' if n in ('tick','ding') else f'voice/{n}.wav'
    vol={'tick':'0.4','ding':'0.45'}.get(n,'1.0')
    ins+=['-i',src]; f.append(f'[{i}]aformat=sample_rates=44100:channel_layouts=mono,volume={vol},adelay={int(t*1000)}[s{i}]'); L.append(f'[s{i}]')
k=len(L); ins+=['-i','sfx/pad.wav']
f+=[f'{"".join(L)}amix=inputs={k}:normalize=0[fg]', f'[{k}]volume=0.5[pad]', f'[fg][pad]amix=inputs=2:normalize=0,apad,atrim=duration={a["total"]},aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=7[out]']
subprocess.run(['ffmpeg','-y','-loglevel','error',*ins,'-filter_complex',';'.join(f),'-map','[out]','-ar','48000','mix.wav'],check=True)
PY
ffmpeg -y -loglevel error -framerate 30 -i frames/%05d.jpg -i mix.wav -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -profile:v high -c:a aac -b:a 192k -shortest -movflags +faststart 3-slova-tiktok-reels.mp4
ffmpeg -y -loglevel error -i frames/00000.jpg -q:v 2 cover.jpg
rm -rf frames mix.wav
