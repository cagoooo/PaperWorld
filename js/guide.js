// 任務指引：一進紙雕世界就知道「現在該做什麼」
// ① 開場問「我是幾年級」→ 推薦路線與闖關年段 ② 畫面角落的任務卡隨進度換內容 ③ 第一次來的 3 步教學 ④ 卡住太久的小提醒
import { SPOTS, ROUTES } from './data.js';
import { BANDS } from './quiz-data.js';
import { passport } from './extras.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 無痕模式 */ } };
export const ROUTE_OF_GRADE = { 1: 'g1', 2: 'g2', 3: 'g3', 4: 'g4', 5: 'g5', 6: 'g6' };
export const bandOfGrade = (g) => (g <= 2 ? 'low' : g <= 4 ? 'mid' : 'high');
export const myGrade = () => +get('pw-grade') || 0;

// 某一關還差哪幾站的章
export const missingStamps = (g) => (g.unlock || []).filter((id) => !passport.has(id));

export function initGuide({ chooseRoute, openQuiz, getState, focusSpot, onCoach }) {
  // ---------- ① 我是幾年級 ----------
  const head = $('.chooser__head');
  const ask = document.createElement('div');
  ask.className = 'gradeask';
  ask.innerHTML = `<b>我是：</b>${[1, 2, 3, 4, 5, 6].map((g) => `<button type="button" class="gradeask__b" data-grade="${g}">${'一二三四五六'[g - 1]}年級</button>`).join('')}`;
  head.after(ask);
  function markGrade() {
    const g = myGrade();
    ask.querySelectorAll('[data-grade]').forEach((b) => b.classList.toggle('is-on', +b.dataset.grade === g));
    document.querySelectorAll('#chooserGrid [data-go], #chooserGrid .cc').forEach((c) => c.classList.toggle('is-mine', !!g && (c.dataset.go || c.dataset.route) === ROUTE_OF_GRADE[g]));
    ask.classList.toggle('is-set', !!g);
  }
  ask.addEventListener('click', (e) => {
    const b = e.target.closest('[data-grade]'); if (!b) return;
    set('pw-grade', b.dataset.grade); markGrade();
    const mine = document.querySelector('#chooserGrid .is-mine'); mine?.focus({ preventScroll: true }); mine?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  markGrade();

  // ---------- ② 任務卡 ----------
  const card = document.createElement('aside');
  card.id = 'quest'; card.className = 'quest paper'; card.hidden = true; card.setAttribute('aria-live', 'polite');
  $('#hero').append(card);
  let lastKey = '';
  function update() {
    const s = getState();
    if (s.choosing || s.quizOpen) { card.hidden = true; return; }
    const g = myGrade(), band = g ? BANDS[bandOfGrade(g)] : null;
    let step = '', task = '', btn = '', prog = '';
    // 闖關解鎖提示（用自己的年段）
    let unlockLine = '';
    if (band) {
      const next = band.groups.find((x) => missingStamps(x).length);
      if (next) { const miss = missingStamps(next); unlockLine = `🔒 再蓋 ${miss.length} 個章（${miss.map((id) => SPOTS[id].name).slice(0, 2).join('、')}${miss.length > 2 ? '…' : ''}）就能解鎖闖關「${next.title}」`; }
      else unlockLine = `🎯 ${band.name}闖關全部解鎖了！`;
    }
    if (s.route) {
      const r = ROUTES.find((x) => x.id === s.route), n = passport.countFor(r), total = r.stops.length;
      prog = `<div class="quest__bar" style="--p:${(n / total) * 100}%"><i></i></div><small>🏮 這條路線已蓋 ${n} / ${total} 個章</small>`;
      const nextIdx = r.stops.findIndex((id) => !passport.has(id));
      if (nextIdx < 0) { step = '路線完成'; task = '🎉 這條路線的章全部蓋滿了！'; btn = '<button class="btn btn--go" data-q="quiz" type="button">🎯 去挑戰閱讀闖關</button>'; }
      else {
        const id = r.stops[nextIdx], name = SPOTS[id].name;
        if (s.popSpot === id && s.stampable) { step = `第 ${nextIdx + 1} 站`; task = `📖 讀完「${esc(name)}」的說明卡，做完<b>走讀任務</b>後，按 <b>✅ 蓋章</b>`; }
        else if (s.popSpot && s.popSpot !== id && s.stampable && !passport.has(s.popSpot)) { step = '可以蓋章'; task = `📖 讀完「${esc(SPOTS[s.popSpot].name)}」，完成任務就按 ✅ 蓋章`; }
        else { step = `第 ${nextIdx + 1} 站`; task = `🚶 跟著黃帽小同學走到「<b>${esc(name)}</b>」`; btn = `<button class="qz-mini" data-q="go" data-id="${id}" type="button">📍 直接過去</button>`; }
      }
    } else if (s.free) {
      const got = Object.keys(passport.all()).filter((k) => SPOTS[k]).length;
      step = '自由逛逛'; task = '👆 點任何一個立牌讀介紹，做完走讀任務就能蓋章';
      prog = `<small>🏮 目前蒐集 ${got} 個章</small>`;
      if (g) btn = `<button class="qz-mini" data-q="mine" type="button">🚶 走我年級的路線</button>`;
    } else { card.hidden = true; return; }
    const key = step + task + prog + unlockLine;
    if (key !== lastKey) {
      card.innerHTML = `<div class="quest__k">🧭 現在的任務・${esc(step)}</div><p class="quest__t">${task}</p>${prog}${unlockLine ? `<p class="quest__u">${esc(unlockLine)}</p>` : ''}${btn ? `<div class="quest__acts">${btn}</div>` : ''}`;
      if (lastKey) { card.classList.remove('is-new'); void card.offsetWidth; card.classList.add('is-new'); }
      lastKey = key;
    }
    card.hidden = false;
    // 手機與直向平板：任務卡排在上方狀態列下面，不要疊在一起
    if (innerWidth <= 900) {
      const st = document.getElementById('status'), hero = $('#hero').getBoundingClientRect();
      const below = st && !st.hidden ? st.getBoundingClientRect().bottom - hero.top + 8 : 84;
      card.style.top = `${Math.round(below)}px`;
    } else card.style.top = '';
  }
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    if (b.dataset.q === 'quiz') openQuiz(bandOfGrade(myGrade() || 3));
    if (b.dataset.q === 'mine') chooseRoute(ROUTE_OF_GRADE[myGrade()]);
    if (b.dataset.q === 'go') focusSpot(b.dataset.id);
  });

  // ---------- ③ 第一次來的 3 步教學 ----------
  const STEPS = [
    { el: '#stage', t: '① 看世界', d: '用手指（或滑鼠）拖曳可以轉動紙雕世界，點立牌就會跳出介紹。' },
    { el: '#quest', t: '② 看任務卡', d: '不知道下一步要做什麼？看這張任務卡就知道！' },
    { el: '#quizBtn', t: '③ 闖關領證書', d: '蓋章解鎖之後，按這裡挑戰閱讀闖關，完成就能領「活魚社區走讀小達人」證書。' },
  ];
  let coachI = -1;
  const tip = document.createElement('div');
  tip.className = 'coach paper'; tip.hidden = true; tip.setAttribute('role', 'dialog'); tip.setAttribute('aria-live', 'polite');
  // 聚光燈：獨立的一層，挖一個洞照亮要介紹的東西，其他地方變暗（不改動原本元件的位置與圖層）
  const spot = document.createElement('div');
  spot.className = 'coach-spot'; spot.hidden = true; spot.setAttribute('aria-hidden', 'true');
  const shield = document.createElement('div');   // 教學進行中擋住背景點擊，避免誤觸
  shield.className = 'coach-shield'; shield.hidden = true;
  document.body.append(shield, spot, tip);
  function coach(i) {
    coachI = i;
    if (i >= STEPS.length) { tip.hidden = spot.hidden = shield.hidden = true; document.body.classList.remove('coaching'); set('pw-coach', '1'); onCoach?.(false); return; }
    const s = STEPS[i], target = $(s.el);
    if (!target || target.hidden || !target.getBoundingClientRect().width) return coach(i + 1);
    if (!document.body.classList.contains('coaching')) { document.body.classList.add('coaching'); onCoach?.(true); }
    const tr = target.getBoundingClientRect(), pad = s.el === '#stage' ? -10 : 6;
    Object.assign(spot.style, { left: `${tr.left - pad}px`, top: `${tr.top - pad}px`, width: `${tr.width + pad * 2}px`, height: `${tr.height + pad * 2}px` });
    spot.classList.toggle('is-big', s.el === '#stage');
    spot.hidden = shield.hidden = false;
    tip.innerHTML = `<b>${s.t}</b><p>${s.d}</p><div class="coach__acts"><button class="qz-mini" data-c="skip" type="button">略過</button><button class="btn btn--go" data-c="next" type="button">${i + 1 < STEPS.length ? '下一步 ➜' : '知道了！'}</button></div><small>${i + 1} / ${STEPS.length}</small>`;
    tip.hidden = false;
    const r = target.getBoundingClientRect(), tw = Math.min(320, innerWidth - 24);
    tip.style.width = `${tw}px`;
    const big = r.height > innerHeight * 0.6;
    let top = big ? innerHeight * 0.32 : r.bottom + 12, left = big ? innerWidth / 2 - tw / 2 : r.left + r.width / 2 - tw / 2;
    if (top + 190 > innerHeight) top = Math.max(12, r.top - 200);
    tip.style.top = `${Math.round(top)}px`; tip.style.left = `${Math.round(Math.min(innerWidth - tw - 12, Math.max(12, left)))}px`;
    tip.querySelector('[data-c=next]').focus({ preventScroll: true });
  }
  tip.addEventListener('click', (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c === 'skip') coach(99); if (c === 'next') coach(coachI + 1); });
  addEventListener('resize', () => { if (!tip.hidden) coach(coachI); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !tip.hidden) { e.stopImmediatePropagation(); coach(99); } }, true);
  const maybeCoach = () => { if (get('pw-coach') || coachI >= 0 || getState().choosing) return; coachI = 0; onCoach?.(true); update(); setTimeout(() => coach(0), 700); };

  // ---------- ④ 卡住太久的小提醒 ----------
  let idle = 0;
  const poke = () => { idle = 0; document.querySelectorAll('.is-nudge').forEach((x) => x.classList.remove('is-nudge')); };
  ['pointerdown', 'keydown', 'wheel'].forEach((ev) => addEventListener(ev, poke, { passive: true }));
  setInterval(() => {
    const s = getState();
    if (document.hidden || s.choosing || s.quizOpen || !tip.hidden) return;
    const hero = $('#hero').getBoundingClientRect(); if (hero.bottom < innerHeight * 0.5) return;
    idle += 1;
    if (idle === 20) {
      const stamp = $('.pop__stamp');
      if (stamp && !stamp.hidden && !stamp.disabled && !$('#pop').hidden) stamp.classList.add('is-nudge');
      else if (!card.hidden) card.classList.add('is-nudge');
    }
  }, 1000);

  return { update, maybeCoach, markGrade, restartCoach: () => { set('pw-coach', ''); coachI = -1; maybeCoach(); } };
}
