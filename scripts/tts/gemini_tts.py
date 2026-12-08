# -*- coding: utf-8 -*-
"""Gemini 3.8 Flash TTS 封裝（Interactions API：POST /v1beta/interactions）。只用標準函式庫。

generate_narration_gemini.py 會 import 這支；也可以單獨執行做單句試聽、查型號、查音色。

要點（2026-10-02 實測；官方文件 https://ai.google.dev/gemini-api/docs/speech-generation）：
- text 是「逐字稿」，模型照字念；語氣寫在 style（speech_metadata.style），不要把指示混進 text。
  style 要短（例如 "warm and calm, speaking at a brisk pace"），不要寫年齡、性別、口音——那些靠選音色。
- 回應的音訊在 steps[].content[].data（base64 的 WAV：24kHz / mono / 16-bit，含 RIFF 標頭）。
- 🔴 語言是模型自己猜的，沒有指定語言的參數。只由「日文也通用的漢字」組成的短句（目標設定、全員集合、
  合格率 80%）不提示會被念成日文，只有數字的（2026、120）會被念成英文。
  中文稿在 style 後面接 ZH_HINT（"The line is in Mandarin Chinese."）：
  generate_narration_gemini.py 每句自動接；本檔命令列遇到中文稿也自動接（--no-lang-hint 關掉）；
  自己呼叫 synth() 的要自己接：synth(text, voice, zh_style(style))。
- 🔴 temperature 保持預設：設成 0.2 會念到一半壞掉（輸出四十幾秒雜音）。
- 金鑰：環境變數 GEMINI_API_KEY / GOOGLE_API_KEY，或 ~/.gemini/api_key.txt。
  只放 x-goog-api-key 標頭，不印出、不進 URL、不進命令列。
- 型號會改名：動手前先跑 --models 確認 MODEL 還在。

用法：
    python gemini_tts.py "要念的文字"                      # → ./tts_test.wav（音色 Sulafat）
    python gemini_tts.py "要念的文字" --voice Leda --style "A ten-year-old child. Bright voice." --out a.wav
    python gemini_tts.py --text-file line.txt --out a.wav  # 文字有引號、很長時用檔案給
    python gemini_tts.py "目標設定" --no-lang-hint         # 中文稿預設會接語言提示；這樣是不接（對照用）
    python gemini_tts.py --models                          # ListModels：語音相關型號；MODEL 不在清單回傳 1
    python gemini_tts.py --voices [--save voices.json]     # 音色清單（GET /v1beta/voices）
當模組用：
    from gemini_tts import synth, wav_info, zh_style
    wav, meta = synth("要念的文字", "Sulafat", style=zh_style("Warm, calm narrator."))   # zh_style：接上語言提示
"""
import argparse
import base64
import io
import json
import os
import re
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import wave
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

BASE = "https://generativelanguage.googleapis.com/v1beta"
MODEL = "gemini-3.8-flash-tts"   # 2026-10-02 ListModels 確認存在；另有較便宜的 gemini-3.8-flash-lite-tts
DEFAULT_VOICE = "Sulafat"        # 溫暖女聲旁白；其他音色見 references/ai-studio-tts.md 或 --voices
ZH_HINT = "The line is in Mandarin Chinese."   # 中文稿的語言提示，接在 style 後面（見開頭的要點）
_KEY = None


def _key() -> str:
    global _KEY
    if _KEY is None:
        key = ""
        for env in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
            v = (os.environ.get(env) or "").strip()
            if v:
                key = v
                break
        if not key:
            f = Path.home() / ".gemini" / "api_key.txt"
            if f.exists():
                key = f.read_text(encoding="utf-8-sig").strip()   # utf-8-sig 容忍記事本存檔的 BOM
        _KEY = key   # 讀完才寫回：多執行緒同時第一次呼叫時，別的執行緒不會看到還沒讀完的空字串
    if not _KEY:
        raise RuntimeError("找不到 Gemini 金鑰：設環境變數 GEMINI_API_KEY，或把金鑰寫進 ~/.gemini/api_key.txt")
    return _KEY


