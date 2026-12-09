if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
import { SPOTS, ROUTES, FACES, EEC_COURSES, SCHOOL, FISH, FISH_STORY, XIAN, fishNarration, xianNarration } from './data.js';
import { fishCanvas } from './paperart.js';
import { initQuiz } from './quiz.js';
import { initGuide, myGrade, bandOfGrade } from './guide.js';
import { zhuyin } from './zhuyin.js';
import { createWorld } from './world.js';
import { sfx, narrator, passport, renderPassport } from './extras.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const routesOf = (id) => ROUTES.filter((r) => r.stops.includes(id));
const gmapSearch = (s) => `https://www.google.com/maps/search/?api=1&query=${s.approx ? encodeURIComponent(s.name + ' 龍潭') : `${s.lat},${s.lng}`}`;
const gmapEmbed = (s) => `https://maps.google.com/maps?q=${s.lat},${s.lng}&z=17&hl=zh-TW&output=embed`;
const gmapDir = (s) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=walking`;
const gmapPano = (s) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat},${s.lng}`;
const routeDir = (r) => {
  const pts = r.stops.map((id) => `${SPOTS[id].lat},${SPOTS[id].lng}`);
  const mode = r.bus ? 'driving' : 'walking';
  return `https://www.google.com/maps/dir/?api=1&origin=${SCHOOL.lat},${SCHOOL.lng}&destination=${pts.at(-1)}&waypoints=${encodeURIComponent(pts.slice(0, -1).join('|'))}&travelmode=${mode}`;
};

// ---------- 說明卡 ----------
const pop = $('#pop');
function showPop(id, extra = '') {
  const s = SPOTS[id]; if (!s) return;
  const rs = routesOf(id), color = rs[0] ? FACES[rs[0].face].color : '#c8463a';
  pop.style.setProperty('--c', color);
  $('.pop__kick', pop).textContent = extra || (rs.length ? rs.map((r) => `${r.grade}・${r.mode}`).join('　') : '走讀出發點');
  $('.pop__name', pop).textContent = s.name;
  $('.pop__desc', pop).textContent = s.desc;
  $('.pop__quest span', pop).textContent = s.quest;
  $('.btn--map', pop).href = gmapSearch(s);
  $('.pop__note', pop).textContent = s.approx ? '📌 此景點為約略位置；說明文字供教學參考，請以現場解說為準。' : '說明文字供教學參考，請以現場解說牌為準。';
  pop.hidden = false; pop.style.animation = 'none'; void pop.offsetWidth; pop.style.animation = '';
  pop.dataset.spot = id; pop.dataset.auto = ''; popSay = { id, text: narration(id) };
  pop.classList.remove('pop--fish'); $('.btn--map', pop).hidden = false; $('.btn--more', pop).hidden = false; $('.pop__fishimg', pop)?.remove();
  setStampBtn(id);
  $('.btn--say', pop).hidden = !narrator.supported;
  paintPop();
}
let popSay = null;
// 點到水裡跳的魚、活魚街的魚旗 → 魚鄉小百科卡
const fishImg = {};
const fishSrc = (k) => (fishImg[k] ||= fishCanvas(FISH[k].kind).toDataURL());
function showFishPop(k) {
  const f = FISH[k]; if (!f) return;
  narrator.stop();
  pop.style.setProperty('--c', '#2f7fa6');
  $('.pop__kick', pop).textContent = '🐟 魚鄉小百科｜石門水庫的魚';
  $('.pop__name', pop).textContent = f.name;
  $('.pop__desc', pop).textContent = `${f.food}，${f.job}${f.fact}`;
  $('.pop__quest span', pop).textContent = k === 'dt' ? '想一想：如果水庫裡沒有吃藻類的魚，水會變成什麼樣子？' : k === 'cy' ? '想一想：水草太多或太少，對水庫各有什麼影響？' : '想一想：為什麼放流時要放好幾種吃不同東西的魚？';
  $('.pop__note', pop).textContent = '資料來源：桃園市政府農業局說明（石門水庫魚苗放流活動報導）。';
  $('.pop__fishimg', pop)?.remove();
  $('.pop__name', pop).insertAdjacentHTML('beforebegin', `<img class="pop__fishimg" src="${fishSrc(k)}" alt="紙雕${f.name}" width="200" height="100">`);
  pop.classList.add('pop--fish'); $('.pop__stamp', pop).hidden = true; $('.btn--map', pop).hidden = true; $('.btn--more', pop).hidden = true;
  pop.hidden = false; pop.style.animation = 'none'; void pop.offsetWidth; pop.style.animation = '';
  pop.dataset.spot = ''; pop.dataset.auto = ''; popSay = { id: `fish-${k}`, text: fishNarration(k) };
  $('.btn--say', pop).hidden = !narrator.supported;
  paintPop();
}
// 注音：一、二年級預設打開，說明卡右上角可以切換
const popZyOn = () => zhuyin.isOn(myGrade() > 0 && myGrade() <= 2);
function paintPop() {
  const on = popZyOn(), b = $('.pop__zy', pop);
  b.setAttribute('aria-pressed', on); b.classList.toggle('is-on', on);
  ['.pop__kick', '.pop__name', '.pop__desc', '.pop__quest span'].forEach((s) => zhuyin.paint($(s, pop), on));
}
$('.pop__zy', pop).onclick = () => { zhuyin.set(!popZyOn()); paintPop(); syncInset(); };
const narration = (id) => { const s = SPOTS[id]; return `${s.name}。${s.desc}${/[。！？]$/.test(s.desc) ? '' : '。'}走讀任務：${s.quest}`; };
function setStampBtn(id) {
  const b = $('.pop__stamp', pop), done = passport.has(id), inRoute = routesOf(id).length > 0;
  b.hidden = !inRoute; b.disabled = done; b.classList.toggle('is-done', done);
  b.textContent = done ? '🏮 已經蓋過章了' : '✅ 我完成任務了，蓋章！';
}
$('.pop__stamp', pop).onclick = (e) => {
  const id = pop.dataset.spot; if (!id || !passport.stamp(id)) return;
  sfx.play('stamp'); setStampBtn(id); updatePassCount(); quiz.onStamp();
  const s = document.createElement('div'); s.className = 'stamp-fly'; s.textContent = SPOTS[id].name.slice(0, 4);
  const r = e.currentTarget.getBoundingClientRect(); s.style.left = `${r.left + r.width / 2}px`; s.style.top = `${r.top}px`;
  document.body.append(s); setTimeout(() => s.remove(), 1400);
};
$('.btn--say', pop).onclick = (e) => { if (e.currentTarget.classList.contains('is-on')) { narrator.stop(); return; } if (!popSay) return; if (!narrator.on) { narrator.on = true; voiceLabel(); } narrator.speak(popSay.text, popSay.id); };
$('.pop__x', pop).onclick = () => { pop.hidden = true; narrator.stop(); };
function syncInset() {
  if (!world) return;
  const w = innerWidth, dk = dock.hidden ? 0 : dock.offsetHeight;
  if (pop.hidden) return world.setInset(0, dk * 0.42);   // 下方有進度列時，主角往上挪一點
  if (w > 900) world.setInset(Math.min(210, w * 0.16), 0);
  else world.setInset(0, Math.min(190, pop.offsetHeight * 0.5));
}
new MutationObserver(syncInset).observe(pop, { attributes: true, attributeFilter: ['hidden'] });
addEventListener('resize', syncInset);
$('.btn--more', pop).onclick = () => { selectMapSpot(pop.dataset.spot, true); };

