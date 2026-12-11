// Guarda os arquivos do app para abrir mesmo sem internet
const CACHE = 'fatiados-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './config.js'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // rede primeiro (pega atualizações); se falhar, usa o que está guardado
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});

// Toque na notificação (site): abre/foca o app na tela certa
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const route = e.notification.data?.route || '';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const c = list[0];
      if (c) {
        if (route) c.navigate?.(c.url.split('#')[0] + '#/' + route).catch?.(() => {});
        return c.focus();
      }
      return self.clients.openWindow('./' + (route ? '#/' + route : ''));
    })
  );
});
