/* La Pizarra — funcionamiento sin señal.
   Guarda una copia de la página para que abra aunque el estadio no tenga internet.
   Siempre intenta primero la versión más nueva; si no hay conexión, usa la copia. */
const CACHE = 'lapizarra-v20261012b';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/config.js', 'js/engine.js', 'js/boot.js', 'js/store-online.js', 'js/scorer.js', 'js/admin.js', 'js/tv.js', 'js/app.js', 'img/emblem.png', 'img/logo.png', 'img/icon-192.png', 'img/icon-512.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.4/dist/umd/supabase.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isShell = url.origin === location.origin || url.href.startsWith('https://cdn.jsdelivr.net/npm/@supabase/');
  if (!isShell) return; // los datos de la base nunca se guardan aquí
  e.respondWith(fetch(req).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
