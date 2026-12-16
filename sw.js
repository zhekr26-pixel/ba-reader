/* BA 리더 웹 앱용 서비스 워커
   - 앱 화면(index.html 등): 네트워크 우선, 끊기면 저장본
   - static.atlasacademy.io, fonts.gstatic.com: 저장본 우선 (대본·그림·소리·영상)
   - api.atlasacademy.io, fonts.googleapis.com: 네트워크 우선, 끊기면 저장본 */
const SHELL = 'bashell-v8';
const ATLAS = 'ba-assets';
const SHELL_FILES = ['./', './index.html', './spine-webgl.min.js', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];
const CACHE_FIRST = new Set(['yuuka.cdn.diyigemt.com', 'fonts.gstatic.com']);
const NET_FIRST = new Set(['raw.githubusercontent.com', 'fonts.googleapis.com']);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bashell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
      e.respondWith(
        fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).then(r => {
          if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put('./index.html', copy)); }
          return r;
        }).catch(() => caches.match('./index.html'))
      );
    } else {
      // sw.js·manifest·아이콘도 HTTP 캐시를 건너뛰고 확인, 끊기면 저장본
      e.respondWith(fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).catch(() => caches.match(req, { ignoreSearch: true })));
    }
    return;
  }

  // 부분 요청(Range)은 그대로 통과 — 소리·영상은 페이지가 통째로 받아 재생함
  if (req.headers.has('range')) return;
  // 100MB짜리 대본 원본 파일은 저장하지 않음 (필요한 부분만 앱이 따로 저장)
  if (url.pathname.includes('ScenarioScriptExcelTable')) return;
  if (CACHE_FIRST.has(url.hostname)) e.respondWith(cacheFirst(req));
  else if (NET_FIRST.has(url.hostname)) e.respondWith(networkFirst(req));
});

// 그림처럼 no-cors로 오는 요청도 CORS로 다시 받아서, 저장 가능한 응답으로 만든다
async function getCors(req) {
  try {
    return await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  } catch (err) {
    if (req.mode === 'no-cors') return fetch(req);
    throw err;
  }
}

async function store(url, res) {
  if (!res.ok || res.type === 'opaque') return;
  try { const c = await caches.open(ATLAS); await c.put(url, res); } catch (e) { /* 공간 부족 등 */ }
}

async function cacheFirst(req) {
  const c = await caches.open(ATLAS);
  const hit = await c.match(req.url);
  if (hit) return hit;
  const res = await getCors(req);
  store(req.url, res.clone());
  return res;
}

async function networkFirst(req) {
  try {
    const res = await getCors(req);
    store(req.url, res.clone());
    return res;
  } catch (e) {
    const c = await caches.open(ATLAS);
    const hit = await c.match(req.url);
    return hit || new Response('', { status: 504, statusText: 'Offline' });
  }
}
