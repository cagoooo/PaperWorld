// 走讀魚鄉・閱讀理解闖關：讀文章 → 作答 → 答錯給「去哪裡找」的引導（不直接給答案）→ 完成三個題組領證書
// 每一次作答、每個題組的閱讀時間都會送到 GAS 試算表，讓老師看到學習「過程」。
import { BANDS, LEVEL_NAME } from './quiz-data.js';
import { passage, quizNarration, quizVoiceId } from './quiz-text.js';
import { passport } from './extras.js';
import { missingStamps, myGrade } from './guide.js';
import qrcode from '../vendor/qrcode.js';
import { SPOTS } from './data.js';
import { zhuyin } from './zhuyin.js';
import { fishCanvas } from './paperart.js';
import { GAS_URL } from './quiz-config.js';

const STORE = 'pw-quiz-v1', QUEUE = 'pw-quiz-queue';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式 */ } };
const fmt = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`; };
const bandOf = (g) => (g <= 2 ? 'low' : g <= 4 ? 'mid' : 'high');
const rid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const TEST = /[?&]quiztest\b/.test(location.search);
const OPEN_ALL = TEST || /[?&]quizopen\b/.test(location.search);   // 老師上課示範：全部關卡直接打開
const SITE = 'https://cagoooo.github.io/PaperWorld/';
const stampCount = () => Object.keys(passport.all()).filter((k) => SPOTS[k]).length;

// 只在畫面看得到時計時（切到別的 App 不算），也記下離開幾次
const clock = {
  acc: 0, t0: performance.now(), on: !document.hidden, leaves: 0,
  now() { return this.acc + (this.on ? performance.now() - this.t0 : 0); },
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && clock.on) { clock.acc += performance.now() - clock.t0; clock.on = false; clock.leaves++; }
  else if (!document.hidden && !clock.on) { clock.t0 = performance.now(); clock.on = true; }
});

// ---------- 紀錄送到 GAS（依序送、離線先排隊） ----------
let queue = load(QUEUE, []), flushing = false;
async function flush() {
  if (flushing || !GAS_URL || !navigator.onLine) return;
  flushing = true; let fails = 0;
  while (queue.length) {
    // 一定要等後台回「寫好了」才從佇列拿掉；全班同時送出時後台可能忙不過來，就稍等再送一次
    let ok = false;
    try {
      const r = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(queue[0]) });
      const j = await r.json().catch(() => null);
      ok = !!j?.ok || j?.error === 'type';   // 格式不對的紀錄重送也沒用，直接略過
    } catch { /* 網路斷了或後台太忙 */ }
    if (ok) { queue.shift(); save(QUEUE, queue); fails = 0; continue; }
    if (++fails >= 6 || !navigator.onLine) break;
    await new Promise((res) => setTimeout(res, 1500 * fails + Math.random() * 2500));
  }
  flushing = false;
  if (queue.length && navigator.onLine) setTimeout(flush, 20000);
}
addEventListener('online', flush);

export function initQuiz({ onVisitSpot, onGoStamp, onProgress, toast: note = () => {}, sfx, narrator } = {}) {
  let st = load(STORE, { profile: null, band: null, sid: null, done: {} });
  const persist = () => save(STORE, st);
  const send = (type, data) => {
    const p = st.profile || {};
    queue.push({ type, sid: st.sid, ts: new Date().toISOString(), grade: p.grade, cls: p.cls, seat: p.seat, name: p.name, band: BANDS[st.band]?.name || '', stamps: stampCount(), ...data });
    save(QUEUE, queue); flush();
  };
  flush();

  // ---------- 換一台 iPad 進度也跟著走：用班級座號＋姓名把印章與闖關進度存到後台 ----------
  const OWNER = 'pw-passport-owner', FRESH = 90 * 60 * 1000;
  const pkey = (p) => `${p.grade}-${p.cls}-${p.seat}-${p.name}`;
  const active = () => st.profile && Date.now() - (st.activeAt || 0) < FRESH;   // 90 分鐘內登入過才算同一位同學在用
  let syncT = 0;
  function syncUp() {
    if (!st.profile) return;
    clearTimeout(syncT);
    syncT = setTimeout(() => {
      send('sync', { data: JSON.stringify({ stamps: passport.all(), done: st.done }) });
      save(OWNER, { k: pkey(st.profile), at: Date.now() });
    }, 1200);
  }
  async function pullAndMerge() {
    const p = st.profile, own = load(OWNER, null);
    let local = passport.all();
    // 這台裝置上一位登入的是別人：他留下的章不算，只保留他離開後才蓋的章
    if (own && own.k !== pkey(p)) local = Object.fromEntries(Object.entries(local).filter(([, t]) => t > own.at));
    let remote = null;
    if (GAS_URL && navigator.onLine) {
      try {
        const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 9000);
        const r = await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ac.signal,
          body: JSON.stringify({ type: 'pull', grade: p.grade, cls: p.cls, seat: p.seat, name: p.name }) });
        clearTimeout(to); remote = (await r.json())?.data || null;
      } catch { /* 連不上就先用這台的紀錄 */ }
    }
    const stamps = { ...(remote?.stamps || {}) };
    for (const [id, t] of Object.entries(local)) stamps[id] = Math.min(stamps[id] || t, t);
    passport.replace(stamps);
    for (const [b, d] of Object.entries(remote?.done || {})) { st.done[b] ||= {}; for (const [k, v] of Object.entries(d)) if (!(k in st.done[b])) st.done[b][k] = v; }
    persist(); syncUp(); onProgress?.();
    return { got: Object.keys(remote?.stamps || {}).length };
  }

  const el = document.createElement('div');
  el.id = 'quiz'; el.className = 'quiz'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'qzTitle');
  el.innerHTML = `<div class="quiz__box paper"><header class="quiz__top"><b id="qzTitle">🎯 走讀魚鄉・閱讀闖關</b><span class="quiz__who"></span><button class="zybtn quiz__zy" type="button" aria-pressed="false" title="顯示注音" hidden>ㄅ 注音</button><button class="quiz__x" type="button" aria-label="關閉闖關">✕</button></header><div class="quiz__body"></div></div>`;
  document.body.append(el);
  const back = document.createElement('button');
  back.className = 'quiz-back paper'; back.type = 'button'; back.hidden = true; back.textContent = '↩ 回到闖關題目';
  document.body.append(back);
  const body = $('.quiz__body', el);
  // 注音：低年段預設打開（可切換），畫面每次重畫後自動補上注音
  const zyBtn = $('.quiz__zy', el);
  const zyOn = () => st.band === 'low' && zhuyin.isOn(true);
  const paintZy = () => { const on = zyOn(); zyBtn.hidden = st.band !== 'low' || !st.profile; zyBtn.classList.toggle('is-on', on); zyBtn.setAttribute('aria-pressed', on); zhuyin.paint(body, on); };
  new MutationObserver(paintZy).observe(body, { childList: true, subtree: true });
  zyBtn.onclick = () => { zhuyin.set(!zhuyin.isOn(true)); paintZy(); };

  function open(bandKey) {
    el.hidden = false; back.hidden = true; document.body.classList.add('quiz-open');
    if (bandKey && st.profile && bandKey !== st.band) { st.band = bandKey; persist(); }
    if (!st.profile || !active()) signIn(bandKey); else if (cur) renderGroup(); else hub();
  }
  function close() { el.hidden = true; document.body.classList.remove('quiz-open'); narrator?.stop(); }
  $('.quiz__x', el).onclick = () => { close(); if (cur) back.hidden = false; };
  back.onclick = () => open();
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('.quiz__x', el).click(); });

  function who() {
    const p = st.profile; $('.quiz__who', el).textContent = p ? `${p.grade === 0 ? '測試' : `${p.grade} 年 ${p.cls} 班 ${p.seat} 號`}・${p.name}｜${BANDS[st.band].name}` : '';
  }

  // ---------- 1. 登入 ----------
  function signIn(bandKey) {
    cur = null;
    const p = st.profile || load('pw-quiz-last', {});
    body.innerHTML = `<form class="qz-sign">
      <h2>先告訴老師你是誰</h2>
      <p class="qz-note">🔒 你的名字只會出現在你的證書和老師的後台紀錄，網頁上不會公開給別人看。</p>
      <div class="qz-fields">
        <label class="qz-code">班級座號（5 個數字）<input name="code" inputmode="numeric" pattern="${TEST ? '[0-6]' : '[1-6]'}[0-9]{4}" maxlength="5" required autocomplete="off" value="${esc(p.code ?? (p.grade ? `${p.grade}${String(p.cls).padStart(2, '0')}${String(p.seat).padStart(2, '0')}` : ''))}" placeholder="例：30512"><small class="qz-codeview">例：<b>30512</b> ＝ 3 年 5 班 12 號</small></label>
        <label class="qz-name">姓名<input name="name" maxlength="10" required autocomplete="off" value="${esc(p.name ?? '')}" placeholder="你的名字"></label>
      </div>
      <fieldset class="qz-bands"><legend>挑戰哪一個年段？</legend>${Object.entries(BANDS).map(([k, b]) => `<label style="--c:${b.color}"><input type="radio" name="band" value="${k}"><span>${b.icon} ${b.name}<small>${b.grades}</small></span></label>`).join('')}</fieldset>
      <button class="btn btn--go" type="submit">開始闖關 ➜</button>
    </form>`;
    const f = $('form', body);
    const pick = (k) => { const r = f.querySelector(`[name=band][value=${k}]`); if (r) r.checked = true; };
    const parse = (v) => (/^\d{5}$/.test(v) ? { grade: +v[0], cls: +v.slice(1, 3), seat: +v.slice(3) } : null);
    const view = () => { const c = parse(f.code.value.trim()); $('.qz-codeview', f).innerHTML = c ? `✅ ${c.grade === 0 ? '測試' : `${c.grade} 年 ${c.cls} 班 ${c.seat} 號`}` : '例：<b>30512</b> ＝ 3 年 5 班 12 號'; return c; };
    pick(bandKey || st.band || bandOf(parse(f.code.value)?.grade || myGrade() || 3));
    f.code.oninput = () => { f.code.value = f.code.value.replace(/\D/g, '').slice(0, 5); const c = view(); if (c && !bandKey && c.grade) pick(bandOf(c.grade)); };
    view();
    f.onsubmit = (e) => {
      e.preventDefault();
      const c = parse(f.code.value.trim());
      if (!c || (!TEST && !c.grade) || c.grade > 6 || !c.cls || !c.seat) { $('.qz-codeview', f).innerHTML = '⚠️ 請輸入 5 個數字：年級 1 碼＋班級 2 碼＋座號 2 碼'; f.code.focus(); return; }
      const prof = { ...c, code: f.code.value.trim(), name: f.name.value.trim().slice(0, 10) };
      if (!prof.name) return;
      const same = st.profile && ['grade', 'cls', 'seat', 'name'].every((k) => st.profile[k] === prof[k]);
      st = { profile: prof, band: f.band.value, sid: same && st.sid ? st.sid : rid(), done: same ? st.done : {} };
      st.activeAt = Date.now(); save('pw-quiz-last', prof); persist();
      send('start', { ua: navigator.userAgent.slice(0, 120), w: innerWidth });
      body.innerHTML = '<div class="qz-done"><div class="qz-medal">⏳</div><h2>正在找你的走讀紀錄…</h2></div>';
      pullAndMerge().then((r) => { hub(); if (r.got) note(`☁️ 找回你之前的 ${r.got} 個印章和闖關紀錄`); });
    };
    who(); setTimeout(() => (f.code.value ? (f.name.value ? f.querySelector('.btn--go') : f.name) : f.code).focus(), 50);
  }

  // ---------- 2. 題組總覽 ----------
  function hub() {
    cur = null; back.hidden = true; who();
    const band = BANDS[st.band], done = st.done[st.band] || {};
    const n = band.groups.filter((g) => done[g.id]).length, all = n === band.groups.length;
    body.innerHTML = `<div class="qz-hub" style="--c:${band.color}">
      <h2>${band.icon} ${band.name}挑戰（${band.grades}）</h2><p>${band.intro}</p>
      <div class="qz-steps"><span>① 先讀文章</span><span>② 回答問題</span><span>③ 答錯就回文章找證據</span><span>④ 完成三關領證書</span></div>
      <div class="qz-groups">${band.groups.map((g, i) => {
        const d = done[g.id], miss = OPEN_ALL ? [] : missingStamps(g), lock = !d && miss.length;
        const seals = (g.unlock || []).map((id) => `<span class="${passport.has(id) ? 'is-on' : ''}">${passport.has(id) ? '🏮' : '⬜'} ${esc(SPOTS[id].name)}</span>`).join('');
        return `<div class="qz-g paper ${d ? 'is-done' : ''} ${lock ? 'is-lock' : ''}">
        <b>第 ${i + 1} 關 ${lock ? '🔒' : d ? '✅' : '🔓'}</b><strong>${g.title}</strong><small>${g.qs.length} 題・讀 ${g.passages.length} 篇短文</small>
        <div class="qz-seals">${seals}</div>
        ${d ? `<em>完成｜第一次就答對 ${d.firstTry}/${g.qs.length}・回去找證據 ${d.lookbacks} 次</em><button class="qz-mini" data-g="${i}" type="button">再讀一次</button>`
          : lock ? `<em>先到紙雕世界把這 ${miss.length} 站蓋章就能解鎖</em><button class="btn" data-stamp="${miss[0]}" type="button">🗺️ 去「${esc(SPOTS[miss[0]].name)}」蓋章</button>`
          : `<button class="btn btn--go" data-g="${i}" type="button">開始挑戰 ➜</button>`}</div>`; }).join('')}</div>
      <div class="qz-hubacts">${all ? (done.reflect ? '<button class="btn btn--go" data-cert type="button">🎓 領取活魚社區走讀證書</button>' : '<button class="btn btn--go" data-reflect type="button">✍️ 最後一步：寫下你的推薦</button>') : `<p class="qz-note">已完成 ${n} / ${band.groups.length} 關${OPEN_ALL ? '（老師模式：關卡全開）' : ''}</p>`}
        <button class="btn" data-sw type="button">換年段</button><button class="btn" data-me type="button">換人作答</button></div></div>`;
    body.onclick = (e) => {
      const g = e.target.closest('[data-g]'); if (g) return startGroup(+g.dataset.g);
      const sp = e.target.closest('[data-stamp]'); if (sp) { close(); return onGoStamp?.(sp.dataset.stamp); }
      if (e.target.closest('[data-cert]')) return certificate();
      if (e.target.closest('[data-reflect]')) return reflect();
      if (e.target.closest('[data-sw]')) { const ks = Object.keys(BANDS); st.band = ks[(ks.indexOf(st.band) + 1) % ks.length]; persist(); return hub(); }
      if (e.target.closest('[data-me]')) { st.profile = null; persist(); return signIn(); }
    };
  }

  // ---------- 3. 題組：讀文章 → 作答 ----------
  let cur = null;
  function startGroup(gi) {
    const band = BANDS[st.band], g = band.groups[gi];
    const order = (qs) => st.band === 'low' ? qs.map((q) => ({ ...q })) : qs.map((q) => { const idx = q.opts.map((_, i) => i).sort(() => Math.random() - 0.5); return { ...q, opts: idx.map((i) => q.opts[i]), a: idx.indexOf(q.a) }; });
    cur = { gi, g, qs: order(g.qs), qi: -1, t0: clock.now(), leaves0: clock.leaves, readMs: 0, lookbacks: 0, visits: 0, firstTry: 0, attempts: 0, hints: 0, quick: 0, per: [] };
    send('group_start', { group: g.id, groupTitle: g.title });
    renderGroup();
  }
  function renderGroup() {
    const { g } = cur, band = BANDS[st.band];
    body.onclick = null; who();
    body.innerHTML = `<div class="qz-play" style="--c:${band.color}">
      <section class="qz-read" aria-label="題組文章"><h3>📖 ${g.title}<small>答案都藏在這些文章裡</small></h3>
        ${g.passages.map((id) => { const p = passage(id); return `<article class="qz-pass" data-p="${id}">${p.fish ? `<img src="${fishCanvas(['dt', 'cy', 'wl'].indexOf(p.fish)).toDataURL()}" alt="" width="120" height="60">` : ''}<h4>${p.icon} ${esc(p.title)}</h4>${p.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
          ${p.spot && onVisitSpot ? `<button class="qz-mini" type="button" data-visit="${id}">🗺️ 到紙雕世界看這一站</button>` : ''}</article>`; }).join('')}
      </section>
      <section class="qz-ask" aria-live="polite"></section></div>`;
    $('.qz-read', body).addEventListener('click', (e) => { const v = e.target.closest('[data-visit]'); if (v) visit(v.dataset.visit); });
    if (cur.qi < 0) {
      $('.qz-ask', body).innerHTML = `<div class="qz-start"><p>先把左邊（手機在上面）的 <b>${g.passages.length} 篇短文</b>慢慢讀完。<br>題目的答案都能在文章裡找到證據喔！</p><button class="btn btn--go" type="button">我讀完了，開始作答 ➜</button></div>`;
      $('.qz-start .btn', body).onclick = () => { cur.readMs = clock.now() - cur.t0; cur.qi = 0; renderQ(); };
    } else renderQ(true);
  }
  function visit(id) {
    if (!cur) return;
    cur.visits++; if (cur.q) cur.q.visits++;
    el.hidden = true; document.body.classList.remove('quiz-open'); back.hidden = false;
    onVisitSpot(id);
  }
  function lookback(id, mark) {
    if (mark) markKeys();
    const box = id ? $(`[data-p="${CSS.escape(id)}"]`, body) : (mark ? $('mark.qz-key', body)?.closest('.qz-pass') : null);
    if (!box) { $('.qz-read', body).scrollIntoView({ behavior: 'smooth', block: 'start' }); $('.qz-read', body).scrollTop = 0; return; }
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.classList.remove('is-flash'); void box.offsetWidth; box.classList.add('is-flash');
  }
  function markKeys() {
    const q = cur.qs[cur.qi];
    for (const k of q.key) for (const p of body.querySelectorAll('.qz-pass p')) {
      if (p.querySelector('mark') && p.textContent.includes(k)) continue;
      const i = p.textContent.indexOf(k); if (i < 0) continue;
      const t = p.textContent; p.innerHTML = `${esc(t.slice(0, i))}<mark class="qz-key">${esc(k)}</mark>${esc(t.slice(i + k.length))}`;
    }
  }
  function renderQ(resume = false) {
    const q = cur.qs[cur.qi], total = cur.qs.length;
    if (!resume || !cur.q) cur.q = { t0: clock.now(), tries: 0, wrong: [], lookbacks: 0, visits: 0, hint: 0, quick: 0 };
    body.querySelectorAll('mark.qz-key').forEach((m) => m.replaceWith(m.textContent));
    const ask = $('.qz-ask', body);
    ask.innerHTML = `<div class="qz-bar"><i style="width:${(cur.qi / total) * 100}%"></i></div>
      <p class="qz-meta">第 ${cur.qi + 1} / ${total} 題・<span class="qz-lv">${LEVEL_NAME[q.level]}</span>${narrator?.supported ? '<button class="qz-mini qz-say" type="button" data-say>🔊 念題目</button>' : ''}</p>
      <h3 class="qz-qt">${esc(q.q)}</h3>
      <div class="qz-opts">${q.opts.map((o, i) => `<button class="qz-opt" type="button" data-i="${i}" ${cur.q.wrong.includes(o) ? 'disabled data-x' : ''}><span>${'ABCD'[i]}</span>${esc(o)}</button>`).join('')}</div>
      <div class="qz-fb" hidden></div>`;
    if (cur.q.hint) showHint(q, true);
    const say = () => { if (!narrator?.supported) return; if (!narrator.on) narrator.on = true; narrator.speak(quizNarration(st.band, q), quizVoiceId(cur.g, cur.qi)); };
    if (st.band === 'low' && !resume) setTimeout(say, 350);   // 低年段：題目和選項自動念出來
    ask.onclick = (e) => {
      const b = e.target.closest('.qz-opt:not([disabled])'); if (b) return answer(+b.dataset.i, b);
      const lb = e.target.closest('[data-look]'); if (lb) { cur.lookbacks++; cur.q.lookbacks++; return lookback(lb.dataset.look, cur.q.hint >= 2); }
      const v = e.target.closest('[data-visit]'); if (v) return visit(v.dataset.visit);
      if (e.target.closest('[data-say]')) return say();
      if (e.target.closest('[data-next]')) { cur.qi++; cur.q = null; return cur.qi < cur.qs.length ? renderQ() : groupDone(); }
    };
    if (matchMedia('(max-width: 900px)').matches) ask.scrollIntoView({ behavior: resume ? 'auto' : 'smooth', block: 'start' });
  }
  function showHint(q, again = false) {
    const fb = $('.qz-fb', body), lv = Math.min(cur.q.hint, 3), p = passage(q.spot);
    // 站名本身就是選項（例如「哪一種魚…」）時，不能直接說要去讀哪一篇，否則等於公布答案
    const leak = q.opts.some((o) => o.includes(p.title) || p.title.includes(o));
    const msg = lv === 1 ? q.hints[0] : lv === 2 ? `${q.hints[1]}<br><b>🖍️ 老師在文章裡用螢光筆畫了線索，讀讀看那一句。</b>` : '已經很接近了！用螢光筆那句和剩下的選項比一比，哪一個意思最像？';
    fb.className = 'qz-fb is-hint'; fb.hidden = false;
    fb.innerHTML = `<p class="qz-fbh">${cur.q.quick ? '⏳ 慢慢來，先讀再選！' : ['', '🤔 還不是喔，我們回文章找證據！', '🔍 再找一次，線索越來越清楚了！', '💪 不要放棄！'][lv]}</p><p>${msg}</p>
      <div class="qz-fbacts">${leak ? '<button class="qz-mini" type="button" data-look="">📖 帶我回文章找線索</button>' : `<button class="qz-mini" type="button" data-look="${q.spot}">📖 帶我去讀「${esc(p.title)}」</button>${p.spot && onVisitSpot ? `<button class="qz-mini" type="button" data-visit="${q.spot}">🗺️ 到紙雕世界看這一站</button>` : ''}`}</div>`;
    if (lv >= 2) markKeys();
    if (!again && matchMedia('(max-width: 900px)').matches) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function answer(i, btn) {
    narrator?.stop();
    const q = cur.qs[cur.qi], ok = i === q.a, sec = (clock.now() - cur.q.t0) / 1000;
    cur.q.tries++; cur.attempts++;
    const quick = !ok && sec < 4 && cur.q.tries === 1;
    send('answer', { group: cur.g.id, qno: cur.qi + 1, level: LEVEL_NAME[q.level], question: q.q, pick: q.opts[i], correct: ok, attempt: cur.q.tries, hintLevel: cur.q.hint, sec: Math.round(sec), lookbacks: cur.q.lookbacks, visits: cur.q.visits, quick });
    if (!ok) {
      sfx?.play('flick');
      btn.disabled = true; btn.dataset.x = ''; cur.q.wrong.push(q.opts[i]);
      if (quick) { cur.q.quick = 1; cur.quick++; }
      cur.q.hint++; cur.hints++;
      return showHint(q);
    }
    sfx?.play('stamp');
    if (cur.q.tries === 1) cur.firstTry++;
    cur.per.push({ tries: cur.q.tries, sec: Math.round(sec), lookbacks: cur.q.lookbacks });
    btn.classList.add('is-ok');
    body.querySelectorAll('.qz-opt').forEach((b) => (b.disabled = true));
    markKeys();
    const fb = $('.qz-fb', body); fb.hidden = false; fb.className = 'qz-fb is-ok';
    fb.innerHTML = `<p class="qz-fbh">🎉 ${cur.q.tries === 1 ? '一次就找到了！' : `找到了！你試了 ${cur.q.tries} 次都沒放棄，很棒！`}</p>
      <p>文章裡的證據：<mark>${q.key.map(esc).join('</mark>、<mark>')}</mark></p>
      <button class="btn btn--go" type="button" data-next>${cur.qi + 1 < cur.qs.length ? '下一題 ➜' : '完成這一關 ➜'}</button>`;
    $('[data-next]', fb).focus();
  }
  function groupDone() {
    const g = cur.g, totalMs = clock.now() - cur.t0;
    const res = { firstTry: cur.firstTry, attempts: cur.attempts, hints: cur.hints, lookbacks: cur.lookbacks, visits: cur.visits, readSec: Math.round(cur.readMs / 1000), totalSec: Math.round(totalMs / 1000), quick: cur.quick, leaves: clock.leaves - cur.leaves0 };
    send('group_done', { group: g.id, groupTitle: g.title, questions: cur.qs.length, ...res });
    (st.done[st.band] ||= {})[g.id] = res; persist(); syncUp();
    const praise = [];
    if (res.lookbacks) praise.push(`你回到文章找證據 ${res.lookbacks} 次，這是好讀者的習慣！`);
    if (res.readSec >= 30) praise.push(`作答前你先讀了 ${fmt(res.readSec * 1000)}，讀得很仔細。`);
    if (res.firstTry === cur.qs.length) praise.push('每一題都第一次就答對，太厲害了！');
    if (!praise.length) praise.push('每一題都靠自己找到答案，繼續加油！');
    body.innerHTML = `<div class="qz-done" style="--c:${BANDS[st.band].color}"><div class="qz-medal">🐟</div><h2>「${g.title}」完成！</h2>
      <ul class="qz-stats"><li><b>${fmt(res.readSec * 1000)}</b>先讀文章</li><li><b>${fmt(res.totalSec * 1000)}</b>整關用時</li><li><b>${res.firstTry}/${cur.qs.length}</b>第一次就答對</li><li><b>${res.lookbacks}</b>回去找證據</li></ul>
      <p>${praise.join('<br>')}</p><button class="btn btn--go" type="button">回到關卡 ➜</button></div>`;
    cur = null;
    $('.qz-done .btn', body).onclick = hub;
    const done = st.done[st.band], band = BANDS[st.band];
    if (band.groups.every((x) => done[x.id]) && !done.finished) {
      const sum = (k) => band.groups.reduce((a, x) => a + done[x.id][k], 0), qn = band.groups.reduce((a, x) => a + x.qs.length, 0);
      done.finished = { certNo: `PW-${st.band[0].toUpperCase()}-${(Date.now().toString(36).slice(-4) + st.sid.slice(0, 3)).toUpperCase()}`, totalSec: sum('totalSec'), readSec: sum('readSec'), firstTry: sum('firstTry'), qn, lookbacks: sum('lookbacks'), date: new Date().toISOString() };
      persist();
      send('finish', { certNo: done.finished.certNo, totalSec: done.finished.totalSec, readSec: done.finished.readSec, firstTry: done.finished.firstTry, questions: qn, lookbacks: done.finished.lookbacks, attempts: sum('attempts'), hints: sum('hints') });
    }
  }

  // ---------- 4. 最後一步：寫下推薦（高層次表達，也是過程紀錄） ----------
  function reflect() {
    const band = BANDS[st.band], spots = [...new Set(band.groups.flatMap((g) => g.passages).filter((id) => SPOTS[id]))];
    body.onclick = null;
    body.innerHTML = `<form class="qz-sign qz-reflect" style="--c:${band.color}"><h2>✍️ 寫下你的推薦</h2>
      <p>三關都完成了！最後請你當小小導覽員：<b>你最想推薦哪一個景點給家人？為什麼？</b></p>
      <label>我最想推薦<select name="spot" required><option value="">請選一個景點</option>${spots.map((id) => `<option value="${id}">${esc(SPOTS[id].name)}</option>`).join('')}</select></label>
      <label>推薦的原因（至少 ${st.band === 'low' ? 6 : 15} 個字）<textarea name="why" rows="4" maxlength="200" required placeholder="${st.band === 'low' ? '例如：因為那裡有老榕樹，很涼快。' : '例如：因為文章說……，我覺得……'}"></textarea><small class="qz-count">0 字</small></label>
      <button class="btn btn--go" type="submit">送出，領取證書 ➜</button></form>`;
    const f = $('form', body), min = st.band === 'low' ? 6 : 15;
    f.why.oninput = () => { $('.qz-count', f).textContent = `${f.why.value.trim().length} 字`; };
    f.onsubmit = (e) => {
      e.preventDefault();
      const why = f.why.value.trim();
      if (why.length < min) { $('.qz-count', f).textContent = `還差 ${min - why.length} 個字喔！`; f.why.focus(); return; }
      const done = st.done[st.band]; done.reflect = { spot: f.spot.value, why }; persist(); syncUp();
      send('reflect', { spot: SPOTS[f.spot.value]?.name || '', text: why });
      certificate();
    };
    f.spot.focus();
  }

  // ---------- 5. 證書 ----------
  async function certificate() {
    const f = st.done[st.band]?.finished; if (!f) return hub();
    body.innerHTML = `<div class="qz-cert"><canvas width="1600" height="1130" aria-label="活魚社區走讀證書"></canvas>
      <div class="qz-hubacts"><button class="btn btn--go" data-dl type="button">⬇️ 下載證書</button><button class="btn" data-pr type="button">🖨️ 列印</button><button class="btn" data-hub type="button">回到關卡</button></div></div>`;
    const cv = $('canvas', body);
    await drawCert(cv, st.profile, BANDS[st.band], f, `${SITE}?cert=${f.certNo}`);
    body.onclick = (e) => {
      if (e.target.closest('[data-hub]')) return hub();
      if (e.target.closest('[data-dl]')) { const a = document.createElement('a'); a.download = `走讀魚鄉證書-${st.profile.name}.png`; a.href = cv.toDataURL('image/png'); a.click(); }
      if (e.target.closest('[data-pr]')) { const w = window.open(''); if (!w) return; w.document.write(`<title>走讀魚鄉證書</title><style>@page{size:A4 landscape;margin:0}body{margin:0}img{width:100vw;height:100vh;object-fit:contain}</style><img src="${cv.toDataURL('image/png')}" onload="setTimeout(()=>print(),300)">`); w.document.close(); }
    };
  }

  // ---------- 掃證書 QR code：到後台核對證書編號 ----------
  async function verifyCert(no) {
    el.hidden = false; document.body.classList.add('quiz-open'); $('.quiz__who', el).textContent = '';
    body.onclick = null;
    body.innerHTML = '<div class="qz-done"><div class="qz-medal">🔎</div><h2>正在核對證書…</h2></div>';
    let r = null;
    try { r = await (await fetch(`${GAS_URL}?action=verify&no=${encodeURIComponent(no)}`)).json(); } catch { /* 沒網路 */ }
    body.innerHTML = r?.valid
      ? `<div class="qz-done"><div class="qz-medal">✅</div><h2>這是真的「活魚社區走讀小達人」證書</h2>
         <ul class="qz-stats qz-stats--3"><li><b>${esc(r.band)}</b>挑戰年段</li><li><b>${esc(r.date)}</b>完成日期</li><li><b>${esc(r.name)}</b>獲獎同學</li></ul>
         <p class="qz-note">證書編號 ${esc(no)}｜桃園市龍潭區石門國民小學「走讀魚鄉」閱讀闖關</p><button class="btn btn--go" type="button" data-close>來看看走讀魚鄉 ➜</button></div>`
      : `<div class="qz-done"><div class="qz-medal">❓</div><h2>${r ? '查不到這張證書' : '現在連不上網路，請稍後再試'}</h2><p class="qz-note">證書編號 ${esc(no)}</p><button class="btn" type="button" data-close>來看看走讀魚鄉 ➜</button></div>`;
    $('[data-close]', body).onclick = () => { close(); history.replaceState(null, '', location.pathname); };
  }
  const certNo = new URLSearchParams(location.search).get('cert');
  if (certNo && /^PW-[LMH]-[0-9A-Z]{4,10}$/.test(certNo)) setTimeout(() => verifyCert(certNo), 400);

  // 蓋章後：如果 90 分鐘內登入過闖關，就順便存到後台
  const onStamp = () => { if (active()) { st.activeAt = Date.now(); persist(); syncUp(); } };
  return { open, close, onStamp };
}

async function drawCert(cv, p, band, f, verifyUrl) {
  try { await document.fonts.ready; await document.fonts.load('900 40px "Noto Serif TC"', '活魚社區走讀小達人'); } catch { /* 用備用字型 */ }
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, serif = '"Noto Serif TC","PMingLiU",serif', sans = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
  c.fillStyle = '#efe2c6'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fffaf0'; c.fillRect(40, 40, W - 80, H - 80);
  c.strokeStyle = '#c8463a'; c.lineWidth = 8; c.strokeRect(62, 62, W - 124, H - 124);
  c.lineWidth = 2; c.strokeRect(78, 78, W - 156, H - 156);
  // 四角的紙雕魚
  [[0, 150, 150, -0.25, false], [2, W - 150, 150, 0.25, true],  [0, W - 150, H - 150, -0.2, true]].forEach(([k, x, y, r, flip]) => {
    c.save(); c.translate(x, y); c.rotate(r); if (flip) c.scale(-1, 1); c.drawImage(fishCanvas(k), -110, -55, 220, 110); c.restore();
  });
  const logo = new Image(); logo.src = 'icons/school-logo.png';
  await new Promise((r) => { logo.onload = r; logo.onerror = r; });
  if (logo.naturalWidth) c.drawImage(logo, W / 2 - 60, 100, 120, 118);
  c.textAlign = 'center'; c.fillStyle = '#6b6257'; c.font = `700 30px ${sans}`;
  c.fillText('桃園市龍潭區石門國民小學', W / 2, 262);
  c.fillStyle = '#c8463a'; c.font = `900 92px ${serif}`; c.fillText('活魚社區走讀小達人', W / 2, 380);
  c.fillStyle = '#2d2a26'; c.font = `700 34px ${sans}`;
  c.fillText(`「水與文化・走讀魚鄉」閱讀理解挑戰｜${band.name}（${band.grades}）`, W / 2, 440);
  const who = p.grade === 0 ? `${p.name}（測試）` : `${p.grade} 年 ${p.cls} 班 ${p.seat} 號　${p.name}`;
  c.font = `900 64px ${serif}`; c.fillText(who, W / 2, 545);
  c.strokeStyle = '#2d2a26'; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2 - 420, 565); c.lineTo(W / 2 + 420, 565); c.stroke();
  c.font = `500 34px ${sans}`; c.fillStyle = '#2d2a26';
  ['完成三個走讀題組、' + f.qn + ' 道閱讀理解題，能回到文章裡找證據、', '把線索連起來，認真認識家鄉的活魚社區，特頒此證，以資鼓勵。'].forEach((t, i) => c.fillText(t, W / 2, 635 + i * 52));
  const boxes = [[fmt(f.totalSec * 1000), '閱讀與作答'], [`${f.firstTry} / ${f.qn}`, '第一次就答對'], [`${f.lookbacks} 次`, '回到文章找證據']];
  boxes.forEach(([v, k], i) => {
    const x = W / 2 + (i - 1) * 300;
    c.fillStyle = '#f4ecdb'; c.beginPath(); c.roundRect(x - 130, 735, 260, 120, 14); c.fill();
    c.fillStyle = band.color; c.font = `900 40px ${sans}`; c.fillText(v, x, 795);
    c.fillStyle = '#6b6257'; c.font = `700 24px ${sans}`; c.fillText(k, x, 832);
  });
  const d = new Date(f.date);
  c.fillStyle = '#2d2a26'; c.font = `700 30px ${sans}`;
  c.fillText(`中華民國 ${d.getFullYear() - 1911} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`, W / 2, 935);
  c.fillStyle = '#6b6257'; c.font = `500 22px ${sans}`; c.fillText(`證書編號 ${f.certNo}`, W / 2, 975);
  // 左下角 QR code：掃描到網站核對證書
  const qr = qrcode(0, 'M'); qr.addData(verifyUrl); qr.make();
  const n = qr.getModuleCount(), box = 150, cell = box / n, qx = 210, qy = 860;
  c.fillStyle = '#fff'; c.fillRect(qx - 10, qy - 10, box + 20, box + 20);
  c.fillStyle = '#2d2a26';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect(qx + k * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
  c.textAlign = 'center'; c.font = `700 20px ${sans}`; c.fillText('掃描驗證證書', qx + box / 2, qy + box + 34);
  // 紅色印章
  c.save(); c.translate(W - 250, 950); c.rotate(-0.18);
  c.strokeStyle = '#c8463a'; c.fillStyle = 'rgba(200,70,58,.08)'; c.lineWidth = 7;
  c.beginPath(); c.arc(0, 0, 92, 0, Math.PI * 2); c.fill(); c.stroke(); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 78, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#c8463a'; c.font = `900 34px ${serif}`; c.fillText('走讀魚鄉', 0, -6); c.font = `900 24px ${serif}`; c.fillText('石門國小', 0, 32);
  c.restore();
}
