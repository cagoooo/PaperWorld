// 走讀魚鄉 Service Worker
// BUILD_VERSION 由 scripts/bump-version.ps1 自動更新；每次改版 sw.js 內容就會不同，瀏覽器才會偵測到新版。
const BUILD_VERSION = "1.10.13";
const CACHE_PREFIX = 'paperworld-';            // cagoooo.github.io 底下各工具共用網域，只動自己前綴的快取
const CACHE_NAME = CACHE_PREFIX + BUILD_VERSION;
const FONT_CACHE = CACHE_PREFIX + 'fonts';      // 字型不常變，跨版本共用

// 第一次打開就先存好整套網站：到水庫、老街收訊不好也能用
const PRECACHE = [
  './', './index.html', './css/style.css', './js/main.js', './js/world.js', './js/data.js', './js/paperart.js', './js/quiz.js', './js/quiz-data.js', './js/quiz-text.js', './js/quiz-config.js', './js/guide.js', './vendor/qrcode.js', './js/zhuyin.js', './js/zhuyin-rules.js', './poster.html', './fonts/bpmf-iansui-sub.woff2',
  './js/sw-register.js', './js/extras.js', './js/paperfx.js', './manifest.webmanifest', './favicon.svg', './favicon.ico', './apple-touch-icon.png',
  './icons/icon-192.png', './icons/icon-512.png',
  './vendor/three/three.module.js', './vendor/three/addons/controls/OrbitControls.js',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css',
  './audio/sfx/arrive.mp3', './audio/sfx/page.mp3', './audio/sfx/stamp.mp3', './audio/sfx/fold.mp3', './audio/sfx/flick.mp3', './audio/voice/manifest.json',
];

self.addEventListener('install', (event) => {
  // 不自動 skipWaiting：等使用者在提示視窗按「立刻更新」，才不會打斷正在走讀的人
  event.waitUntil(caches.open(CACHE_NAME).then((cache) =>
    Promise.allSettled(PRECACHE.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.ok && cache.put(u, r))))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== FONT_CACHE).map((k) => caches.delete(k))))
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

  // Google 字型：先用存好的（字型檔不會改）
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.open(FONT_CACHE).then(async (cache) => {
      const hit = await cache.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => Response.error()));
    return;
  }
  if (url.origin !== self.location.origin) return;           // 地圖圖磚、Google 地圖交給瀏覽器
  if (url.pathname.endsWith('/version.json')) return;         // 版本檔永遠走網路
  if (url.pathname.endsWith('/bgm.mp3')) return;              // 背景音樂較大，用瀏覽器內建快取（支援分段讀取）

  // 網頁與程式：先問伺服器（沒變只回 304，很快）；3 秒等不到或沒網路，就用存好的版本
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const fromCache = async () => (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});   // 206 分段回應不能存
      return res;
    });
    net.catch(() => {});
    const slow = new Promise((r) => setTimeout(r, 3000, 'slow'));
    try {
      const first = await Promise.race([net, slow]);
      if (first !== 'slow') return first;
      return (await fromCache()) || (await net);
    } catch (err) {
      return (await fromCache()) || Response.error();
    }
  })());
});
