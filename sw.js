/* Offline support for Rami's Fun Learning Planet.
   Bump VERSION whenever index.html changes so devices pick up the update. */
const CACHE_PREFIX = 'fun-planet-';
const VERSION = `${CACHE_PREFIX}v23`;
const NETWORK_WAIT_MS = 3000; // on a slow connection, use the saved game after this long
importScripts('audio/ar/recordings.js'); // sets self.AR_AUDIO
const FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './fonts/comic-neue-400.woff2', './fonts/comic-neue-700.woff2',
  './printables/Grade1_English_Read_Say_Write.pdf', './exam-math.js', './mock-exam.js', './islamic.js', './exam-math.css',
  './audio/ar/recordings.js', ...Object.values(self.AR_AUDIO).map(f => './audio/ar/' + f)];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// The game page: network first (get updates when online), but use the saved copy when offline,
// when the server answers with an error, or when the network takes longer than NETWORK_WAIT_MS.
// Only a successful game page is saved as index.html; other pages opened in a tab (the PDFs) are not.
// Everything else: cache first.
const isGamePage = url => url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate' && isGamePage(url)) {
    const saved = () => caches.match('./index.html');
    const network = fetch(req);
    // Registered first, so the copy is taken before the page starts reading the response.
    // A late answer still updates the saved copy for next time.
    e.waitUntil(network.then(r => r.ok && caches.open(VERSION).then(c => c.put('./index.html', r.clone()))).catch(() => {}));
    const fresh = network.then(r => r.ok ? r : saved().then(hit => hit || r));
    const slow = new Promise(done => setTimeout(done, NETWORK_WAIT_MS)).then(saved).then(hit => hit || fresh);
    e.respondWith(Promise.race([fresh, slow]).catch(saved));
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
