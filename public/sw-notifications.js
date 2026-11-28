// Dedicated notification & Web Push handler imported by Workbox SW (prod) and registered in dev
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Listen for messages from the client app to display real OS Notification Panel alerts
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_SYSTEM_NOTIFICATION') return;

  const { title, options } = data.payload || {};
  if (!title) return;

  event.waitUntil(
    self.registration.showNotification(title, {
      body: options?.body || '',
      icon: options?.icon || '/pwa-192x192.png',
      badge: options?.badge || '/favicon.png',
      tag: options?.tag || `evaad_${Date.now()}`,
      renotify: true,
      vibrate: [180, 80, 180],
      timestamp: Date.now(),
      data: options?.data || {},
      actions: [
        { action: 'open', title: 'Open in evaad' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    })
  );
});

// Support standard Web Push events
self.addEventListener('push', (event) => {
  let payload = {
    title: 'evaad — New Activity',
    body: 'Someone interacted with your debate or post.',
    tag: `evaad_push_${Date.now()}`,
    data: {},
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/favicon.png',
      tag: payload.tag,
      renotify: true,
      vibrate: [180, 80, 180],
      data: payload.data,
      actions: [
        { action: 'open', title: 'Open in evaad' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
    })
  );
});

// Handle clicking on the notification in the Android / Desktop OS notification panel
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'NOTIFICATION_CLICKED',
            notification: notifData.notif || null,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
