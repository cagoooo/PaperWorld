// 注音模式：用「注音芫荽」字型（OFL，But Ko）顯示課本式注音，破音字依 zhuyin-rules.js 加上異體字選擇子選讀音
import { RULES } from './zhuyin-rules.js';
const STRIP = /[\u{E01E0}-\u{E01EF}]/gu;
const KEY = 'pw-zhuyin';
const at = (a, i, c, p) => { const k = p.indexOf('*'); if (k < 0) return false; const s = i - k; if (s < 0) return false; const lit = [...p.replace('*', c)]; return lit.every((ch, j) => a[s + j] === ch); };
export function zyText(t) {
  const a = [...String(t).replace(STRIP, '')];
  let out = '';
  a.forEach((c, i) => {
    out += c;
    const hit = RULES[c]?.find(([, p]) => at(a, i, c, p));
    if (hit?.[0]) out += String.fromCodePoint(0xE01E0 + hit[0]);
  });
  return out;
}
export const zhuyin = {
  // 使用者自己按過就照他的；沒按過時，一、二年級（或低年段闖關）預設打開
  isOn(def) { const v = localStorage.getItem(KEY); return v === null ? !!def : v === '1'; },
  set(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 無痕 */ } },
  paint(el, on) {
    if (!el) return;
    el.classList.toggle('zy', !!on);
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!/[\u4e00-\u9fff]/.test(n.nodeValue)) continue;
      const v = on ? zyText(n.nodeValue) : n.nodeValue.replace(STRIP, '');
      if (v !== n.nodeValue) n.nodeValue = v;
    }
  },
};
