// Service worker mínimo: permite instalar la app. No guarda nada en caché,
// así cada voto y cada cambio de acto llegan siempre en directo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  e.respondWith(fetch(e.request));
});
