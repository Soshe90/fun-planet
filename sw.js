/* Offline support for Rami's Fun Learning Planet.
   Bump VERSION whenever index.html changes so devices pick up the update. */
const CACHE_PREFIX = 'fun-planet-';
const VERSION = `${CACHE_PREFIX}v15`;
importScripts('audio/ar/recordings.js'); // sets self.AR_AUDIO
const FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './fonts/comic-neue-400.woff2', './fonts/comic-neue-700.woff2',
  './printables/Grade1_English_Read_Say_Write.pdf',
  './audio/ar/recordings.js', ...Object.values(self.AR_AUDIO).map(f => './audio/ar/' + f)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// The game page: network first (get updates when online), fall back to cache offline.
// Only a successful game page is saved as index.html; other pages opened in a tab (the PDFs) are not.
// Everything else: cache first.
const isGamePage = url => url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate' && isGamePage(url)) {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); }
      return r;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit ? part(req, hit) : fetch(req).then(r => {
    if (r.status === 200) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  })));
});

// Audio players may ask for part of a file; answer that from the cached copy.
async function part(req, res) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m) return res;
  const all = await res.blob(), from = +m[1], to = m[2] ? Math.min(+m[2], all.size - 1) : all.size - 1;
  return new Response(all.slice(from, to + 1), { status: 206, headers: {
    'Content-Type': res.headers.get('Content-Type') || 'audio/mp4',
    'Content-Range': `bytes ${from}-${to}/${all.size}`, 'Content-Length': String(to - from + 1) } });
}
