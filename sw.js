/* TURA — service worker единого приложения: офлайн-работа оболочки, оценки, программы и дерева.
 * Модули в своих папках регистрируют собственные service worker с более узкой областью. */
const VERSION = 'tura-hub-0.1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './core/tura-core.js', './core/assessment.js', './core/program.js', './core/tree.js',
  './motion/icon-180.png', './motion/icon-192.png', './motion/icon-512.png', './motion/icon-512-maskable.png'];
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tura-hub-') && k !== VERSION && k !== 'tura-hub-cdn').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    // сначала сеть, чтобы обновления доходили; без сети — кэш
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))));
    return;
  }
  if (CDN_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open('tura-hub-cdn').then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
  }
});
