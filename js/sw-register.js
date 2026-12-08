// Service Worker 註冊＋「有新版本」浮動提示（prompt-to-refresh）
(function () {
  if (!('serviceWorker' in navigator)) return;
  const SCOPE_PATH = new URL('./', location.href).pathname;   // 例：/PaperWorld/
  const isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const APP_VERSION = document.querySelector('meta[name="app-version"]')?.content || '';

  if (isDev) {
    // 本機開發：只解除「自己範圍」的 SW，避免快取干擾除錯
    navigator.serviceWorker.getRegistrations().then((rs) => rs.filter((r) => new URL(r.scope).pathname === SCOPE_PATH).forEach((r) => r.unregister()));
    return;
  }

  let dismissedFor = null, shownFor = null;
  function showToast(worker, ver) {
    const key = ver || 'new';
    if (dismissedFor === key || document.getElementById('sw-toast')) return;
    shownFor = key;
    const t = document.createElement('div');
    t.id = 'sw-toast'; t.setAttribute('role', 'alert');
    t.innerHTML = '<div class="sw-toast__icon">✂️</div><div class="sw-toast__txt"><b>紙雕世界有新版本了！</b><span>按「立刻更新」載入最新的路線與景點，避免看到舊畫面。</span></div>' +
      '<div class="sw-toast__acts"><button class="sw-toast__go">立刻更新</button><button class="sw-toast__later" aria-label="稍後再說">稍後</button></div>';
    document.body.appendChild(t);
    t.querySelector('.sw-toast__later').onclick = () => { dismissedFor = key; t.remove(); };
    t.querySelector('.sw-toast__go').onclick = () => {
      t.querySelector('.sw-toast__go').textContent = '更新中…';
      if (worker) {
        let reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
        worker.postMessage({ type: 'SKIP_WAITING' });
        setTimeout(() => { if (!reloaded) { reloaded = true; location.reload(); } }, 4000);
      } else location.reload();
    };
  }

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    const watch = (w) => w && w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) showToast(w);   // 有舊版在跑＝真的是更新，不是第一次安裝
    });
    if (reg.waiting && navigator.serviceWorker.controller) showToast(reg.waiting);       // 重新整理後仍要記得提示已下載好的新版
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));

    // 備援：定期看 version.json；版本不同就叫瀏覽器去抓新的 sw.js（抓到後由上面的流程提示）
    let busy = false;
    async function check() {
      if (busy || document.visibilityState !== 'visible') return; busy = true;
      try {
        const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
        const d = await r.json();
        if (d.version && APP_VERSION && d.version !== APP_VERSION) {
          await reg.update();
          if (reg.waiting) showToast(reg.waiting, d.version);
        }
      } catch (e) { /* 離線時略過 */ }
      busy = false;
    }
    setTimeout(check, 5000);
    setInterval(check, 3 * 60 * 1000);
    addEventListener('focus', check);
    addEventListener('online', check);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  }).catch((e) => console.warn('[SW] 註冊失敗：', e));
})();
