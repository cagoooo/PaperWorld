// 走讀魚鄉・閱讀理解闖關：讀文章 → 作答 → 答錯給「去哪裡找」的引導（不直接給答案）→ 完成三個題組領證書
// 每一次作答、每個題組的閱讀時間都會送到 GAS 試算表，讓老師看到學習「過程」。
import { BANDS, LEVEL_NAME } from './quiz-data.js';
import { passage } from './quiz-text.js';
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
  flushing = true;
  while (queue.length) {
    try {
      await fetch(GAS_URL, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(queue[0]) });
      queue.shift(); save(QUEUE, queue);
    } catch { break; }
  }
  flushing = false;
}
addEventListener('online', flush);

export function initQuiz({ onVisitSpot, sfx } = {}) {
  let st = load(STORE, { profile: null, band: null, sid: null, done: {} });
  const persist = () => save(STORE, st);
  const send = (type, data) => {
    const p = st.profile || {};
    queue.push({ type, sid: st.sid, ts: new Date().toISOString(), grade: p.grade, cls: p.cls, seat: p.seat, name: p.name, band: BANDS[st.band]?.name || '', ...data });
    save(QUEUE, queue); flush();
  };
  flush();

  const el = document.createElement('div');
  el.id = 'quiz'; el.className = 'quiz'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'qzTitle');
  el.innerHTML = `<div class="quiz__box paper"><header class="quiz__top"><b id="qzTitle">🎯 走讀魚鄉・閱讀闖關</b><span class="quiz__who"></span><button class="quiz__x" type="button" aria-label="關閉闖關">✕</button></header><div class="quiz__body"></div></div>`;
  document.body.append(el);
  const back = document.createElement('button');
  back.className = 'quiz-back paper'; back.type = 'button'; back.hidden = true; back.textContent = '↩ 回到闖關題目';
  document.body.append(back);
  const body = $('.quiz__body', el);

  function open(bandKey) {
    el.hidden = false; back.hidden = true; document.body.classList.add('quiz-open');
    if (bandKey && st.profile && bandKey !== st.band) { st.band = bandKey; persist(); }
    if (!st.profile) signIn(bandKey); else if (cur) renderGroup(); else hub();
  }
  function close() { el.hidden = true; document.body.classList.remove('quiz-open'); }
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
        <label>年級<select name="grade" required>${TEST ? '<option value="0">測試</option>' : ''}${[1, 2, 3, 4, 5, 6].map((g) => `<option value="${g}" ${+p.grade === g ? 'selected' : ''}>${g} 年級</option>`).join('')}</select></label>
        <label>班級<input name="cls" type="number" min="1" max="30" inputmode="numeric" required value="${esc(p.cls ?? '')}" placeholder="例如 3"></label>
        <label>座號<input name="seat" type="number" min="1" max="50" inputmode="numeric" required value="${esc(p.seat ?? '')}" placeholder="例如 12"></label>
        <label class="qz-name">姓名<input name="name" maxlength="10" required autocomplete="off" value="${esc(p.name ?? '')}" placeholder="你的名字"></label>
      </div>
      <fieldset class="qz-bands"><legend>挑戰哪一個年段？</legend>${Object.entries(BANDS).map(([k, b]) => `<label style="--c:${b.color}"><input type="radio" name="band" value="${k}"><span>${b.icon} ${b.name}<small>${b.grades}</small></span></label>`).join('')}</fieldset>
      <button class="btn btn--go" type="submit">開始闖關 ➜</button>
    </form>`;
    const f = $('form', body);
    const pick = (k) => { const r = f.querySelector(`[name=band][value=${k}]`); if (r) r.checked = true; };
    pick(bandKey || st.band || bandOf(+f.grade.value || 3));
    f.grade.onchange = () => { if (!bandKey) pick(bandOf(+f.grade.value || 3)); };
    f.onsubmit = (e) => {
      e.preventDefault();
      const prof = { grade: +f.grade.value, cls: +f.cls.value, seat: +f.seat.value, name: f.name.value.trim().slice(0, 10) };
      if (!prof.name) return;
      const same = st.profile && ['grade', 'cls', 'seat', 'name'].every((k) => st.profile[k] === prof[k]);
      st = { profile: prof, band: f.band.value, sid: same && st.sid ? st.sid : rid(), done: same ? st.done : {} };
      save('pw-quiz-last', prof); persist();
      send('start', { ua: navigator.userAgent.slice(0, 120), w: innerWidth });
      hub();
    };
    who(); setTimeout(() => f.name.value ? f.querySelector('.btn--go').focus() : f.name.focus(), 50);
  }

  // ---------- 2. 題組總覽 ----------
  function hub() {
    cur = null; back.hidden = true; who();
    const band = BANDS[st.band], done = st.done[st.band] || {};
    const n = band.groups.filter((g) => done[g.id]).length, all = n === band.groups.length;
    body.innerHTML = `<div class="qz-hub" style="--c:${band.color}">
      <h2>${band.icon} ${band.name}挑戰（${band.grades}）</h2><p>${band.intro}</p>
      <div class="qz-steps"><span>① 先讀文章</span><span>② 回答問題</span><span>③ 答錯就回文章找證據</span><span>④ 完成三關領證書</span></div>
      <div class="qz-groups">${band.groups.map((g, i) => { const d = done[g.id]; return `<button class="qz-g paper ${d ? 'is-done' : ''}" data-g="${i}" type="button">
        <b>第 ${i + 1} 關</b><strong>${g.title}</strong><small>${g.qs.length} 題・讀 ${g.passages.length} 篇短文</small>
        ${d ? `<em>✅ 完成｜第一次就答對 ${d.firstTry}/${g.qs.length}・回去找證據 ${d.lookbacks} 次</em>` : '<em>開始挑戰 ➜</em>'}</button>`; }).join('')}</div>
      <div class="qz-hubacts">${all ? '<button class="btn btn--go" data-cert type="button">🎓 領取活魚社區走讀證書</button>' : `<p class="qz-note">已完成 ${n} / ${band.groups.length} 關</p>`}
        <button class="btn" data-sw type="button">換年段</button><button class="btn" data-me type="button">換人作答</button></div></div>`;
    body.onclick = (e) => {
      const g = e.target.closest('[data-g]'); if (g) return startGroup(+g.dataset.g);
      if (e.target.closest('[data-cert]')) return certificate();
      if (e.target.closest('[data-sw]')) { const ks = Object.keys(BANDS); st.band = ks[(ks.indexOf(st.band) + 1) % ks.length]; persist(); return hub(); }
      if (e.target.closest('[data-me]')) { st.profile = null; persist(); return signIn(); }
    };
  }

  // ---------- 3. 題組：讀文章 → 作答 ----------
  let cur = null;
  function startGroup(gi) {
    const band = BANDS[st.band], g = band.groups[gi];
    const order = (qs) => qs.map((q) => { const idx = q.opts.map((_, i) => i).sort(() => Math.random() - 0.5); return { ...q, opts: idx.map((i) => q.opts[i]), a: idx.indexOf(q.a) }; });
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
      <p class="qz-meta">第 ${cur.qi + 1} / ${total} 題・<span class="qz-lv">${LEVEL_NAME[q.level]}</span></p>
      <h3 class="qz-qt">${esc(q.q)}</h3>
      <div class="qz-opts">${q.opts.map((o, i) => `<button class="qz-opt" type="button" data-i="${i}" ${cur.q.wrong.includes(o) ? 'disabled data-x' : ''}><span>${'ABCD'[i]}</span>${esc(o)}</button>`).join('')}</div>
      <div class="qz-fb" hidden></div>`;
    if (cur.q.hint) showHint(q, true);
    ask.onclick = (e) => {
      const b = e.target.closest('.qz-opt:not([disabled])'); if (b) return answer(+b.dataset.i, b);
      const lb = e.target.closest('[data-look]'); if (lb) { cur.lookbacks++; cur.q.lookbacks++; return lookback(lb.dataset.look, cur.q.hint >= 2); }
      const v = e.target.closest('[data-visit]'); if (v) return visit(v.dataset.visit);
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
    (st.done[st.band] ||= {})[g.id] = res; persist();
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
      done.finished = { certNo: `PW-${st.band[0].toUpperCase()}-${Date.now().toString(36).slice(-5).toUpperCase()}`, totalSec: sum('totalSec'), readSec: sum('readSec'), firstTry: sum('firstTry'), qn, lookbacks: sum('lookbacks'), date: new Date().toISOString() };
      persist();
      send('finish', { certNo: done.finished.certNo, totalSec: done.finished.totalSec, readSec: done.finished.readSec, firstTry: done.finished.firstTry, questions: qn, lookbacks: done.finished.lookbacks, attempts: sum('attempts'), hints: sum('hints') });
    }
  }

  // ---------- 4. 證書 ----------
  async function certificate() {
    const f = st.done[st.band]?.finished; if (!f) return hub();
    body.innerHTML = `<div class="qz-cert"><canvas width="1600" height="1130" aria-label="活魚社區走讀證書"></canvas>
      <div class="qz-hubacts"><button class="btn btn--go" data-dl type="button">⬇️ 下載證書</button><button class="btn" data-pr type="button">🖨️ 列印</button><button class="btn" data-hub type="button">回到關卡</button></div></div>`;
    const cv = $('canvas', body);
    await drawCert(cv, st.profile, BANDS[st.band], f);
    body.onclick = (e) => {
      if (e.target.closest('[data-hub]')) return hub();
      if (e.target.closest('[data-dl]')) { const a = document.createElement('a'); a.download = `走讀魚鄉證書-${st.profile.name}.png`; a.href = cv.toDataURL('image/png'); a.click(); }
      if (e.target.closest('[data-pr]')) { const w = window.open(''); if (!w) return; w.document.write(`<title>走讀魚鄉證書</title><style>@page{size:A4 landscape;margin:0}body{margin:0}img{width:100vw;height:100vh;object-fit:contain}</style><img src="${cv.toDataURL('image/png')}" onload="setTimeout(()=>print(),300)">`); w.document.close(); }
    };
  }

  return { open, close };
}

