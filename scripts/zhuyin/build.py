# 注音字型建置：決定破音字讀音（教育部一字多音審訂表詞庫＋pypinyin 補判）→ 產生 js/zhuyin-rules.js，並裁切注音芫荽字型
# 用法：python scripts/zhuyin/build.py <bpmfvs 資料夾（含 phonic_table_Z.txt、poyin_db.txt、BpmfIansui-Regular.ttf）>
import json, re, sys, pathlib
from pypinyin import pinyin, Style
from fontTools import subset

SRC = pathlib.Path(sys.argv[1]); ROOT = pathlib.Path(__file__).resolve().parents[2]
corpus = json.loads((ROOT / 'scripts/zhuyin/corpus.json').read_text(encoding='utf-8'))

readings = {}
for line in (SRC / 'phonic_table_Z.txt').read_text(encoding='utf-8').splitlines():
    if not line or line[0] == '#': continue
    t = line.split('\t')
    if len(t) >= 5: readings[t[0]] = t[3:]
pats = {}
for line in (SRC / 'poyin_db.txt').read_text(encoding='utf-8').splitlines():
    if not line or line[0] == '#': continue
    p = re.split(r'\s+', line.replace('、', '/').replace('[', '').replace(']', '').strip())
    c, r = p[0].rstrip('}'), p[1]
    if c not in readings or r not in readings[c]: continue
    for v in (p[2].split('/') if len(p) > 2 and p[2] else []):
        if '*' not in v: v = v.replace(c, '*')
        if '*' in v: pats.setdefault(c, []).append((readings[c].index(r), v))

SKIP = set('一不')
# 人工校對後的修正（優先於詞庫與 pypinyin）：(字, 規則, 讀音)
OVERRIDE = [('圳', '*', 'ㄗㄨㄣˋ'), ('長', '*長的', 'ㄔㄤˊ'), ('長', '長*的', 'ㄔㄤˊ'), ('說', '訴*', 'ㄕㄨㄛ'),
            ('徵', '特*', 'ㄓㄥ')] + [('著', f'{x}*', '˙ㄓㄜ') for x in '挑跟沿藏錄試']
for c, v, r in OVERRIDE: assert r in readings[c], (c, r)   # 變調字照課本標本調（預設讀音）
def norm(b): return b.replace('˙', '').strip()
def match(text, i, c, v):
    lit = v.replace('*', c)
    for k, ch in enumerate(v):
        if ch == '*' and text[i - k:i - k + len(v)] == lit and i - k >= 0: return True
    return False

rules, report, decided = {}, [], {}
for text in corpus:
    py = pinyin(text, style=Style.BOPOMOFO, errors=lambda x: [[''] for _ in x])
    for i, c in enumerate(text):
        if c not in readings or c in SKIP: continue
        best = max(((len(v), idx, v) for idx, v in pats.get(c, []) if match(text, i, c, v)), default=None)
        guess = norm(py[i][0]) if i < len(py) else ''
        gi = next((k for k, r in enumerate(readings[c]) if norm(r) == guess), None)
        fix = next(((readings[c].index(r), v) for cc, v, r in OVERRIDE if cc == c and match(text, i, c, v)), None)
        if fix: idx, why, pat = fix[0], '人工校對', fix[1]
        elif best: idx, why, pat = best[1], '詞庫', best[2]
        elif gi is not None: idx, why = gi, 'pypinyin'; pat = text[max(0, i - 1):i + 2].replace(c, '*', 1) if gi else None
        else: idx, why, pat = 0, '預設', None
        ctx = text[max(0, i - 4):i + 5]
        if idx or (gi is not None and gi != idx):
            report.append(f'{c} → {readings[c][idx]}（{why}；pypinyin：{guess or "?"}）｜{ctx}')
        decided.setdefault(text, {}).setdefault(c, {})[i] = idx
        if pat and (idx or why == '人工校對'): rules.setdefault(c, set()).add((idx, pat, why == '人工校對'))

out = {c: [[i, p] for i, p, f in sorted(s, key=lambda x: (not x[2], -len(x[1])))] for c, s in sorted(rules.items())}
# 用網頁的挑選方式（js/zhuyin.js：依序第一個符合的規則）重跑一次，確認和上面的決定一樣
def runtime(text, i, c):
    for idx, p in out.get(c, []):
        if match(text, i, c, p): return idx
    return 0
bad = [f'{t[max(0,i-3):i+4]}' for t in corpus for i, c in enumerate(t) if c in decided.get(t, {}) and runtime(t, i, c) != decided[t][c][i]]
assert not bad, ('網頁挑選結果和建置決定不同', bad[:10])
(ROOT / 'js/zhuyin-rules.js').write_text(
    '// 自動產生（scripts/zhuyin/build.py）：破音字要選第幾個讀音，* 代表這個字本身\n'
    '// 讀音來源：注音IVS字型規格詞庫（教育部《國語一字多音審訂表》）＋ pypinyin 補判，已人工檢查\n'
    f'export const RULES = {json.dumps(out, ensure_ascii=False)};\n', encoding='utf-8')
(ROOT / 'scripts/zhuyin/report.txt').write_text('\n'.join(sorted(set(report))), encoding='utf-8')

# 字型只留網站用得到的字（所有程式與頁面裡的中文＋標點）
chars = set(''.join(corpus))
for p in list((ROOT / 'js').glob('*.js')) + [ROOT / 'index.html']:
    chars |= set(re.findall(r'[\u3000-\u303f\u3100-\u312f\u4e00-\u9fff\uff00-\uffef]', p.read_text(encoding='utf-8')))
chars |= set('0123456789０１２３４５６７８９？！，。、：；「」（）')
uni = sorted(ord(c) for c in chars) + list(range(0xE01E0, 0xE01F0))
opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = []; opt.name_IDs = ['*']; opt.notdef_outline = True
font = subset.load_font(str(SRC / 'BpmfIansui-Regular.ttf'), opt)
s = subset.Subsetter(opt); s.populate(unicodes=uni); s.subset(font)
dst = ROOT / 'fonts/bpmf-iansui-sub.woff2'; dst.parent.mkdir(exist_ok=True)
subset.save_font(font, str(dst), opt)
print(f'規則 {len(out)} 字；檢查清單 {len(set(report))} 筆；字型 {len(chars)} 字 {dst.stat().st_size // 1024} KB')