// ---------- 路線選單與下方進度列 ----------
const nav = $('.routes'), dock = $('#dock');
ROUTES.forEach((r) => {
  const b = document.createElement('button');
  b.className = 'chip'; b.dataset.route = r.id; b.style.setProperty('--c', r.color);
  b.innerHTML = `<b>${r.short}</b>${r.mode}・${esc(r.title)}`;
  nav.append(b);
});
let world;
nav.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) chooseRoute(b.dataset.route); });

function chooseRoute(id, scroll = false) {
  nav.querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-on', c.dataset.route === (id || '')));
  const on = nav.querySelector('.chip.is-on'); if (on) nav.scrollTo({ left: on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' });
  const r = ROUTES.find((x) => x.id === id);
  document.body.classList.toggle('routing', !!r);
  pop.hidden = true; hideFinish(); closeChooser(); narrator.stop(); sfx.play('page'); pageTurn();
  statusEl.hidden = !r; if (r) statusEl.style.setProperty('--c', r.color);
  if (scroll) document.getElementById('hero').scrollIntoView({ behavior: 'smooth' });
  if (!r) { dock.hidden = true; document.body.dataset.free = '1'; world?.setRoute(null); syncInset(); return; }
  delete document.body.dataset.free;
  dock.hidden = false; dock.style.setProperty('--c', r.color);
  $('.dock__title', dock).textContent = `${r.grade}　${r.mode}－${r.title}`;
  $('.dock__face', dock).textContent = `${FACES[r.face].icon} ${FACES[r.face].name}${r.bus ? '・搭車前往' : '・從學校走路出發'}`;
  const st = $('.dock__stops', dock); st.innerHTML = '';
  r.stops.forEach((sid, i) => {
    const b = document.createElement('button'); b.className = 'stop'; b.style.left = `${((i + 1) / (r.stops.length + 0.4)) * 100}%`;
    b.innerHTML = `<i>${i + 1}</i><span>${esc(SPOTS[sid].name)}</span>`; b.title = SPOTS[sid].name;
    b.onclick = () => { world.pause(); world.goStop(i); };
    st.append(b);
  });
  world?.setRoute(id);
  resetView(); lastStatus = ''; requestAnimationFrame(syncInset);
  setPlayLabel(true);
}
// 換路線：畫面像翻過一頁紙（「減少動態」時不翻）
let turnedOnce = false;
function pageTurn() {
  const el = document.getElementById('pageTurn');
  if (!el || !turnedOnce) { turnedOnce = true; return; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
function setPlayLabel(p) { $('[data-act=play]', dock).textContent = p ? '⏸ 暫停' : '▶ 自動走讀'; }
dock.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act; if (!a || !world) return;
  if (a === 'play') setPlayLabel(world.toggle());
  if (a === 'next') { world.next(); setPlayLabel(false); }
  if (a === 'prev') { world.prev(); setPlayLabel(false); }
  if (a === 'view') { const b = e.target.closest('[data-act]'); if (b.dataset.mode === 'ov') { world.followMe(); b.dataset.mode = ''; b.textContent = '🔭 俯瞰'; } else { world.overview(); setPlayLabel(false); b.dataset.mode = 'ov'; b.textContent = '🚶 跟著走'; } }
});
const resetView = () => { const b = $('[data-act=view]', dock); b.dataset.mode = ''; b.textContent = '🔭 俯瞰'; };

// ---------- 開場選單（像翻開繪本的目錄） ----------
const chooser = $('#chooser');
$('#chooserGrid').innerHTML = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'].map((id) => {
  const r = ROUTES.find((x) => x.id === id), f = FACES[r.face];
  return `<button class="cc" data-route="${r.id}" style="--c:${r.color}">
    <span class="cc__no">${r.short}</span>
    <span class="cc__grade">${r.grade}・${r.mode}　<em>${f.icon} ${f.name}</em></span>
    <b class="cc__title">${esc(r.title)}</b>
    <span class="cc__stops">${r.bus ? '🚌 搭車' : '🚶 走路'}・${r.stops.length} 站：${r.stops.slice(0, 3).map((s) => esc(SPOTS[s].name)).join('、')}${r.stops.length > 3 ? '…' : ''}</span>
  </button>`;
}).join('');
$('#chooserGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-route]'); if (b) { music.kick(); chooseRoute(b.dataset.route); } });
$('#howBtn').onclick = () => { music.kick(); if (!world?.route && !document.body.dataset.free) chooseRoute(''); closeChooser(); guide.restartCoach(); };
$('#freeBtn').onclick = () => { music.kick(); chooseRoute(''); closeChooser(); };
$('#toCourses').onclick = () => closeChooser();
function openChooser() {
  world?.pause(); setPlayLabel(false); pop.hidden = true; hideFinish(); narrator.stop(); closePassport();
  if (world) sfx.play('page');
  chooser.hidden = false; document.body.classList.add('choosing');
  requestAnimationFrame(() => chooser.querySelector('.cc')?.focus({ preventScroll: true }));
}
function closeChooser() { chooser.hidden = true; document.body.classList.remove('choosing'); }
$('#menuBtn').onclick = () => { if (chooser.hidden) openChooser(); else if (world?.route || document.body.dataset.free) closeChooser(); };

