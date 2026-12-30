// Runs on the phone while Freefall is closed: shows an alert, and opens its chat after a tap.
const MINE = "/plugin-api/alerts";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // The phone wants something shown for every alert, also for one that cannot be read.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Freefall", {
      body: message.body || "A chat has news",
      icon: "/icon-192x192.png",
      data: { url: message.url || "/" },
      ...(message.tag ? { tag: message.tag, renotify: true } : {}),
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url } = event.notification.data;
  event.waitUntil(
    (async () => {
      const [page] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!page) return self.clients.openWindow(url);
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a page of ours, which takes no origin
      page.postMessage({ freefallOpen: url });
      await page.focus();
    })(),
  );
});

// The phone's maker gave it a new address for alerts.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const answer = await fetch(MINE);
      if (!answer.ok) return;
      const { publicKey } = await answer.json();
      // Not every phone says which one it was, so the page leaves its place in the list here.
      const cache = await caches.open("freefall-alerts");
      const known = await (await cache.match("/freefall-alerts-id"))?.text();
      const was = event.oldSubscription?.endpoint ?? known;
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
      const added = await fetch(`${MINE}/add`, {
        method: "POST",
        body: JSON.stringify({ subscription, was }),
      });
      if (added.ok) await cache.put("/freefall-alerts-id", new Response(subscription.endpoint));
    })(),
  );
});
