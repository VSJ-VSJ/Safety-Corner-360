/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Service Worker for Safety Corner 360 - Enterprise Push Notifications
const CACHE_NAME = 's360-pwa-cache-v1';

self.addEventListener('install', (event) => {
  console.log('[sw.js] Service Worker Installed.');
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  console.log('[sw.js] Service Worker Activated.');
  return self.clients.claim();
});

// Phase 9: Listen for incoming push notification events
self.addEventListener('push', (event) => {
  console.log('[PUSH EVENT RECEIVED]');
  console.log('[sw.js] Received a push event');
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
      console.log('[PUSH PAYLOAD PARSED]');
    } catch (e) {
      data = { 
        title: '⚠ Safety Alarm Update', 
        body: event.data.text() 
      };
      console.log('[PUSH PAYLOAD PARSED]');
    }
  }

  // Format title and body fields
  const title = data.title || '⚠ Hazard System Update';
  const message = data.body || 'New corrective action alert detected.';
  const iconVal = data.icon || 'https://cdn-icons-png.flaticon.com/512/564/564619.png';
  const badgeVal = data.badge || 'https://cdn-icons-png.flaticon.com/512/564/564619.png';
  const hazardId = data.hazardId || (data.data && data.data.hazardId) || 'N/A';

  const options = {
    body: message,
    icon: iconVal,
    badge: badgeVal,
    timestamp: Date.now(),
    vibrate: [200, 100, 200, 100, 400],
    data: {
      hazardId: hazardId,
      url: data.url || (data.data && data.data.url) || `/hazards/${hazardId}`
    }
  };

  console.log('[SHOW NOTIFICATION CALLED]');
  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Phase 10: Handle clicking on notifications
self.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  console.log('[NOTIFICATION CLICKED] Hazard ID:', notif.data?.hazardId || 'N/A');
  notif.close();

  // Root or specific hazard URL
  let targetUrl = '/';
  if (notif.data && notif.data.hazardId && notif.data.hazardId !== 'N/A') {
    targetUrl = '/hazards/' + notif.data.hazardId;
  } else if (notif.data && notif.data.url) {
    targetUrl = notif.data.url;
  }

  // Redirect or focus
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Find matching windows or focus any open window and navigate there
      for (const client of clientList) {
        // If the window is already open at the app domain, focus and navigate
        const sameDomain = client.url.indexOf(self.location.origin) === 0;
        if (sameDomain) {
          return client.focus().then((focusedWindow) => {
            if (focusedWindow.navigate) {
              // Custom trigger via window broadcast/navigate
              return focusedWindow.navigate(targetUrl);
            }
          });
        }
      }

      // If no tabs are open, open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