// ---------- 背景音樂（第一次點畫面才開始播，瀏覽器規定） ----------
const music = (() => {
  const a = $('#bgm'), btn = $('#musicBtn'), TARGET = 0.42;
  let on = localStorage.getItem('pw-music') !== 'off', fadeId = 0;
  let ducked = false;
  const label = () => { $('.tx', btn).textContent = on ? '音樂開' : '音樂關'; btn.setAttribute('aria-pressed', on); btn.classList.toggle('is-off', !on); };
  function fade(to, ms, done) {
    cancelAnimationFrame(fadeId); const from = a.volume, t0 = performance.now();
    const step = (now) => { const k = Math.max(0, Math.min(1, (now - t0) / ms)); a.volume = from + (to - from) * k; if (k < 1) fadeId = requestAnimationFrame(step); else done?.(); };
    fadeId = requestAnimationFrame(step);
  }
  const vol = () => (ducked ? TARGET * 0.3 : TARGET);
  function play() { if (!on) return; if (a.paused) { a.volume = 0; a.play().then(() => fade(vol(), 1800)).catch(() => {}); } else fade(vol(), 600); }
  function stop() { fade(0, 500, () => a.pause()); }
  btn.onclick = () => { on = !on; localStorage.setItem('pw-music', on ? 'on' : 'off'); label(); on ? play() : stop(); };
  label();
  const first = () => { play(); removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); };
  addEventListener('pointerdown', first, true); addEventListener('keydown', first, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!a.paused) a.pause(); } else if (on && a.dataset.started) play(); });
  a.addEventListener('playing', () => { a.dataset.started = '1'; });
  return { kick: play, duck(v) { ducked = v; if (on && !a.paused) fade(vol(), 500); } };
})();

