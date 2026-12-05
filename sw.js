// Offline support: the app shell is cached on install; Google Fonts are cached the first time they load.
// Bump VERSION whenever index.html changes so installed copies pick up the new version.
const VERSION = 'v5';
const SHELL = `shell-${VERSION}`;
const FONTS = 'fonts';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== FONTS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts: cache first, then network.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin !== location.origin) return;

  // Pages: network first so updates arrive, cached copy when offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      caches.open(SHELL).then(c => c.put('index.html', res.clone()));
      return res;
    }).catch(() => caches.match('index.html')));
    return;
  }

  // Other files: cache first.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});

// Lesson reminders: the Worker sends an empty push at the learner's chosen times.
const REMIND = [
  'حان وقت درس الإنجليزية. ١٠ دقائق تكفي اليوم.',
  'كلماتك بانتظار المراجعة. افتح الدفتر وأكمل المسار.',
  'درس قصير الآن يحفظ سلسلة أيامك المتتالية.'
];
self.addEventListener('push', e => {
  let text = REMIND[Math.floor(Math.random() * REMIND.length)];
  try { const d = e.data && e.data.json(); if (d && d.body) text = d.body; } catch (err) {}
  e.waitUntil(self.registration.showNotification('دفتر الإنجليزية', {
    body: text, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    tag: 'lesson', renotify: true, lang: 'ar', dir: 'rtl', data: { url: './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow('./');
  }));
});
