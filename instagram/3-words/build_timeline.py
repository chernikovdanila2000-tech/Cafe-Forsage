"""Будує timeline.json і audio.json з тривалостей озвучки (відлік — справжні 3 секунди)."""
import json, subprocess
dur=lambda n: float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'voice/{n}.wav']))
words=[
 dict(en='Comfortable', parts=[['Comf',0],['or',1],['table',0]], wrong='комфортейбл', right='<b>КАМФ</b>-тебл', tip='Середина слова просто зникає'),
 dict(en='Wednesday', parts=[['We',0],['d',1],['nesday',0]], wrong='веднесдей', right='<b>ВЕНЗ</b>-дей', tip='Перша «d» — німа'),
 dict(en='Receipt', parts=[['Recei',0],['p',1],['t',0]], wrong='реціпт', right='рі-<b>СІТ</b>', tip='Receipt — це чек. «p» мовчить'),
]
audio=[];sfx=[];scenes=[]; t=0.1
def say(n,gap):
    global t
    s=t; audio.append([n,round(t,3)]); t+=dur(n)+gap; return s
say('hook',.2); scenes.append(['intro',0,t])
for k,w in enumerate(words,1):
    s=t; cd=s+.15; rev=cd+3.0
    sfx+=[['tick',round(cd+i*1.0,3)] for i in range(3)]; sfx.append(['ding',round(rev,3)])
    t=rev+.05; say(f'w{k}',.15); xs=say(f'x{k}',.35)
    scenes.append(['word',s,t,dict(**w,n=k,cd=cd,rev=rev,x=xs,xd=dur(f'x{k}'))])
s=t; c=say('cta',0); total=round(t+1.2,2)
scenes.append(['end',s,total,dict(next=c+2.2)])
json.dump(dict(total=total,scenes=scenes,caps=[]),open('timeline.json','w'),ensure_ascii=False)
json.dump(dict(audio=audio,sfx=sfx,total=total),open('audio.json','w'))
print('total',total)
