# -*- coding: utf-8 -*-
"""景點導覽語音：用 Gemini 3.8 Flash TTS 預先錄好，網站直接播放 mp3（不在網頁裡放金鑰）。

流程：
    node scripts/tts/export_lines.mjs          # 從 js/data.js 匯出每個景點的導覽稿 → lines.json
    python scripts/tts/make_voice.py            # 只重錄「稿子有改、或還沒錄過」的景點
    python scripts/tts/make_voice.py --only dam school   # 指定景點重錄
    python scripts/tts/make_voice.py --all      # 全部重錄
    python scripts/tts/make_voice.py --no-verify          # 不做逐字查核（快，但不建議）

輸出：
    audio/voice/<景點id>.mp3      網站播放用（24kHz / mono / 48kbps，響度統一）
    audio/voice/manifest.json     每個景點錄的是哪一段稿子；網站比對稿子一致才播 mp3，不一致改用瀏覽器語音
    scripts/tts/takes/*.wav       API 原始輸出（不進 git）

金鑰：環境變數 GEMINI_API_KEY 或 ~/.gemini/api_key.txt（由 gemini_tts.py 讀，只放標頭，不印出）。
逐字查核用 tts_verify.py（Whisper + wav2vec2 雙辨識器），沒過自動重錄，最多 4 次。
"""
import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
import gemini_tts  # noqa: E402

VOICE = "Sulafat"   # 溫暖親切的女聲（阿凱老師的宣導動畫用過）；想換聲音改這裡再 --all
STYLE = "Warm, friendly tour guide for elementary school students, speaking at a natural, unhurried pace."
OUT = ROOT / "audio" / "voice"
TAKES = HERE / "takes"
# 只改「送去念的字」，網站顯示的文字不變（數字念法、破音字）
SPOKEN = {"400 萬": "四百萬", "「水→？→？→電」": "「水，箭頭，問號，箭頭，問號，箭頭，電」", "鱻": "鮮", "烏鰡": "烏留"}


def spoken(text):
    for a, b in SPOKEN.items():
        text = text.replace(a, b)
    return text


def h(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:12]


def to_mp3(wav, mp3):
    af = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,"
          "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,"
          "loudnorm=I=-16:TP=-1.5:LRA=11")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-af", af,
                    "-ac", "1", "-ar", "24000", "-b:a", "48k", str(mp3)], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--no-verify", action="store_true")
    a = ap.parse_args()

    if gemini_tts.MODEL not in gemini_tts.tts_models():
        sys.exit(f"✗ {gemini_tts.MODEL} 不在 ListModels 清單內，先改 gemini_tts.py 的 MODEL")
    lines = json.loads((HERE / "lines.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True); TAKES.mkdir(exist_ok=True)
    mf_path = OUT / "manifest.json"
    manifest = json.loads(mf_path.read_text(encoding="utf-8")) if mf_path.exists() else {}
    meta = {"model": gemini_tts.MODEL, "voice": VOICE, "style": STYLE}

    todo = [k for k in lines if (a.all or (a.only and k in a.only) or
            (not a.only and (manifest.get(k, {}).get("hash") != h(lines[k] + json.dumps(meta)) or not (OUT / f"{k}.mp3").exists())))]
    print(f"要錄 {len(todo)} / {len(lines)} 段（{VOICE}）")
    tv = None
    if todo and not a.no_verify:
        import tts_verify as tv  # noqa: E402

    bad = []
    for k in todo:
        text = spoken(lines[k])
        ok = False
        for take in range(1, 5):
            wav, info = gemini_tts.synth(text, VOICE, gemini_tts.zh_style(STYLE))
            p = TAKES / f"{k}_t{take}.wav"; p.write_bytes(wav)
            dur = gemini_tts.wav_info(wav)["dur"]
            rate = len([c for c in text if "一" <= c <= "鿿"]) / max(dur, 0.1)
            if not 1.5 <= rate <= 8:
                print(f"  {k} t{take}：語速 {rate:.1f} 字/秒不合理，重錄"); continue
            if tv:
                r = tv.verify_wav(str(p), text)
                if not r["ok"]:
                    print(f"  {k} t{take}：查核沒過 未確認={[u[1] for u in r['unconfirmed']][:8]} 多念={r['extra'][:3]} 語言={r['lang_problem']}")
                    continue
                hint = tv.tone_hint(r)
                if hint:
                    print(f"  {k} t{take}：聲調可疑（請試聽）{hint}")
            to_mp3(p, OUT / f"{k}.mp3")
            manifest[k] = {"text": lines[k], "hash": h(lines[k] + json.dumps(meta)), "sec": round(dur, 1)}
            mf_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"✓ {k}（{dur:.1f} 秒，第 {take} 次）")
            ok = True
            break
        if not ok:
            bad.append(k)
    print("全部完成" if not bad else f"✗ 這幾段 4 次都沒過，網站會改用瀏覽器語音：{bad}")


if __name__ == "__main__":
    main()
