# -*- coding: utf-8 -*-
"""配音逐字查核：確認 TTS 音檔「真的照稿念」。移植自 2026-10-02 資安宣導動畫專案（16 句全數用它把關）。

兩套互補的辨識器交叉比對，在「讀音層級」（無聲調拼音＋臺灣口音常見合流）對齊，
同音字、辨識器選字差異都不算念錯：
  1. Whisper large-v3（有語言模型，文字乾淨，但會把聽到的詞「腦補」成更常見的詞）
  2. wav2vec2 CTC（純聲學，選字很吵，但不腦補）
規則：
  - 稿子的每個音節，至少要被其中一套在對齊位置上聽到；兩套都沒聽到 = 未確認 → 不合格。
  - 🔴 數字的每個音節必須由「純聲學」那一套確認：Whisper 會直接輸出阿拉伯數字，
    分不出「三百一十六」和「三一六」。
  - 兩套都在同一位置多聽到 2 個以上音節 = 可能多念了字 → 不合格。
  - 🔴 辨識結果簡轉繁只能用 OpenCC `s2tw`（只換字）。`s2twp` 會整詞換成臺灣慣用語
    （查看→檢視、打開→開啟、連接→連線），讓人誤以為配音自己換了詞。
  - 百分比先統一成「百分之…」再比對（Whisper 寫「75%」、純聲學聽到「百分之七十五」；不統一的話兩邊的
    對齊位置錯開，句尾多念一長串會偵測不到）。
語言（2026-10-02 加；只有漢字的短句，Gemini 不提示會念成日文）：
  - 🔴 Whisper 指定 language="zh" 的轉寫不能證明「念的是中文」：聽到日文的「目標設定」照樣寫出
    「目標設定」，上面的規則全部通過。語言要另外查：
  - 純聲學對上 80% 以上的漢字音節（而且漢字音節至少 4 個）→ 一定是中文。它是中文模型，
    念成別的語言對不上幾個音節（實測念錯語言的 49 個音檔最多對上 50%）。一般長度的句子到這裡就結束。
  - 不到這個標準（句子很短、或真的念錯語言）→ 多做一次 Whisper「不指定語言」的語言偵測，
    中文的機率低於 10% → 不合格；稿子裡有英文字時，英文的機率一起算（「按 Enter」聽起來本來就像英文）。
    實測念錯語言的 49 個音檔（45 個日文、4 個數字念成英文）中文機率都在 0.7% 以下；
    稿子全是中文、語音半秒以上的 223 個中文音檔最低 41%。
  - 看的是「中文的機率」，不是語言偵測的第一名：不到一秒的中文短句第一名偶爾不是中文
    （「第一名」0.71 秒：韓文 49%、中文 41%）。也不能只看「純聲學對上一半」
    （念成日文的「自由時間」碰巧對上 2/4）。
  - 語音不到 0.5 秒時語言偵測不可靠：不查、只提醒自己聽。
聲調可疑（只提醒，不影響合格與否）：
  - 上面的比對不看聲調。另外列出「兩套都聽到了這個音節，但兩邊選的字都沒有任何一個聲調跟稿字相同」的字
    （實例：稿子「鑰匙」，兩套都寫成「腰石／腰識」→ 標出「鑰」，人耳確認那個 take 聲調真的怪）。
  - 可以念輕聲的字（的、了、匙…）不看；只要有一套選到同聲調的字就不標。
  - 2026-10-02 用專案 16 句通過人工審查的配音試過：554 個音節（實際比了聲調的 487 個）沒有誤報。
    沒標出來不代表聲調一定對；被標出來的字請自己聽，不對就重生一個 take。
這是機器查核，不能取代人耳試聽（語氣、情緒、順不順耳要人聽）。

需求：pip install numpy soundfile librosa faster-whisper transformers torch opencc pypinyin
     （pypinyin 也可以 `pip install --target _vendor pypinyin` 放在本檔旁邊）
     第一次執行會下載兩個模型（Whisper large-v3、jonatasgrosman/wav2vec2-large-xlsr-53-chinese-zh-cn）。
     CPU 即可。2026-10-02 實測：載入兩個模型約 45 秒，之後每句 10–20 秒，記憶體尖峰約 4.6 GB；
     記憶體吃緊時先關掉其他程式再跑。

用法：
    python tts_verify.py assets/narration/takes/page-01_t1.wav "稿子原文"
    python tts_verify.py a.wav --text-file line.txt --json a.verify.json    # JSON 內含每個音節的起始時間 ct
    python tts_verify.py a.wav "English line" --no-lang-check               # 稿子本來就不是中文時才用
    （合格回傳 0，不合格回傳 1）
當模組用：
    import tts_verify
    r = tts_verify.verify_wav("a.wav", "稿子原文")     # r["ok"]、r["unconfirmed"]、r["extra"]、r["whisper"]、r["ctc"]
    r["lang_problem"]                                  # 念成別的語言時的說明（這時 ok 是 False）；沒問題是 None
    r["lang_note"]                                     # 語音太短、語言沒查到時的提醒；沒有是 None
    r["tone_suspects"]                                 # [(位置, 稿字, Whisper 選的字, CTC 選的字)]；空＝沒有可疑
    ct = tts_verify.char_times("稿子原文", r["words"], r["dur"])   # 每個音節的起始秒數（對嘴、字幕、動畫對位用）
"""
import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if (HERE / "_vendor").is_dir():
    sys.path.insert(0, str(HERE / "_vendor"))

