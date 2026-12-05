// Self-destroying Service Worker cleanup: clears stale caches from previous deployments and unregisters itself.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch {}
      try {
        await self.registration.unregister();
      } catch {}
      try {
        const clientList = await self.clients.matchAll({ type: 'window' });
        clientList.forEach((client) => client.navigate(client.url));
      } catch {}
    })()
  );
});
