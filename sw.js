const CACHE_NAME = 'escala-pwa-v5.1';
const CACHE_STATIC = 'escala-static-v5.1';

const ASSETS_CRITICAL = [
  './index.html',
  './manifest.json'
];

const ASSETS_EXTERNAL = [
  'https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap',
  'https://fonts.gstatic.com',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'
];

// ── INSTALL: pré-cache dos assets críticos ──────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS_CRITICAL))
      .then(() => {
        // Cache externo com no-cors (best-effort)
        return caches.open(CACHE_STATIC).then(cache =>
          Promise.allSettled(
            ASSETS_EXTERNAL.map(url =>
              fetch(new Request(url, { mode: 'no-cors' }))
                .then(res => cache.put(url, res))
                .catch(() => {})
            )
          )
        );
      })
      .then(() => self.skipWaiting())
  );
});

// ── ACTIVATE: limpa caches antigos ──────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME && k !== CACHE_STATIC)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ── FETCH: estratégia por tipo de recurso ───────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignora requests não-HTTP e chrome-extension
  if (!request.url.startsWith('http')) return;

  // Navegação (HTML) → Network-first com fallback para cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', clone));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Assets críticos locais → Cache-first
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Assets externos (fonts, libs CDN) → Cache-first, sem timeout
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(new Request(request.url, { mode: 'no-cors' }))
        .then(response => {
          if (response) {
            const clone = response.clone();
            caches.open(CACHE_STATIC).then(cache => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => new Response('', { status: 408 }));
    })
  );
});

// ── BACKGROUND SYNC: notifica clientes sobre update disponível ──────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
