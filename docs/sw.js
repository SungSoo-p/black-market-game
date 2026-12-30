// BLACK MARKET: 괴물의 비밀
// 설치한 앱을 인터넷 없이도 켤 수 있게 하는 서비스 워커. 게임은 HTML 한 파일이라 그것만 맡고, 나머지(소리 모음 페이지, 배지 그림)는 브라우저에 맡긴다.
// 늘 새 버전을 먼저 받는다. 저장해 둔 것은 인터넷이 없거나 WAIT 안에 답이 없을 때만 쓴다. 그래서 배포하면 다음에 켤 때 바로 새 버전이 나온다.
const CACHE = 'black-market', WAIT = 4000, HOME = new URL('./', self.location).href;

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.add(HOME))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate' && (u.origin + u.pathname).replace(/index\.html$/, '') === HOME) e.respondWith(openGame(e));
});

async function openGame(e) {
  const cache = await caches.open(CACHE), old = await cache.match(HOME), fresh = fetch(e.request);
  e.waitUntil(fresh.then((r) => r.ok && cache.put(HOME, r.clone())).catch(() => { /* 인터넷이 없다 */ }));   // 늦게 온 새 버전도 다음을 위해 받아 둔다
  if (!old) return fresh;
  return Promise.race([fresh.then((r) => (r.ok ? r : old), () => old), new Promise((ok) => setTimeout(ok, WAIT, old))]);
}
