// Reel Studio service worker: lets the app open without internet after the first visit.
const CACHE = 'reel-studio-v5';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'style.js', 'clips.js', 'fx.js', 'sfx.js', 'transcribe-worker.js', 'manifest.webmanifest',
  'fonts/PlayfairDisplay-Bold.ttf', 'fonts/PlayfairDisplay-BoldItalic.ttf', 'fonts/Caveat-Bold.ttf', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // model files are cached by the speech library itself
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/fonts/')) {
    // big, never-changing files: cache first
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  // app files: try the network first (so updates show up), fall back to the saved copy offline
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
});