// ---------- 語音導覽：念介紹時，音樂變小聲、小人等念完再走 ----------
const voiceBtn = $('#voiceBtn');
function voiceLabel() { const on = narrator.on; $('.tx', voiceBtn).textContent = narrator.supported ? (on ? '導覽開' : '導覽關') : '無語音'; voiceBtn.setAttribute('aria-pressed', on); voiceBtn.classList.toggle('is-off', !on); }
voiceLabel();
if (!narrator.supported) voiceBtn.disabled = true;
voiceBtn.onclick = () => { narrator.on = !narrator.on; voiceLabel(); if (narrator.on && !pop.hidden && pop.dataset.spot) narrator.speak(narration(pop.dataset.spot), pop.dataset.spot); };
let holdTimer = 0;
// 念的時候「念給我聽」變成「停止朗讀」，再按一次就停
const sayBtn = $('.btn--say', pop);
function sayState(on) {
  sayBtn.classList.toggle('is-on', on); sayBtn.setAttribute('aria-pressed', on);
  $('.ic', sayBtn).textContent = on ? '⏹' : '🔊'; $('.lb', sayBtn).textContent = on ? '停止朗讀' : '念給我聽';
  sayBtn.setAttribute('aria-label', on ? '停止朗讀' : '用語音念出介紹');
}
narrator.onStart(() => { sayState(true); music.duck(true); world?.hold(true); clearTimeout(holdTimer); holdTimer = setTimeout(() => world?.hold(false), 45000); });
narrator.onEnd(() => { sayState(false); music.duck(false); world?.hold(false); clearTimeout(holdTimer); });

// ---------- 集章護照 ----------
const ppEl = $('#passport'), ppName = $('#ppName');
try { ppName.value = localStorage.getItem('pw-name') || ''; } catch { /* 無痕模式 */ }
ppName.addEventListener('input', () => { try { localStorage.setItem('pw-name', ppName.value); } catch { /* 無痕模式 */ } });
function updatePassCount() {
  const n = Object.keys(passport.all()).length, el = $('.tool__n', $('#passBtn'));
  el.hidden = !n; el.textContent = n;
}
function openPassport() {
  renderPassport(ppEl, world?.route?.id); ppEl.hidden = false; document.body.classList.add('pp-open'); sfx.play('page');
  $('.pp__x', ppEl).focus({ preventScroll: true });
}
function closePassport() { ppEl.hidden = true; document.body.classList.remove('pp-open'); }
$('#passBtn').onclick = () => (ppEl.hidden ? openPassport() : closePassport());
$('.pp__x', ppEl).onclick = closePassport;
ppEl.addEventListener('click', (e) => { if (e.target === ppEl) closePassport(); });
$('#ppPrint').onclick = () => print();
$('#ppClear').onclick = () => { if (confirm('確定要清除這台裝置上的所有走讀印章嗎？清除後無法復原。')) { passport.clear(); renderPassport(ppEl, world?.route?.id); updatePassCount(); if (!pop.hidden) setStampBtn(pop.dataset.spot); } };
updatePassCount();

// ---------- 狀態卡：下一站、再走幾步 ----------
const statusEl = $('#status');
let lastStatus = '';
function onStatus(st) {
  let icon = '🚶', k = '', v = '';
  if (st.done) { icon = '🎉'; k = '走讀完成'; v = st.route.title; }
  else if (st.at) { icon = '📍'; k = '抵達'; v = SPOTS[st.at].name; }
  else if (st.next) {
    const name = SPOTS[st.next].name;
    if (st.bus) { icon = '🚌'; k = `搭車前往第 ${st.idx + 1} 站`; v = `${name}　約 ${(st.meters / 1000).toFixed(1)} 公里`; }
    else { k = `下一站（第 ${st.idx + 1} 站）`; v = `${name}　再走 ${st.steps.toLocaleString()} 步`; }
    if (!st.playing) icon = '⏸';
  } else return;
  if (!st.at && st.playing && innerWidth < 900 && pop.dataset.auto === '1' && !pop.hidden) { pop.hidden = true; pop.dataset.auto = ''; }
  const key = icon + k + v; if (key === lastStatus) return; lastStatus = key;
  $('.status__icon', statusEl).textContent = icon; $('.status__k', statusEl).textContent = k; $('.status__v', statusEl).textContent = v;
}