def _get(path, params=None):
    url = f"{BASE}/{path}" + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={"x-goog-api-key": _key()})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=60).read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode('utf-8', 'ignore')[:600]}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"連不上 Gemini API：{e.reason}")


def _shape(o, depth=0, maxd=6):
    """回應結構摘要（不印 base64 內容），debug 用。"""
    if isinstance(o, dict):
        return "{…}" if depth >= maxd else {k: _shape(v, depth + 1, maxd) for k, v in o.items()}
    if isinstance(o, list):
        return [_shape(v, depth + 1, maxd) for v in o[:4]] + ([f"…+{len(o) - 4}"] if len(o) > 4 else [])
    if isinstance(o, str):
        return o if len(o) <= 120 else f"<str len={len(o)}>"
    return o


def _audio_parts(o, out=None):
    """遞迴找出回應裡所有 base64 音訊（備援用：哪天欄位搬家也找得到）。"""
    out = [] if out is None else out
    if isinstance(o, dict):
        d = o.get("data")
        if isinstance(d, str) and len(d) > 1000:
            out.append((d, o.get("mime_type") or o.get("mimeType") or ""))
        for v in o.values():
            _audio_parts(v, out)
    elif isinstance(o, list):
        for v in o:
            _audio_parts(v, out)
    return out


def _pick_audio(data):
    """回傳 (base64, mime, 音訊段數)。照官方範例取「model_output 步驟裡最後一個 audio 內容」；
    結構對不上時退回遞迴搜尋、取最長的一段。找不到回傳 None。"""
    parts = [(c["data"], c.get("mime_type") or "")
             for s in data.get("steps") or [] if isinstance(s, dict) and s.get("type") == "model_output"
             for c in s.get("content") or [] if isinstance(c, dict) and c.get("type") == "audio" and c.get("data")]
    if parts:
        return parts[-1][0], parts[-1][1], len(parts)
    parts = _audio_parts(data)
    if parts:
        b64, mime = max(parts, key=lambda p: len(p[0]))
        return b64, mime, len(parts)
    return None


def _riff(wav: bytes):
    """解析 WAV，回傳 (fmt dict, pcm bytes)。自己走 chunk，容忍串流式輸出把長度欄位填 0 / 0xFFFFFFFF。"""
    if wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        raise ValueError("不是 WAV（缺 RIFF/WAVE 標頭）")
    fmt, pos = None, 12
    while pos + 8 <= len(wav):
        cid, size = wav[pos:pos + 4], struct.unpack("<I", wav[pos + 4:pos + 8])[0]
        body = pos + 8
        if cid == b"fmt ":
            tag, ch, sr, _, _, bits = struct.unpack("<HHIIHH", wav[body:body + 16])
            fmt = {"format": tag, "channels": ch, "sr": sr, "bits": bits}
        elif cid == b"data":
            if fmt is None:
                raise ValueError("WAV 的 data 出現在 fmt 之前")
            end = len(wav) if size in (0, 0xFFFFFFFF) or body + size > len(wav) else body + size
            return fmt, wav[body:end]
        pos = body + size + (size & 1)
    raise ValueError("WAV 裡找不到 data 區塊")


def wav_info(wav: bytes) -> dict:
    """回傳 {sr, channels, bits, frames, dur}。"""
    fmt, pcm = _riff(wav)
    frames = len(pcm) // (fmt["channels"] * fmt["bits"] // 8)
    return {"sr": fmt["sr"], "channels": fmt["channels"], "bits": fmt["bits"],
            "frames": frames, "dur": frames / fmt["sr"]}


def _ensure_wav(audio: bytes, mime: str) -> bytes:
    """API 目前直接給 WAV；萬一哪天改回裸 PCM（audio/L16;rate=24000），補上 RIFF 標頭。"""
    if audio[:4] == b"RIFF":
        return audio
    m = re.search(r"rate=(\d+)", mime or "")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(m.group(1)) if m else 24000)
        w.writeframes(audio)
    return buf.getvalue()


