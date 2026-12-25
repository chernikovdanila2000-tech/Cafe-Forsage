"""Спрощене перетворення українського тексту у фонетичний запис (IPA) для HolosTTS.
Наголос ставиться вручну: «+» після наголошеної голосної (сло+во)."""
import re

VOW = {'а': 'a', 'е': 'ɛ', 'и': 'ɪ', 'і': 'i', 'о': 'ɔ', 'у': 'u'}
IOT = {'я': 'a', 'ю': 'u', 'є': 'ɛ', 'ї': 'i'}
CONS = {'б': 'b', 'в': 'ʋ', 'г': 'ɦ', 'ґ': 'ɡ', 'д': 'd', 'ж': 'ʒ', 'з': 'z', 'й': 'j', 'к': 'k', 'л': 'l',
        'м': 'm', 'н': 'n', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'ф': 'f', 'х': 'x', 'ц': 't͡s',
        'ч': 't͡ʃ', 'ш': 'ʃ', 'щ': 'ʃt͡ʃ'}
SOFTENABLE = set('бвгґджзклмнпрстфхцчшщ')  # перед «і» приголосні пом'якшуються
VOWELS = set('аеиіоуяюєї')


def word_ipa(w):
    w = w.replace('’', "'").replace('ʼ', "'")
    out = []  # список складових: (ipa, is_vowel, stressed)
    i = 0
    while i < len(w):
        ch = w[i]
        stressed = i + 1 < len(w) and w[i + 1] == '+'
        k = i + 2 if stressed else i + 1
        nxt = w[k] if k < len(w) else ''
        prev = w[i - 1] if i > 0 else ''
        if ch == '+':
            i += 1; continue
        if ch in VOW:
            out.append([VOW[ch], True, stressed])
        elif ch in IOT:
            after_cons = out and not out[-1][1] and prev not in "'" and out[-1][0] != 'j'
            if ch == 'ї' or not after_cons:
                out.append(['j', False, False])
            else:
                c = out[-1][0]
                out[-1][0] = c[:-1] + 'ʲː' if c.endswith('ː') else c + 'ʲ'
            out.append([IOT[ch], True, stressed])
        elif ch == 'ь':
            if out and not out[-1][1]: out[-1][0] += 'ʲ'
        elif ch == "'":
            pass
        elif ch == 'д' and nxt in ('ж', 'з') and not stressed:
            out.append(['d͡ʒ' if nxt == 'ж' else 'd͡z', False, False]); i += 2; continue
        elif ch in CONS:
            ipa = CONS[ch]
            if ch == 'в':
                # «в» після голосної перед приголосною або в кінці — нескладове [u̯]
                if out and out[-1][1] and (nxt == '' or nxt not in VOWELS):
                    ipa = 'u̯'
            if ch in SOFTENABLE and nxt == 'і':
                ipa += 'ʲ'
            # подвоєна приголосна
            if out and not out[-1][1] and out[-1][0].rstrip('ʲ') == ipa.rstrip('ʲ') and ch != 'в':
                out[-1][0] = ipa + 'ː'
            else:
                out.append([ipa, False, False])
        else:
            out.append([ch, False, False])
        i += 1
    # наголос: «ˈ» на початку наголошеного складу
    res = []
    for k, (p, v, s) in enumerate(out):
        if v and s:
            j = k
            while j > 0 and not out[j - 1][1] and out[j - 1][0] != 'u̯' and out[j - 1][0] != 'j' or (j > 0 and out[j - 1][0] == 'j' and j == k):
                j -= 1
            onset = k - j
            has_prev_vowel = any(x[1] for x in out[:j])
            if has_prev_vowel and onset >= 2:
                two = [x[0].rstrip('ʲː') for x in out[k - 2:k]]
                onset = 2 if two[1] in ('r', 'l', 'ʋ') and two[0] not in ('r', 'l', 'j', 'm', 'n') else 1
            res.insert(len(res) - onset, 'ˈ')
        res.append(p)
    return ''.join(res)


def to_ipa(text):
    text = text.lower().replace('«', '').replace('»', '').replace('“', '').replace('”', '')
    return re.sub(r"[а-яіїєґ'’ʼ+]+", lambda m: word_ipa(m.group(0)), text)


if __name__ == '__main__':
    import sys
    for line in sys.argv[1:]: print(to_ipa(line))
