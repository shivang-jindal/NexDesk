// service-worker.js — Offline-first service worker for NexDesk
const CACHE_NAME = 'nexdesk-v3';
const STATIC_CACHE = 'nexdesk-static-v3';
const DYNAMIC_CACHE = 'nexdesk-dynamic-v1';
const API_CACHE = 'nexdesk-api-v1';

// Files to cache immediately (app shell).
//
// This must list every module the shell can import, not just the ones that
// happened to exist when the list was written: a view missing from here works
// online and fails offline, which is the opposite of what an offline-first
// application promises. Keep it in step with public/ when a view is added.
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/app.js',
  '/api.js',
  '/state.js',
  '/ws-client.js',
  '/components/CommandPalette.js',
  '/components/Toast.js',
  '/components/Modal.js',
  '/components/ViewState.js',
  '/views/agents.js',
  '/views/auth.js',
  '/views/backups.js',
  '/views/calendar.js',
  '/views/chart-utils.js',
  '/views/chat.js',
  '/views/dashboard.js',
  '/views/dashboards.js',
  '/views/focus.js',
  '/views/llm.js',
  '/views/marketplace.js',
  '/views/nl-query.js',
  '/views/notes.js',
  '/views/palette.js',
  '/views/projects.js',
  '/views/search.js',
  '/views/settings.js',
  '/views/sustainability.js',
  '/views/tasks.js',
  '/views/vault.js',
  '/views/workflows.js',
  '/sounds/brown-noise.wav',
  '/sounds/pink-noise.wav',
  '/sounds/white-noise.wav',
];

// API endpoints to cache with network-first strategy
const API_PATTERNS = [
  '/api/projects',
  '/api/tasks',
  '/api/notes',
  '/api/calendar',
  '/api/ai/providers',
  '/api/chat/sessions',
  '/api/tools',
  '/api/plugins',
  '/api/search',
  '/api/dashboard',
  '/api/sustainability',
  '/api/vault',
  '/api/backups',
  '/api/settings',
];

// Install event - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => {
        console.log('[SW] Caching static assets');
        return cache.addAll(STATIC_ASSETS.map(url => new Request(url, { credentials: 'include' })));
      })
      .then(() => self.skipWaiting())
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== STATIC_CACHE && name !== DYNAMIC_CACHE && name !== API_CACHE)
            .map((name) => caches.delete(name))
        );
      })
      .then(() => self.clients.claim())
  );
});

// Fetch event - handle requests
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome-extension, blob, data URLs
  if (!url.protocol.startsWith('http')) return;

  // Strategy: Cache-first for static assets
  if (STATIC_ASSETS.some(asset => url.pathname === asset || url.pathname.startsWith(asset))) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // Strategy: Network-first for API calls (with cache fallback)
  if (API_PATTERNS.some(pattern => url.pathname.startsWith(pattern))) {
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  // Strategy: Stale-while-revalidate for other requests
  event.respondWith(staleWhileRevalidate(request, DYNAMIC_CACHE));
});

// Cache-first strategy
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

// Network-first strategy
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Offline', offline: true }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Stale-while-revalidate strategy
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  
  const fetchPromise = fetch(request)
    .then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  
  return cached || fetchPromise;
}

// Background sync for offline mutations
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-mutations') {
    event.waitUntil(syncMutations());
  }
});

async function syncMutations() {
  // In a real implementation, this would sync IndexedDB mutations
  console.log('[SW] Background sync triggered');
}

// Push notifications (future)
self.addEventListener('push', (event) => {
  if (!event.data) return;
  
  const data = event.data.json();
  const options = {
    body: data.body,
    icon: '/manifest.json',
    badge: '/manifest.json',
    vibrate: [100, 50, 100],
    data: data.url || '/',
    actions: [
      { action: 'open', title: 'Open' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  if (event.action === 'open' || !event.action) {
    event.waitUntil(
      clients.matchAll({ type: 'window' }).then(clientList => {
        for (const client of clientList) {
          if (client.url === event.notification.data && 'focus' in client) {
            return client.focus();
          }
        }
        return clients.openWindow(event.notification.data || '/');
      })
    );
  }
});

// Message handling from main thread
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
  
  if (event.data === 'getVersion') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
  
  if (event.data === 'clearCache') {
    caches.keys().then(names => {
      names.forEach(name => caches.delete(name));
    });
  }
});

console.log('[SW] Service worker loaded');