// 走讀魚鄉：音效、語音導覽、集章護照
import { SPOTS, ROUTES, FACES } from './data.js';

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式存不了就算了 */ } },
};

// ---------- 音效（每種 3 個輪流用，連點不會互相打斷） ----------
const SFX_VOL = { arrive: 0.55, page: 0.5, stamp: 0.7, fold: 0.42, flick: 0.5 };
const pool = {}, lastAt = {};
export const sfx = {
  enabled: () => { try { return localStorage.getItem('pw-music') !== 'off'; } catch { return true; } },
  play(kind) {
    if (!this.enabled()) return;
    const now = performance.now(); if (now - (lastAt[kind] || 0) < 140) return;   // 同一種聲音太密就跳過，不會吵成一團
    lastAt[kind] = now;
    const list = (pool[kind] ||= []);
    let a = list.find((x) => x.paused || x.ended);
    if (!a && list.length < 3) { a = new Audio(`audio/sfx/${kind}.mp3`); a.preload = 'auto'; list.push(a); }
    a ||= list[0];
    try { a.currentTime = 0; } catch { /* 還沒載入 */ }
    a.volume = SFX_VOL[kind] ?? 0.6;
    a.play().catch(() => {});
  },
};

// ---------- 語音導覽（瀏覽器內建中文語音，免費、不用網路金鑰） ----------
export const narrator = (() => {
  const ok = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  let on = ok && store.get('pw-voice', 'on') !== 'off', voice = null, token = 0;
  const hooks = { start: () => {}, end: () => {} };
  function pickVoice() {
    if (!ok) return;
    const vs = speechSynthesis.getVoices();
    const score = (v) => (/zh[-_]TW/i.test(v.lang) ? 30 : /zh[-_]HK/i.test(v.lang) ? 12 : /^zh/i.test(v.lang) ? 10 : 0) + (/Hsiao|曉|Yating|雅婷|HanHan|Natural|Online/i.test(v.name) ? 5 : 0) + (v.localService ? 1 : 0);
    voice = vs.filter((v) => score(v) >= 10).sort((a, b) => score(b) - score(a))[0] || null;
  }
  if (ok) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }
  function stop() { if (!ok) return; token++; speechSynthesis.cancel(); hooks.end(); }
  function speak(text) {
    if (!ok || !on || !text) return false;
    stop();
    const my = ++token;
    // 一句一句念：Chrome 念太長的句子會中途停住
    const parts = String(text).replace(/\s+/g, ' ').split(/(?<=[。！？；!?])/).map((s) => s.trim()).filter(Boolean);
    let i = 0;
    const next = () => {
      if (my !== token) return;
      if (i >= parts.length) { hooks.end(); return; }
      const u = new SpeechSynthesisUtterance(parts[i++]);
      u.lang = voice?.lang || 'zh-TW'; if (voice) u.voice = voice;
      u.rate = 0.95; u.pitch = 1.05;
      u.onend = next; u.onerror = () => { if (my === token) hooks.end(); };
      speechSynthesis.speak(u);
    };
    hooks.start(); next();
    return true;
  }
  return {
    supported: ok, speak, stop,
    get on() { return on; },
    set on(v) { on = !!v && ok; store.set('pw-voice', on ? 'on' : 'off'); if (!on) stop(); },
    onStart(fn) { hooks.start = fn; }, onEnd(fn) { hooks.end = fn; },
  };
})();

// ---------- 集章護照（只存在這台裝置，不上傳、不用登入） ----------
const KEY = 'pw-passport';
export const passport = {
  all: () => store.get(KEY, {}),
  has: (id) => !!store.get(KEY, {})[id],
  stamp(id) { const d = store.get(KEY, {}); if (d[id]) return false; d[id] = Date.now(); store.set(KEY, d); return true; },
  clear() { store.set(KEY, {}); },
  countFor: (r) => r.stops.filter((s) => passport.has(s)).length,
};

const ORDER = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sealText = (name) => name.replace(/[（(].*$/, '').replace(/^(石門水庫|桃園市|石門|龍潭)/, '').slice(0, 4) || name.slice(0, 4);
const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };

export function renderPassport(el, focusRoute) {
  const d = passport.all();
  const total = new Set(ROUTES.flatMap((r) => r.stops)).size, got = Object.keys(d).filter((k) => SPOTS[k] && k !== 'school').length;
  el.querySelector('.pp__sum').textContent = `已蒐集 ${got} / ${total} 個印章`;
  el.querySelector('.pp__routes').innerHTML = ORDER.map((id) => {
    const r = ROUTES.find((x) => x.id === id), f = FACES[r.face], n = passport.countFor(r), full = n === r.stops.length;
    return `<section class="pp__route${focusRoute === id ? ' is-focus' : ''}${full ? ' is-full' : ''}" style="--c:${r.color}">
      <h3><span class="pp__no">${r.short}</span>${r.grade}・${r.mode}〈${esc(r.title)}〉<small>${f.icon} ${n}/${r.stops.length}${full ? '　🏅 全部完成' : ''}</small></h3>
      <div class="pp__seals">${r.stops.map((s, i) => d[s]
        ? `<div class="seal is-on" title="${esc(SPOTS[s].name)}"><b>${esc(sealText(SPOTS[s].name))}</b><i>${fmt(d[s])}</i></div>`
        : `<div class="seal" title="${esc(SPOTS[s].name)}"><b>${i + 1}</b><i>${esc(SPOTS[s].name.slice(0, 6))}</i></div>`).join('')}</div>
    </section>`;
  }).join('');
}