// ---------- 走完：結語卡 ----------
const finish = $('#finish');
let finTimer = 0;
function onFinish(r) {
  setPlayLabel(false);
  setTimeout(() => {
    if (world.route !== r) return;
    pop.hidden = true;
    finish.style.setProperty('--c', r.color);
    $('#finishTitle').textContent = `恭喜走完〈${r.title}〉！`;
    $('.finish__txt', finish).textContent = `${r.grade}${r.mode}：從石門國小出發，一共走訪 ${r.stops.length} 個地方——${r.stops.map((s) => SPOTS[s].name).join('、')}。`;
    $('.finish__task', finish).textContent = `✏️ 回到教室的任務：${r.task}`;
    const got = passport.countFor(r);
    $('[data-fin=pass]', finish).textContent = `📒 我的護照（這條路線 ${got}/${r.stops.length} 章）`;
    sfx.play('arrive');
    finish.hidden = false; document.body.classList.add('finishing');
    let n = 15; const cnt = $('.finish__count', finish);
    const tickN = () => { cnt.textContent = `${n} 秒後回到路線選單（點一下畫面就不會自動回去）`; if (n-- <= 0) { hideFinish(); openChooser(); } };
    clearInterval(finTimer); tickN(); finTimer = setInterval(tickN, 1000);
  }, 1200);
}
function hideFinish() { clearInterval(finTimer); finish.hidden = true; document.body.classList.remove('finishing'); }
finish.addEventListener('pointerdown', () => { clearInterval(finTimer); $('.finish__count', finish).textContent = ''; });
finish.addEventListener('click', (e) => {
  const a = e.target.closest('[data-fin]')?.dataset.fin; if (!a) return;
  if (a === 'again') { const id = world.route?.id; hideFinish(); chooseRoute(id); }
  if (a === 'menu') { hideFinish(); openChooser(); }
  if (a === 'down') hideFinish();
  if (a === 'pass') { hideFinish(); openPassport(); }
});
function onProgress(p) {
  if (!p) return;
  const r = p.route, n = r.stops.length;
  $('.dock__fill', dock).style.width = `${Math.min(100, p.frac * 100 * (n / (n + 0.4)) + (p.frac < 1 ? 0 : 0))}%`;
  dock.querySelectorAll('.stop').forEach((b, i) => { b.classList.toggle('seen', i <= p.stopIdx); b.classList.toggle('cur', i === p.stopIdx); });
  if (p.playing === false && p.frac >= 0.999) setPlayLabel(false);
}

// 鍵盤：← → 換站、空白鍵暫停
addEventListener('keydown', (e) => {
  if (e.target.closest('input,textarea')) return;
  const r = document.getElementById('hero').getBoundingClientRect(); if (r.bottom < 100) return;
  if (e.key === 'Escape') { if (!ppEl.hidden) closePassport(); else if (!pop.hidden) pop.hidden = true; else if (!finish.hidden) { hideFinish(); openChooser(); } else if (chooser.hidden) openChooser(); else if (world?.route || document.body.dataset.free) closeChooser(); return; }
  if (!world?.route || !chooser.hidden) return;
  if (e.key === 'ArrowRight') { world.next(); setPlayLabel(false); e.preventDefault(); }
  if (e.key === 'ArrowLeft') { world.prev(); setPlayLabel(false); e.preventDefault(); }
  if (e.key === ' ') { setPlayLabel(world.toggle()); e.preventDefault(); }
});

