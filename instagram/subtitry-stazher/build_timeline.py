"""timeline.json і audio.json з тривалостей озвучки."""
import json, subprocess
dur = lambda n: float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'voice/{n}.wav']))
ITEMS = [
    dict(en="It's raining cats and dogs.", emo='🌧️', wrong='Дощить котами й собаками.', right='Ллє як з відра.', ex='Take an umbrella — it’s raining cats and dogs!'),
    dict(en='Break a leg!', emo='🎭', wrong='Зламай ногу!', right='Ні пуху ні пера! (успіху)', ex='Кажуть перед виступом чи іспитом'),
    dict(en="I'm all ears.", emo='👂', wrong='Я весь з вух.', right='Я уважно слухаю.', ex='— Can I tell you something? — Sure, I’m all ears.'),
    dict(en='Come on, spill the tea!', emo='☕', wrong='Ну ж бо, розлий чай!', right='Ну ж бо, розказуй, що сталося!', ex='tea тут — плітки й новини'),
    dict(en='That bag costs an arm and a leg.', emo='👜', wrong='Ця сумка коштує руку й ногу.', right='Ця сумка коштує шалених грошей.', ex='an arm and a leg = дуже дорого'),
]
audio, sfx, scenes = [], [], []
t = 0.15
audio.append(['hook', t]); t += dur('hook') + 0.4
scenes.append(['intro', 0, t])
for k, it in enumerate(ITEMS, 1):
    s = t
    say = s + 0.5
    audio.append([f'e{k}', round(say, 3)])
    sub = say + 0.1                       # «стажерські» субтитри разом із фразою
    g = say + dur(f'e{k}') + 1.5          # пауза, щоб прочитали й посміялися
    sfx.append(['glitch', round(g, 3)])
    r = g + 0.45
    audio.append([f'r{k}', round(r, 3)])
    sfx.append(['ding', round(g + 0.32, 3)])
    t = r + dur(f'r{k}') + 0.9
    scenes.append(['item', s, t, dict(**it, n=k, sub=sub, g=g, r=r)])
s = t
audio.append(['cta', round(s + 0.3, 3)])
total = round(s + 0.3 + dur('cta') + 1.8, 2)
scenes.append(['end', s, total, {}])
json.dump(dict(total=total, n=len(ITEMS), scenes=scenes), open('timeline.json', 'w'), ensure_ascii=False)
json.dump(dict(audio=audio, sfx=sfx, total=total), open('audio.json', 'w'))
print('total', total)
