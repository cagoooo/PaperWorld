// 走讀魚鄉 Service Worker
// BUILD_VERSION 由 scripts/bump-version.ps1 自動更新；每次改版 sw.js 內容就會不同，瀏覽器才會偵測到新版。
const BUILD_VERSION = "1.2.0";
const CACHE_PREFIX = 'paperworld-';            // cagoooo.github.io 底下各工具共用網域，只動自己前綴的快取
const CACHE_NAME = CACHE_PREFIX + BUILD_VERSION;

self.addEventListener('install', () => {
  // 不自動 skipWaiting：等使用者在提示視窗按「立刻更新」，才不會打斷正在走讀的人
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'GET_VERSION') event.ports[0] && event.ports[0].postMessage({ version: BUILD_VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // CDN（three.js、字型、地圖圖磚）交給瀏覽器自己處理
  if (url.pathname.endsWith('/version.json')) return;         // 版本檔永遠走網路
  if (url.pathname.endsWith('.mp3')) return;                  // 音樂檔用瀏覽器內建快取（支援分段讀取）

  // 網頁與程式：先問伺服器（沒變只回 304，很快），沒網路才用快取 → 永遠不會用到舊程式
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      return (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true })) || Response.error();
    }
  })());
});