def synth(text, voice=DEFAULT_VOICE, style=None, model=MODEL, retries=4, temperature=None, debug=False):
    """合成一句。回傳 (wav_bytes, meta)；失敗丟 RuntimeError。

    style 只描述「怎麼說」（英文最穩），不會被念出來。
    temperature 請保持 None（預設值）：0.2 實測會念到一半壞掉。
    """
    ann = {"type": "speech_metadata"}
    if style:
        ann["style"] = style
    gen = {"speech_config": [{"voice": voice}]}
    if temperature is not None:
        gen["temperature"] = temperature
    body = {
        "model": model,
        "input": [{"type": "user_input",
                   "content": [{"type": "text", "text": text, "annotations": [ann]}]}],
        "response_format": {"type": "audio"},
        "generation_config": gen,
    }
    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    last = None
    for _ in range(retries):
        req = urllib.request.Request(f"{BASE}/interactions", data=payload, method="POST", headers={
            "Content-Type": "application/json", "x-goog-api-key": _key()})
        try:
            t0 = time.time()
            data = json.loads(urllib.request.urlopen(req, timeout=180).read().decode("utf-8"))
            if debug:
                print("回應結構：", json.dumps(_shape(data), ensure_ascii=False, indent=1)[:3000])
            found = _pick_audio(data)
            if not found:
                raise RuntimeError("回應中找不到音訊：" + json.dumps(_shape(data), ensure_ascii=False)[:800])
            b64, mime, n_parts = found
            wav = _ensure_wav(base64.b64decode(b64), mime)
            info = wav_info(wav)
            meta = {"model": model, "voice": voice, "mime": mime, "bytes": len(wav), "audio_parts": n_parts,
                    "latency": round(time.time() - t0, 2), "status": data.get("status"),
                    "usage": data.get("usage") or data.get("usage_metadata"), **info}
            if n_parts > 1:
                print(f"⚠️ 回應有 {n_parts} 段音訊，只取了其中一段；請試聽確認沒有少念。")
            return wav, meta
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read().decode('utf-8', 'ignore')[:700]}"
            if e.code in (400, 401, 403, 404):   # 重試也沒用：參數錯 / 金鑰或權限 / 型號不存在
                hint = "（型號可能改名了，跑 --models 確認）" if e.code == 404 else ""
                raise RuntimeError(last + hint)
            time.sleep(10 if e.code == 429 else 4)
        except RuntimeError:
            raise
        except Exception as e:   # 逾時、斷線等暫時性問題
            last = f"{type(e).__name__}: {e}"
            time.sleep(4)
    raise RuntimeError(f"重試 {retries} 次仍失敗：{last}")


def list_models():
    models, token = [], None
    while True:
        data = _get("models", {"pageSize": 200, **({"pageToken": token} if token else {})})
        models += data.get("models", [])
        token = data.get("nextPageToken")
        if not token:
            return models


def tts_models():
    """語音合成相關型號名稱（名稱含 tts）。"""
    return sorted(m["name"].split("/", 1)[-1] for m in list_models() if "tts" in m["name"].lower())


def list_voices():
    voices, token = [], None
    for _ in range(60):
        data = _get("voices", {"page_size": 1000, **({"page_token": token} if token else {})})   # 官方上限 1000
        voices += data.get("voices", [])
        token = data.get("next_page_token") or data.get("nextPageToken")
        if not token:
            break
    return voices


def _cmd_models():
    names = tts_models()
    print("語音合成型號（ListModels，名稱含 tts）：")
    for n in names:
        print("  " + n + ("   ← 目前的 MODEL" if n == MODEL else ""))
    if MODEL in names:
        print(f"✓ {MODEL} 還在。")
        return 0
    print(f"✗ {MODEL} 不在清單內：改用上面清單裡的新型號（改 MODEL），再用一句短文字試聽。")
    return 1