import numpy as np  # noqa: E402
from pypinyin import Style, pinyin  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

WHISPER_SIZE = "large-v3"
CTC_MODEL = "jonatasgrosman/wav2vec2-large-xlsr-53-chinese-zh-cn"
LANG_CHECK = True        # 語言查核。False＝只做逐字比對（被念成日文的短句會放行，不建議關）
LANG_MIN_SPEECH = 0.5    # 語音不到這麼長（秒）時語言偵測不可靠：不採信，只提醒自己聽
LANG_CTC_SURE = 0.8      # 純聲學對上這個比例以上的漢字音節（而且漢字音節至少 LANG_CTC_MIN_N 個）＝一定是中文，
LANG_CTC_MIN_N = 4       # 不必再做語言偵測；不到就看語言偵測
LANG_P_MIN = 0.1         # 語言偵測給「中文」（稿子有英文字時加上「英文」）的機率低於這個值＝念成別的語言了


# ---------- 音訊 ----------
def read_wav(path):
    import soundfile as sf
    y, sr = sf.read(str(path), dtype="float32", always_2d=False)
    if y.ndim > 1:
        y = y.mean(axis=1)
    return y, sr


def resample(y, sr, target):
    if sr == target:
        return y
    import librosa
    return librosa.resample(y, orig_sr=sr, target_sr=target, res_type="soxr_hq")


# ---------- 文字正規化 ----------
_DIG = "零一二三四五六七八九"
_PUNC = re.compile(r"[\s，。！？、；：「」『』（）()《》〈〉…—\-–,.!?;:\"'｜|~～·]")