// ---------- 面向與路線卡 ----------
$('#faces').innerHTML = Object.values(FACES).map((f) => `<div class="face paper" style="--c:${f.color}"><h3><span>${f.icon}</span>${f.name}</h3><p>${f.desc}</p></div>`).join('');
const order = ['g1', 'g2', 'g3', 'g5', 'g4', 'g6'];
$('#routecards').innerHTML = order.map((id) => {
  const r = ROUTES.find((x) => x.id === id), f = FACES[r.face];
  return `<article class="rc paper" style="--c:${r.color}">
    <div class="rc__top"><div class="rc__grade">${f.icon} ${f.name}｜${r.grade}</div><h3 class="rc__title"><small>${r.mode}</small>${esc(r.title)}</h3></div>
    <div class="rc__body">
      <div class="rc__chain"><span>🏫 學校</span>${r.stops.map((s) => `<em>→</em><span>${esc(SPOTS[s].name)}</span>`).join('')}</div>
      <div class="rc__tags">${r.features.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
      <dl>
        <dt>閱讀文本</dt><dd>${r.texts}</dd>
        <dt>教學活動</dt><dd>${r.method}</dd>
        <dt>閱讀策略</dt><dd>${r.strategy.join('、')}</dd>
        <dt>外部資源</dt><dd>${r.resource}</dd>
        <dt>表現任務</dt><dd>${r.task}</dd>
        <dt>成果檢核</dt><dd>${r.check}</dd>
      </dl>
      <div class="rc__acts">
        <button class="btn btn--go" data-go="${r.id}">✂️ 在紙雕世界走一次</button>
        <button class="btn" data-map="${r.id}">🗺️ 看地圖</button>
        <a class="btn" href="${routeDir(r)}" target="_blank" rel="noopener">🧭 Google 路線</a>
      </div>
    </div></article>`;
}).join('') + '';
$('#routecards').insertAdjacentHTML('afterend', `<div class="eec paper"><h3>💧 五年級：石門水庫環境教育館四套課程（依班級分組）</h3><div class="eec__grid">${EEC_COURSES.map((c) => `<div><b>${c.name}</b><p>${c.text}</p></div>`).join('')}</div></div>`);
// ---------- 魚鄉小百科 ----------
{
  const fs = $('#fishsec');
  if (fs) {
    $('.xian__themes', fs).innerHTML = XIAN.themes.map(([w, name, how]) => `<li><b>${w}</b><span>${name}</span><small>${how}</small></li>`).join('');
    $('.xian__walks', fs).innerHTML = XIAN.walks.map((t) => `<li>${t}</li>`).join('');
    $('.fishcards', fs).innerHTML = Object.entries(FISH).map(([k, f]) => `<article class="fishcard paper" style="--c:${f.color}">
      <img src="${fishSrc(k)}" alt="紙雕${f.name}" width="200" height="100" loading="lazy">
      <h3>${f.name}</h3><p class="fishcard__food">🍽️ ${f.food}</p><p>${f.job}</p><p class="fishcard__fact">${f.fact}</p>
      <button class="btn btn--say fishcard__say" type="button" data-say="fish-${k}"><span class="ic" aria-hidden="true">🔊</span><span class="lb">念給我聽</span></button></article>`).join('');
    $('.fishflow', fs).innerHTML = FISH_STORY.map((s, i) => `<li><span class="fishflow__ic" aria-hidden="true">${s.icon}</span><b>${i + 1}. ${s.t}</b><p>${s.d}</p></li>`).join('');
    const texts = { xian: xianNarration(), ...Object.fromEntries(Object.keys(FISH).map((k) => [`fish-${k}`, fishNarration(k)])) };
    fs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-say]'); if (!b) return;
      if (b.classList.contains('is-on')) { narrator.stop(); return; }
      if (!narrator.on) { narrator.on = true; voiceLabel(); }
      fs.querySelectorAll('[data-say].is-on').forEach((x) => x.classList.remove('is-on'));
      b.classList.add('is-on'); narrator.speak(texts[b.dataset.say], b.dataset.say);
    });
    narrator.onEnd(() => fs.querySelectorAll('[data-say].is-on').forEach((x) => x.classList.remove('is-on')));
    if (!narrator.supported) fs.querySelectorAll('[data-say]').forEach((b) => (b.hidden = true));
  }
}
$('#routecards').addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]'), mp = e.target.closest('[data-map]');
  if (go) chooseRoute(go.dataset.go, true);
  if (mp) { setMapFilter(mp.dataset.map); document.getElementById('map-sec').scrollIntoView({ behavior: 'smooth' }); }
});

