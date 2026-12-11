/* Mycelium's service worker (D32): lets the page be installed as an app and shows the notifications the sender
 * (tools/notify.py) pushes. It stores nothing and reads nothing from GitHub: the push carries the words, and a tap
 * opens the page at the right window (#agent=<id>, #letters, #notes). */
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));

self.addEventListener('push', (ev) => {
  let d = {};
  try { d = ev.data ? ev.data.json() : {}; } catch { d = { body: ev.data ? ev.data.text() : '' }; }
  const scope = self.registration.scope;
  ev.waitUntil(self.registration.showNotification(d.title || 'Mycelium', {
    body: d.body || '',
    icon: new URL(d.icon || 'icon-192.png', scope).href,
    badge: new URL('badge-96.png', scope).href,
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    timestamp: d.time ? Date.parse(d.time) : Date.now(),
    data: { url: new URL(d.url || './', scope).href },
  }));
});

self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  const url = (ev.notification.data && ev.notification.data.url) || self.registration.scope;
  ev.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of open) {
      if (!c.url.startsWith(self.registration.scope)) continue;
      await c.focus();
      c.postMessage({ open: url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