def num_to_zh(n):
    n = int(n)
    if n < 10:
        return _DIG[n]
    if n < 20:
        return "十" + (_DIG[n % 10] if n % 10 else "")
    if n < 100:
        return _DIG[n // 10] + "十" + (_DIG[n % 10] if n % 10 else "")
    if n < 1000:
        h, r = divmod(n, 100)
        s = _DIG[h] + "百"
        if r == 0:
            return s
        if r < 10:
            return s + "零" + _DIG[r]
        return s + _DIG[r // 10] + "十" + (_DIG[r % 10] if r % 10 else "")
    if n < 10000:
        t, r = divmod(n, 1000)
        s = _DIG[t] + "千"
        if r == 0:
            return s
        if r < 100:
            return s + "零" + num_to_zh(r)
        return s + num_to_zh(r)
    return str(n)


_PCT = re.compile(r"((?:\d+(?:\.\d+)?\s*[~～\-–—]\s*)?\d+(?:\.\d+)?)\s*[%％]")


def _pct(text):
    """「75%」→「百分之75」、「5~10%」→「百分之5~10」、「100%」→「百分之百」：中文先念「百分之」再念數字。
    Whisper 寫「75%」、CTC 聽到「百分之七十五」；不先統一，兩邊的對齊位置會錯開，句尾多念就偵測不到。"""
    return _PCT.sub(lambda m: "百分之" + ("百" if m.group(1) == "100" else m.group(1)), text)


def normalize(text):
    """百分比與數字展開成中文讀法、去標點與空白、英文轉大寫、統一常見異體字（辨識器用字差異，不算念錯）。"""
    t = re.sub(r"\d+", lambda m: num_to_zh(m.group(0)), _pct(text))
    t = _PUNC.sub("", t).upper()
    return t.replace("賬", "帳").replace("裏", "裡").replace("纔", "才").replace("爲", "為").replace("麽", "麼")


_CC = None


def to_tw(text):
    """辨識結果簡→繁。只能用 s2tw（只換字）；s2twp 會連詞一起換，害查核誤判成念錯。"""
    global _CC
    if _CC is None:
        import opencc
        _CC = opencc.OpenCC("s2tw")
    return _CC.convert(text)


# ---------- 讀音層級對齊 ----------
_LETTER = {
    "A": {"a", "ei", "ai"}, "I": {"ai", "a"}, "B": {"bi"}, "C": {"xi", "si"}, "D": {"di"},
    "E": {"yi", "e"}, "G": {"ji"}, "K": {"kei", "ke"}, "O": {"ou", "o"}, "P": {"pi"},
    "Q": {"qiu", "kiu"}, "T": {"ti"}, "U": {"you"}, "V": {"wei"}, "Y": {"wai"},
}
_READ = {}


def _fz(p):
    """無聲調拼音 → 模糊鍵（捲舌、前後鼻音合流，臺灣華語常見）。"""
    p = p.lower().replace("ü", "v")
    for a, b in (("zh", "z"), ("ch", "c"), ("sh", "s")):
        if p.startswith(a):
            p = b + p[2:]
    if p.endswith("ng"):
        p = p[:-1]
    return p


def readings(ch):
    if ch in _READ:
        return _READ[ch]
    if ch.isascii() and ch.upper() in _LETTER:
        r = set(_LETTER[ch.upper()]) | {ch.upper()}
    elif "一" <= ch <= "鿿":
        r = {_fz(x) for x in pinyin(ch, style=Style.NORMAL, heteronym=True)[0]}
    else:
        r = {ch.upper()}
    _READ[ch] = r
    return r


_TONE = {}


def tones(ch):
    """這個字可能的聲調：'1'–'4'，'5'＝輕聲（破音字會有好幾個）。不是漢字回傳空集合。"""
    if ch not in _TONE:
        if "一" <= ch <= "鿿":
            _TONE[ch] = {(p[-1] if p[-1].isdigit() else "5")
                         for p in pinyin(ch, style=Style.TONE3, heteronym=True, neutral_tone_with_five=True)[0]}
        else:
            _TONE[ch] = set()
    return _TONE[ch]


def align(ref, hyp, want_pairs=False):
    """回傳 (matched:list[bool], insertions:[(ref_pos, hyp_chars)])；
    want_pairs=True 另回傳 pairs:list[int|None]（ref 第 i 字對到 hyp 的第幾字）。"""
    n, m = len(ref), len(hyp)
    R = [readings(c) for c in ref]
    H = [readings(c) for c in hyp]
    D = np.zeros((n + 1, m + 1), dtype=np.int32)
    D[:, 0] = np.arange(n + 1)
    D[0, :] = np.arange(m + 1)
    for i in range(1, n + 1):
        Ri = R[i - 1]
        for j in range(1, m + 1):
            sub = 0 if (Ri & H[j - 1]) else 1
            D[i, j] = min(D[i - 1, j - 1] + sub, D[i - 1, j] + 1, D[i, j - 1] + 1)
    matched, pairs, ins = [False] * n, [None] * n, []
    i, j = n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0:
            sub = 0 if (R[i - 1] & H[j - 1]) else 1
            if D[i, j] == D[i - 1, j - 1] + sub:
                matched[i - 1] = (sub == 0)
                pairs[i - 1] = j - 1
                i, j = i - 1, j - 1
                continue
        if j > 0 and D[i, j] == D[i, j - 1] + 1:
            ins.append((i, hyp[j - 1]))
            j -= 1
            continue
        i -= 1
    merged = {}
    for pos, ch in ins:
        merged[pos] = ch + merged.get(pos, "")
    if want_pairs:
        return matched, sorted(merged.items()), pairs
    return matched, sorted(merged.items())


def digit_mask(text):
    """稿子正規化後，哪些音節是由阿拉伯數字展開來的。"""
    text = _pct(text)
    mask, i = [], 0
    while i < len(text):
        ch = text[i]
        if ch.isdigit():
            j = i
            while j < len(text) and text[j].isdigit():
                j += 1
            mask += [True] * len(num_to_zh(text[i:j]))
            i = j
            continue
        if not _PUNC.match(ch):
            mask.append(False)
        i += 1
    return mask


# ---------- 兩套辨識器 ----------
_WHISPER = None
_CTC = None


def _whisper():
    global _WHISPER
    if _WHISPER is None:
        from faster_whisper import WhisperModel
        _WHISPER = WhisperModel(WHISPER_SIZE, device="cpu", compute_type="int8", cpu_threads=8)
    return _WHISPER


def asr(y, sr):
    """Whisper。回傳 (繁體文字, words)；words=[(start, end, token)]（秒）。
    🔴 這裡指定了 language="zh"：聽到別的語言也會硬寫成中文字，不能拿來證明「念的是中文」（見 detect_lang）。"""
    yy = resample(y, sr, 16000).astype(np.float32)
    segs, _ = _whisper().transcribe(yy, language="zh", beam_size=5, word_timestamps=True,
                                    condition_on_previous_text=False, vad_filter=False, temperature=0.0)
    text, words = "", []
    for s in segs:
        text += s.text
        for w in (s.words or []):
            words.append((float(w.start), float(w.end), w.word))
    return to_tw(text.strip()), words


def speech_seconds(y, sr):
    """去掉頭尾靜音後的語音長度（秒）。10 ms 一格，門檻是峰值的 3%（約 -30 dB）。"""
    hop = max(1, int(sr) // 100)
    n = len(y) // hop
    if n == 0:
        return 0.0
    pk = np.abs(np.asarray(y[:n * hop])).reshape(n, hop).max(axis=1)
    loud = np.nonzero(pk > pk.max() * 0.03)[0]
    return float((loud[-1] - loud[0] + 1) * hop / sr) if len(loud) else 0.0


def detect_lang(y, sr):
    """Whisper「不指定語言」的語言偵測（只看前 30 秒；要多跑一次編碼器）。
    回傳 {"lang": 最可能的語言代碼, "p": 它的機率, "p_zh": 中文的機率, "p_en": 英文的機率, "speech": 語音長度（秒）}。
    語音不到 LANG_MIN_SPEECH 秒時偵測不可靠，不跑，lang 是 None。"""
    speech = round(speech_seconds(y, sr), 3)
    if speech < LANG_MIN_SPEECH:
        return {"lang": None, "p": 0.0, "p_zh": 0.0, "p_en": 0.0, "speech": speech}
    m = _whisper()
    yy = resample(y, sr, 16000).astype(np.float32)
    if hasattr(m, "detect_language"):
        lang, p, probs = m.detect_language(yy)
    else:   # 舊版 faster-whisper：transcribe() 回傳前就做完語言偵測，segments 不取用就不會解碼
        _, info = m.transcribe(yy, beam_size=1)
        lang, p, probs = info.language, info.language_probability, info.all_language_probs or []
    probs = dict(probs)
    return {"lang": lang, "p": round(float(p), 4), "p_zh": round(float(probs.get("zh", 0.0)), 4),
            "p_en": round(float(probs.get("en", 0.0)), 4), "speech": speech}


def ctc(y, sr):
    """wav2vec2 CTC（純聲學）。回傳繁體文字。"""
    global _CTC
    import torch
    if _CTC is None:
        from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
        _CTC = (Wav2Vec2Processor.from_pretrained(CTC_MODEL), Wav2Vec2ForCTC.from_pretrained(CTC_MODEL).eval())
    proc, model = _CTC
    yy = resample(y, sr, 16000).astype("float32")
    with torch.no_grad():
        logits = model(**proc(yy, sampling_rate=16000, return_tensors="pt", padding=True)).logits
    return to_tw(proc.batch_decode(torch.argmax(logits, dim=-1))[0])


# ---------- 查核 ----------
def judge(text, w_text, c_text, lang=None):
    """純比對（不跑模型）：稿子 vs 兩套辨識器的文字。verify() 的核心，也方便單獨測試。
    lang 是 detect_lang() 的結果；不給就不查語言。"""
    ref = normalize(text)
    dm = digit_mask(text)
    assert len(dm) == len(ref), (len(dm), len(ref), text)
    w_hyp, c_hyp = normalize(w_text), normalize(c_text)
    mw, iw, pw = align(ref, w_hyp, want_pairs=True)
    mc, ic, pc = align(ref, c_hyp, want_pairs=True)
    unconf = [(k, ref[k]) for k in range(len(ref)) if not (mc[k] if dm[k] else (mw[k] or mc[k]))]
    dic = dict(ic)
    extra = [(pos, s, dic[pos]) for pos, s in iw if len(s) >= 2 and len(dic.get(pos, "")) >= 2]
    # 聲調可疑（只提醒）：兩套都聽到這個音節，但兩邊選的字都沒有任何一個聲調跟稿字相同。可念輕聲的字不看。
    suspects = []
    for k, ch in enumerate(ref):
        t = tones(ch)
        if not t or "5" in t or not (mw[k] and mc[k]):
            continue
        hw, hc = w_hyp[pw[k]], c_hyp[pc[k]]
        tw, tc = tones(hw), tones(hc)
        if tw and tc and not (tw & t) and not (tc & t):
            suspects.append((k, ch, hw, hc))
    # 語言：Whisper 指定 zh 的轉寫聽到日文也會寫出同樣的漢字，上面的比對擋不住。
    # 純聲學是中文模型，念成別的語言對不上幾個音節：它對上夠多（lang_sure）就一定是中文；
    # 不夠多（句子短、或真的不是中文）才看語言偵測。
    han = [k for k, ch in enumerate(ref) if "一" <= ch <= "鿿"]
    c_han = sum(1 for k in han if mc[k])
    lang_sure = len(han) >= LANG_CTC_MIN_N and c_han >= LANG_CTC_SURE * len(han)
    lang_problem = lang_note = None
    if lang is not None and han and not lang_sure:
        # 看「中文的機率」而不是第一名：很短的中文句子第一名偶爾不是中文，但中文的機率不會趨近於零。
        # 稿子裡有英文字時，聽起來像英文也正常（「按 Enter」的語言偵測是英文 9 成以上），英文的機率一起算。
        p_ok = lang["p_zh"] + (lang.get("p_en", 0.0) if re.search("[A-Z]", ref) else 0.0)
        if lang["speech"] < LANG_MIN_SPEECH:
            lang_note = f"語音只有 {lang['speech']:.2f} 秒，語言偵測不可靠，沒有查語言"
        elif p_ok < LANG_P_MIN:
            lang_problem = (f"語言偵測是 {lang['lang']}（{lang['p']:.0%}；中文 {lang['p_zh']:.0%}），"
                            f"純聲學只對上 {c_han}/{len(han)} 個漢字音節")
    return {
        "ok": (not unconf) and (not extra) and (lang_problem is None),
        "ref": ref,
        "unconfirmed": unconf,
        "extra": extra,
        "lang": lang,
        "lang_sure": lang_sure,
        "lang_needed": bool(han) and not lang_sure,
        "lang_problem": lang_problem,
        "lang_note": lang_note,
        "ctc_han": [c_han, len(han)],
        "tone_suspects": suspects,
        "whisper": w_text,
        "ctc": c_text,
        "whisper_miss": "".join(ref[k] if not mw[k] else "·" for k in range(len(ref))),
        "ctc_miss": "".join(ref[k] if not mc[k] else "·" for k in range(len(ref))),
        "whisper_missed_n": int(sum(1 for v in mw if not v)),
        "ctc_missed_n": int(sum(1 for v in mc if not v)),
        "whisper_ins": iw,
    }


def tone_hint(r):
    """把 tone_suspects 寫成一行給人看的字；沒有可疑回傳空字串。"""
    return "、".join(f"{ch}（W 聽成「{hw}」、C 聽成「{hc}」）" for _, ch, hw, hc in r.get("tone_suspects") or [])


def verify(text, y, sr):
    """回傳 dict：ok、unconfirmed（未確認的稿字與位置）、extra、lang_problem（念成別的語言時的說明）、
    lang_note（語言沒查到的提醒）、tone_suspects（聲調可疑，只提醒）、whisper / ctc 文字、
    words（Whisper 字詞時間戳）、dur。"""
    w_text, words = asr(y, sr)
    c_text = ctc(y, sr)
    res = judge(text, w_text, c_text)
    if LANG_CHECK and res["lang_needed"]:   # 純聲學沒辦法單獨擔保是中文，才多跑一次語言偵測
        res = judge(text, w_text, c_text, detect_lang(y, sr))
    res["words"] = words
    res["dur"] = len(y) / sr
    return res


def verify_wav(path, text):
    y, sr = read_wav(path)
    return verify(text, y, sr)


def char_times(text, words, dur):
    """由 Whisper 的字詞時間戳推出稿子每個（正規化後）音節的起始時間 ct[0..n]（ct[n]=dur）。"""
    ref = normalize(text)
    merged = []
    for (a, b, w) in words:   # Whisper 常把「75%」切成「75」「%」兩段；併回去才會展開成「百分之七十五」、時間順序才對
        if merged and w.strip() in ("%", "％") and re.search(r"\d\s*$", merged[-1][2]):
            merged[-1] = (merged[-1][0], b, merged[-1][2] + w.strip())
        else:
            merged.append((a, b, w))
    hyp, ht = [], []
    for (a, b, w) in merged:
        tok = normalize(to_tw(w))
        if not tok:
            continue
        step = (b - a) / len(tok)
        for k, ch in enumerate(tok):
            hyp.append(ch)
            ht.append(a + k * step)
    n = len(ref)
    ct = [None] * (n + 1)
    if hyp:
        matched, _, pairs = align(ref, "".join(hyp), want_pairs=True)
        for i in range(n):
            if pairs[i] is not None and matched[i]:
                ct[i] = float(ht[pairs[i]])
    ct[n] = float(dur)
    if ct[0] is None:
        ct[0] = 0.0
    last = 0.0
    for i in range(n + 1):      # 單調化：倒退的時間點丟掉，等一下內插
        if ct[i] is not None:
            if ct[i] < last:
                ct[i] = None
            else:
                last = ct[i]
    ct[0] = ct[0] if ct[0] is not None else 0.0
    ct[n] = float(dur)
    i = 0
    while i <= n:
        if ct[i] is None:
            j = i
            while ct[j] is None:
                j += 1
            a, b = ct[i - 1], ct[j]
            for k in range(i, j):
                ct[k] = a + (b - a) * (k - i + 1) / (j - i + 1)
            i = j
        i += 1
    return [round(min(max(x, 0.0), dur), 3) for x in ct]


def lang_hint(r):
    """把語言查核的結果寫成一行給人看的字。"""
    lang, (c, n) = r.get("lang"), r["ctc_han"]
    if not n:
        return "沒有查（稿子沒有漢字）"
    if r["lang_problem"]:
        return "不是中文 ✗ —— " + r["lang_problem"]
    if r["lang_note"]:
        return "沒有查 —— " + r["lang_note"] + "，請自己聽"
    if r["lang_sure"]:
        return f"中文 ✓（純聲學對上 {c}/{n} 個漢字音節，不必再做語言偵測）"
    if lang is None:
        return f"沒有查（純聲學只對上 {c}/{n} 個漢字音節，語言偵測沒有跑）"
    return f"中文 ✓（語言偵測 {lang['lang']} {lang['p']:.0%}；純聲學對上 {c}/{n} 個漢字音節）"


def main():
    global LANG_CHECK
    ap = argparse.ArgumentParser(description="配音逐字查核（Whisper large-v3 + wav2vec2 CTC，讀音層級比對，外加語言偵測）")
    ap.add_argument("wav")
    ap.add_argument("text", nargs="?", help="稿子原文")
    ap.add_argument("--text-file", help="從 UTF-8 文字檔讀稿子")
    ap.add_argument("--json", help="把結果（含每個音節的起始時間 ct）存成 JSON")
    ap.add_argument("--no-lang-check", action="store_true", help="不查語言（稿子本來就不是中文時才用）")
    a = ap.parse_args()
    text = Path(a.text_file).read_text(encoding="utf-8-sig").strip() if a.text_file else a.text
    if not text:
        ap.error("要給稿子（位置參數或 --text-file）")
    if a.no_lang_check:
        LANG_CHECK = False
    r = verify_wav(a.wav, text)
    print("稿：", text)
    print("W ：", r["whisper"])
    print("C ：", r["ctc"])
    print("兩套都沒聽到的音節：", "".join(c for _, c in r["unconfirmed"]) or "無", "｜多念：", r["extra"] or "無")
    print("語言：", lang_hint(r))
    print("聲調可疑（只提醒，請自己聽）：", tone_hint(r) or "無")
    if r["ok"]:
        print("結果： 通過 ✓")
    elif r["lang_problem"]:
        print('結果： 不合格 ✗（念成別的語言了：確認 style 後面有接 "The line is in Mandarin Chinese."，再重生一個 take）')
    else:
        print("結果： 不合格 ✗（重生一個 take，或檢查是不是破音字／數字讀法）")
    if a.json:
        r["ct"] = char_times(text, r["words"], r["dur"])
        Path(a.json).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if r["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
