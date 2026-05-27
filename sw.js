
'use strict';

const SW_VERSION    = '1.0.0';
const CACHE_SHELL   = `shell-v${SW_VERSION}`;    
const CACHE_DYNAMIC = `dynamic-v${SW_VERSION}`;  
const CACHE_FONTS   = `fonts-v${SW_VERSION}`;    

const SHELL_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './offline.html'
];

self.addEventListener('install', (event) => {
  console.log(`[SW ${SW_VERSION}] install`);

  event.waitUntil(
    caches.open(CACHE_SHELL).then(async (cache) => {
      console.log('[SW] Pré-cacheando shell assets...');

     
      const results = await Promise.allSettled(
        SHELL_ASSETS.map(url => cache.add(url).catch(err => {
          console.warn(`[SW] Não foi possível cachear: ${url}`, err);
        }))
      );

      const ok  = results.filter(r => r.status === 'fulfilled').length;
      const err = results.filter(r => r.status === 'rejected').length;
      console.log(`[SW] Cache shell: ${ok} ok, ${err} falhas`);
    })
    .then(() => self.skipWaiting())
  );
});


self.addEventListener('activate', (event) => {
  console.log(`[SW ${SW_VERSION}] activate`);

  const validCaches = [CACHE_SHELL, CACHE_DYNAMIC, CACHE_FONTS];

  event.waitUntil(
    caches.keys().then(async (cacheNames) => {
      const deletions = cacheNames
        .filter(name => !validCaches.includes(name))
        .map(name => {
          console.log(`[SW] Deletando cache antigo: ${name}`);
          return caches.delete(name);
        });

      await Promise.all(deletions);
      console.log(`[SW] Activate concluído — ${deletions.length} cache(s) removido(s)`);
    })
    // Controla imediatamente todas as abas abertas
    .then(() => self.clients.claim())
    .then(() => notifyClients({ type: 'SW_VERSION', version: SW_VERSION }))
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (url.protocol === 'chrome-extension:') return;

  if (url.hostname.includes('fonts.g')) {
    event.respondWith(staleWhileRevalidate(request, CACHE_FONTS));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isShellAsset(url.pathname)) {
    event.respondWith(cacheFirst(request, CACHE_SHELL));
    return;
  }

  event.respondWith(networkFirst(request));
});

async function cacheFirst(request, cacheName = CACHE_SHELL) {
  const cached = await caches.match(request);
  if (cached) {
    console.log(`[SW] Cache hit: ${request.url}`);
    return cached;
  }
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
      console.log(`[SW] Cacheado dinamicamente: ${request.url}`);
    }
    return networkResponse;
  } catch {
    return offlineFallback(request);
  }
}

async function networkFirst(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_DYNAMIC);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    console.log(`[SW] Network falhou, tentando cache: ${request.url}`);
    const cached = await caches.match(request);
    if (cached) return cached;
    return offlineFallback(request);
  }
}

async function staleWhileRevalidate(request, cacheName = CACHE_FONTS) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkFetch = fetch(request).then((response) => {
    if (response.ok) {
      cache.put(request, response.clone());
      notifyClients({ type: 'CACHE_UPDATED', url: request.url });
    }
    return response;
  }).catch(() => null);

  return cached || networkFetch;
}

async function offlineFallback(request) {
  if (request.mode === 'navigate') {
    const offline = await caches.match('./offline.html');
    if (offline) return offline;
  }

  if (request.destination === 'image') {
    return new Response(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
         <rect width="100" height="100" fill="#161616"/>
         <text x="50" y="55" text-anchor="middle" fill="#6b6560" font-size="12">offline</text>
       </svg>`,
      { headers: { 'Content-Type': 'image/svg+xml' } }
    );
  }

  return new Response('Recurso indisponível offline.', {
    status: 503,
    statusText: 'Service Unavailable'
  });
}

function isShellAsset(pathname) {
  return SHELL_ASSETS.some(asset => {
    const assetPath = new URL(asset, self.location.href).pathname;
    return assetPath === pathname;
  });
}

async function notifyClients(msg) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  clients.forEach(client => client.postMessage(msg));
}

self.addEventListener('message', (event) => {
  if (event.data?.action === 'SKIP_WAITING') {
    console.log('[SW] skipWaiting via mensagem');
    self.skipWaiting();
  }

  if (event.data?.action === 'GET_VERSION') {
    event.source?.postMessage({ type: 'SW_VERSION', version: SW_VERSION });
  }

  if (event.data?.action === 'CLEAR_CACHE') {
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => console.log('[SW] Todos os caches limpos via mensagem'));
  }
});
