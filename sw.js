// Keeps the app on the phone so the list opens offline. Raise VERSION to ship an update.
const VERSION = 'watchlist-39';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const FILES = ['./', 'index.html', 'css/style.css', 'js/main.js', 'js/app.js', 'js/dom.js', 'js/add.js', 'js/status.js', 'js/tmdb.js',
  'js/code.js', 'js/store.js', 'js/update.js', 'js/spin.js', 'js/theme.js', 'js/discover.js', 'js/popular.js', 'js/youtube.js', 'js/alerts.js', 'js/cloud.js', 'js/config.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  SDK + 'firebase-app.js', SDK + 'firebase-firestore.js'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('watchlist-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method !== 'GET' || !(u.startsWith(self.registration.scope) || u.startsWith(SDK))) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, {ignoreSearch: true})).then(hit => hit || fetch(e.request)));
});

// The daily check in alerts/ sends these. An iPhone insists that every one is shown.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'Something new to watch', {body: m.body || '', icon: 'icons/icon-192.png', tag: m.tag || 'daily'}));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(open => open.length ? open[0].focus() : self.clients.openWindow('./')));
});
