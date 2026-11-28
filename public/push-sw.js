// Receives the alerts the app sends to devices that accepted notifications.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'Stellar Pump';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: payload.icon,
      badge: payload.icon,
      tag: payload.tag || 'sp-alert',
      data: { url: payload.url || '/' },
    })
  );
});

// Tapping the alert opens the app on the page it points at. A link written for
// another host is opened as a path on the app's own origin.
function targetUrl(raw) {
  try {
    const parsed = new URL(raw, self.location.origin);
    return parsed.pathname + parsed.search;
  } catch (e) {
    return '/';
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = targetUrl(event.notification.data && event.notification.data.url ? event.notification.data.url : '/');
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of all) {
        if (client.url.includes(url) && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(url);
    })()
  );
});