// ---------- Leaflet 地圖 ----------
let map, markers = {}, lines = {}, mapFilter = '';
function initMap() {
  if (!window.L) { $('#map').innerHTML = '<p style="padding:20px">地圖載入失敗，請檢查網路連線。</p>'; return; }
  map = L.map('map', { scrollWheelZoom: false, zoomControl: true }).setView([24.830, 121.244], 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者' }).addTo(map);
  map.on('focus', () => map.scrollWheelZoom.enable()); map.on('blur', () => map.scrollWheelZoom.disable());
  ROUTES.forEach((r) => {
    const pts = [[SCHOOL.lat, SCHOOL.lng], ...r.stops.map((id) => [SPOTS[id].lat, SPOTS[id].lng])];
    lines[r.id] = L.polyline(pts, { color: r.color, weight: 5, opacity: 0.85, dashArray: r.bus ? '2 10' : '10 8', lineCap: 'round' }).addTo(map)
      .bindTooltip(`${r.grade}・${r.title}`, { sticky: true });
  });
  Object.entries(SPOTS).forEach(([id, s]) => {
    const rs = routesOf(id), c = id === 'school' ? '#c8463a' : FACES[rs[0].face].color;
    const icon = L.divIcon({ className: '', html: `<div class="pin ${id === 'school' ? 'pin--school' : ''}" style="--c:${c}"><b>${id === 'school' ? '🏫' : rs.map((r) => r.short).join('')}</b></div>`, iconSize: [34, 34], iconAnchor: [17, 34] });
    markers[id] = L.marker([s.lat, s.lng], { icon, title: s.name, riseOnHover: true }).addTo(map).on('click', () => selectMapSpot(id));
  });
  renderList();
}
function setMapFilter(id) {
  mapFilter = id || '';
  $('#mapfilter').querySelectorAll('.chip').forEach((c) => c.classList.toggle('is-on', c.dataset.f === mapFilter));
  if (!map) return;
  const vis = new Set(mapFilter ? ['school', ...ROUTES.find((r) => r.id === mapFilter).stops] : Object.keys(SPOTS));
  Object.entries(markers).forEach(([id, m]) => (vis.has(id) ? m.addTo(map) : m.remove()));
  Object.entries(lines).forEach(([rid, l]) => (!mapFilter || rid === mapFilter ? l.addTo(map) : l.remove()));
  map.fitBounds(L.latLngBounds([...vis].map((id) => [SPOTS[id].lat, SPOTS[id].lng])).pad(0.15));
  $('#spotdetail').hidden = true; $('#spotlist').hidden = false;
  renderList();
}
$('#mapfilter').innerHTML = `<button class="chip is-on" data-f="">全部景點</button>` + ROUTES.map((r) => `<button class="chip" data-f="${r.id}" style="--c:${r.color}"><b>${r.short}</b>${r.title}</button>`).join('');
$('#mapfilter').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) setMapFilter(b.dataset.f); });

function renderList() {
  const groups = mapFilter ? ROUTES.filter((r) => r.id === mapFilter) : ROUTES;
  $('#spotlist').innerHTML = `<button class="sl__item" data-id="school" style="--c:#c8463a"><i>🏫</i><span>石門國小<br><small>所有路線的出發點</small></span></button>` +
    groups.map((r) => `<div class="sl__grp" style="--c:${r.color}">${r.grade}・${r.mode}－${r.title}</div>` +
      r.stops.map((id, i) => `<button class="sl__item" data-id="${id}" style="--c:${r.color}"><i>${i + 1}</i><span>${esc(SPOTS[id].name)}${SPOTS[id].approx ? ' <span class="approx">約略位置</span>' : ''}</span></button>`).join('')).join('');
}
$('#spotlist').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) selectMapSpot(b.dataset.id); });

function selectMapSpot(id, scroll = false) {
  const s = SPOTS[id]; if (!s) return;
  if (scroll) document.getElementById('map-sec').scrollIntoView({ behavior: 'smooth' });
  const rs = routesOf(id), c = rs[0] ? FACES[rs[0].face].color : '#c8463a';
  const d = $('#spotdetail'); d.style.setProperty('--c', c);
  d.innerHTML = `<button class="back">← 回景點清單</button>
    <h3>${esc(s.name)}</h3>
    <div class="tags">${rs.length ? rs.map((r) => `<span style="background:${r.color}">${r.grade}・${r.mode}</span>`).join('') : '<span>走讀出發點</span>'}${s.approx ? '<span class="approx">約略位置</span>' : ''}</div>
    <p>${esc(s.desc)}</p>
    <p><b>🔍 走讀任務：</b>${esc(s.quest)}</p>
    <iframe loading="lazy" title="${esc(s.name)} Google 地圖" src="${gmapEmbed(s)}" referrerpolicy="no-referrer-when-downgrade"></iframe>
    <div class="acts">
      <a class="btn btn--map" style="--c:${c}" href="${gmapSearch(s)}" target="_blank" rel="noopener">📍 Google 地圖</a>
      <a class="btn" href="${gmapPano(s)}" target="_blank" rel="noopener">👀 街景</a>
      <a class="btn" href="${gmapDir(s)}" target="_blank" rel="noopener">🧭 導航過去</a>
      <button class="btn" data-world="${id}">✂️ 紙雕世界</button>
    </div>`;
  d.hidden = false; $('#spotlist').hidden = true;
  $('.back', d).onclick = () => { d.hidden = true; $('#spotlist').hidden = false; };
  $('[data-world]', d).onclick = () => { document.getElementById('hero').scrollIntoView({ behavior: 'smooth' }); closeChooser(); hideFinish(); world?.focusSpot(id); showPop(id); };
  if (map) { map.flyTo([s.lat, s.lng], 16, { duration: 0.8 }); markers[id]?.addTo(map); }
}

