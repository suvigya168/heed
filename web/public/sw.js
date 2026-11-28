/* Heed service worker: shows push notifications and opens the right reminder.
   It caches nothing; the app always talks to the server. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const sender = data.senderName || "Someone";
  const title = `${sender} · voice reminder`;
  const body = data.title ? `“${data.title}”. Tap to listen.` : "You have a voice reminder. Tap to listen.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: data.attemptId || "heed-reminder",
      renotify: true,
      requireInteraction: true,
      icon: "/favicon.svg",
      data: { url: data.url || "/incoming" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/incoming", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        try {
          if ("navigate" in client) {
            await client.navigate(url);
            return;
          }
        } catch {
          /* not controlled yet: ask the page to navigate itself */
        }
        client.postMessage({ type: "heed.open", url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