def _cmd_voices(save):
    voices = list_voices()
    code = lambda v: str(v.get("language_code") or v.get("languageCode") or "")   # noqa: E731
    curated = sorted((v for v in voices if "-" not in v.get("id", "-")), key=lambda v: v["id"])
    zh = [v for v in voices if code(v).lower().startswith(("zh", "cmn", "yue", "nan"))]
    print(f"音色共 {len(voices)} 個；地區語言 {len({code(v) for v in voices})} 種；中文地區音色 {len(zh)} 個。")
    print(f"精選多語音色 {len(curated)} 個（id 不帶語言前綴；中文旁白用這批，寫繁體字就是臺灣口音）：")
    for v in curated:
        print(f"  {v.get('display_name', v['id']):14s} {v.get('gender', ''):7s} {v.get('pitch', ''):6s} {v.get('description', '')}")
    for v in zh:
        print("  [中文地區音色] " + json.dumps(v, ensure_ascii=False))
    if save:
        Path(save).write_text(json.dumps(voices, ensure_ascii=False, indent=1), encoding="utf-8")
        print("已存完整清單 →", save)
    return 0


def zh_style(style=None):
    """style 後面接上中文的語言提示（已經有就不重複）。"""
    style = (style or "").strip()
    if ZH_HINT in style:
        return style
    if style and style[-1] not in ".!?":
        style += "."
    return f"{style} {ZH_HINT}".strip()


def _looks_chinese(text):
    """當成中文稿：沒有假名、韓文字母，也不是整句英文（有英文字母卻沒有漢字）。
    只有數字的也算——「2026」「120」不提示會被念成英文。"""
    if re.search(r"[぀-ヿ가-힯]", text):
        return False
    return bool(re.search(r"[一-鿿]", text)) or not re.search(r"[A-Za-z]", text)


def main():
    ap = argparse.ArgumentParser(description="Gemini 3.8 Flash TTS：單句合成 / 查型號 / 查音色")
    ap.add_argument("text", nargs="?", help="要念的文字（逐字稿）")
    ap.add_argument("--text-file", help="從 UTF-8 文字檔讀要念的文字")
    ap.add_argument("--voice", default=DEFAULT_VOICE)
    ap.add_argument("--style", default=None, help="語氣描述（英文最穩），不會被念出來")
    ap.add_argument("--no-lang-hint", action="store_true", help="中文稿也不要在 style 後面接語言提示")
    ap.add_argument("--out", default="tts_test.wav")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--debug", action="store_true", help="印出回應結構（不含音訊內容）")
    ap.add_argument("--models", action="store_true", help="列出語音合成型號並確認 MODEL 還在")
    ap.add_argument("--voices", action="store_true", help="列出音色")
    ap.add_argument("--save", help="搭配 --voices：把完整清單存成 JSON")
    a = ap.parse_args()
    try:
        if a.models:
            return _cmd_models()
        if a.voices:
            return _cmd_voices(a.save)
        text = Path(a.text_file).read_text(encoding="utf-8-sig").strip() if a.text_file else a.text
        if not text:
            ap.error("要給文字（位置參數或 --text-file）")
        style = a.style
        if not a.no_lang_hint and _looks_chinese(text) and ZH_HINT not in (style or ""):
            style = zh_style(style)   # 只有漢字的短句不提示會被念成日文
            print(f'（中文稿：style 後面接了語言提示 "{ZH_HINT}"；不要接就加 --no-lang-hint）')
        wav, meta = synth(text, a.voice, style, model=a.model, debug=a.debug)
    except RuntimeError as e:
        print("✗", e)
        return 1
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(wav)
    print(f"OK → {out}｜{meta['sr']} Hz / {meta['channels']} 聲道 / {meta['bits']}-bit｜{meta['dur']:.2f} 秒｜"
          f"{meta['model']}・{meta['voice']}｜耗時 {meta['latency']} 秒")
    return 0


if __name__ == "__main__":
    sys.exit(main())