// ---------- 啟動 ----------
(async () => {
  try { await Promise.race([Promise.all(['900 50px "Noto Serif TC"', '900 20px "Noto Sans TC"'].map((f) => document.fonts.load(f, '石門走讀'))), new Promise((r) => setTimeout(r, 3500))]); } catch { /* 字型載入失敗就用系統字 */ }
  try {
    world = createWorld($('#stage'), {
      onSelect: (id) => showPop(id),
      onArrive: (id, i) => {
        showPop(id, `第 ${i + 1} 站｜${world?.route?.grade ?? ''}・${world?.route?.mode ?? ''}`);
        pop.dataset.auto = '1';
        sfx.play('arrive');
        setTimeout(() => { if (pop.dataset.spot === id && !pop.hidden) narrator.speak(narration(id), id); }, 700);
      },
      onProgress, onStatus, onFinish,
      onSound: (k) => sfx.play(k),
      onFish: (k) => showFishPop(k),
      onQuality: (q) => toast(q >= 2 ? '這台裝置跑得比較吃力，已切換成「省電畫質」（關掉陰影）。' : '已自動調低畫質，讓畫面更順。'),
    });
  } catch (err) {
    console.error(err);
    $('#stage').innerHTML = '<p style="position:absolute;inset:auto 0 40% 0;text-align:center;font-weight:700">這台裝置無法顯示 3D 紙雕世界，請往下看課程與地圖。</p>';
  }
  $('#loading').classList.add('done');
  const fromHash = location.hash.match(/^#route-(g\d)$/);
  const siteStamp = new URLSearchParams(location.search).get('stamp');
  if (siteStamp && SPOTS[siteStamp] && routesOf(siteStamp).length) stampOnSite(siteStamp);
  else if (fromHash) chooseRoute(fromHash[1]); else openChooser();
})();
// 掃現場海報的 QR code：直接蓋這一站的章，並打開這站的介紹
function stampOnSite(id) {
  history.replaceState(null, '', location.pathname + location.hash);
  const first = passport.stamp(id);
  updatePassCount(); quiz.onStamp();
  chooseRoute('');
  world?.focusSpot(id);
  setTimeout(() => { showPop(id, first ? '📍 現場蓋章成功！' : '📍 這一站之前已經蓋過章囉'); sfx.play('stamp'); }, 500);
  toast(first ? `🏮 蓋好了！「${SPOTS[id].name}」的章已經在你的走讀護照裡` : `「${SPOTS[id].name}」之前已經蓋過章囉`);
}
initMap();

// 小提示泡泡
function toast(msg) {
  const t = document.createElement('div'); t.className = 'mini-toast paper'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.append(t); setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4800);
}

// ---------- 閱讀闖關 ----------
const goSpot = (id) => {
  document.getElementById('hero').scrollIntoView({ behavior: 'smooth' });
  closeChooser();
  const r = world?.route, i = r ? r.stops.indexOf(id) : -1;
  if (i >= 0) { world.pause(); setPlayLabel(false); world.goStop(i); return; }
  world?.focusSpot(id);
  setTimeout(() => showPop(id), 400);
};
const quiz = initQuiz({
  sfx, narrator, toast,
  onGoStamp: goSpot,
  onProgress: () => { updatePassCount(); if (!pop.hidden && pop.dataset.spot) setStampBtn(pop.dataset.spot); },
  onVisitSpot(id) {
    document.getElementById('hero').scrollIntoView({ behavior: 'smooth' });
    closeChooser();
    world?.focusSpot(id);
    setTimeout(() => showPop(id, '🎯 闖關找證據：讀完說明卡，再按右下「回到闖關題目」'), 400);
  },
});
$('#quizBtn').onclick = () => quiz.open(myGrade() ? bandOfGrade(myGrade()) : undefined);

// ---------- 任務指引 ----------
const guide = initGuide({
  chooseRoute: (id) => { music.kick(); chooseRoute(id); },
  openQuiz: (b) => quiz.open(b),
  focusSpot: goSpot,
  // 教學進行中先讓小人停下來，教完再繼續走（不然說明卡會跳出來蓋住教學）
  onCoach: (on) => { if (!world?.route) return; if (on) { world.pause(); setPlayLabel(false); } else setPlayLabel(world.toggle()); },
  getState: () => {
    const sb = $('.pop__stamp', pop);
    return { choosing: !chooser.hidden, quizOpen: document.body.classList.contains('quiz-open') || !ppEl.hidden, route: world?.route?.id || '', free: !!document.body.dataset.free,
      popSpot: !pop.hidden && pop.dataset.spot, stampable: !pop.hidden && !sb.hidden && !sb.disabled };
  },
});
setInterval(guide.update, 800);
new MutationObserver(() => { guide.update(); if (chooser.hidden) guide.maybeCoach(); }).observe(chooser, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(guide.update).observe(pop, { attributes: true, attributeFilter: ['hidden', 'data-spot'] });
document.querySelectorAll('[data-band]').forEach((b) => (b.onclick = () => quiz.open(b.dataset.band)));