async function drawCert(cv, p, band, f) {
  try { await document.fonts.ready; await document.fonts.load('900 40px "Noto Serif TC"', '活魚社區走讀小達人'); } catch { /* 用備用字型 */ }
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, serif = '"Noto Serif TC","PMingLiU",serif', sans = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
  c.fillStyle = '#efe2c6'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fffaf0'; c.fillRect(40, 40, W - 80, H - 80);
  c.strokeStyle = '#c8463a'; c.lineWidth = 8; c.strokeRect(62, 62, W - 124, H - 124);
  c.lineWidth = 2; c.strokeRect(78, 78, W - 156, H - 156);
  // 四角的紙雕魚
  [[0, 150, 150, -0.25, false], [2, W - 150, 150, 0.25, true], [1, 150, H - 150, 0.2, false], [0, W - 150, H - 150, -0.2, true]].forEach(([k, x, y, r, flip]) => {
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
  // 紅色印章
  c.save(); c.translate(W - 250, 950); c.rotate(-0.18);
  c.strokeStyle = '#c8463a'; c.fillStyle = 'rgba(200,70,58,.08)'; c.lineWidth = 7;
  c.beginPath(); c.arc(0, 0, 92, 0, Math.PI * 2); c.fill(); c.stroke(); c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 78, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#c8463a'; c.font = `900 34px ${serif}`; c.fillText('走讀魚鄉', 0, -6); c.font = `900 24px ${serif}`; c.fillText('石門國小', 0, 32);
  c.restore();
}
