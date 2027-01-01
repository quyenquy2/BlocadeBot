// ============================================================================
//  sw.js — Service worker cho Blocade web (PWA, offline-first)
//
//  Đặt ở GỐC repo để scope bao phủ cả web/ và src/ (GitHub Pages không gửi
//  header Service-Worker-Allowed nên sw không thể đặt trong web/ để kiểm soát
//  thư mục src/ bên ngoài scope của nó).
//
//  Chiến lược: stale-while-revalidate — trả cache ngay (mở ngay cả khi offline),
//  đồng thời cập nhật cache từ mạng ở nền.
// ============================================================================

const CACHE = 'blocade-v3';
const SHELL = [
  './',
  './web/',
  './web/index.html',
  './web/style.css',
  './web/app.mjs',
  './web/bot.worker.mjs',
  './web/manifest.webmanifest',
  './web/icon.png',
  './src/rules.mjs',
  './src/eval.mjs',
  './src/search.mjs',
  './src/race.mjs',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
