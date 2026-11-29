/* Heed service worker.
   1. Push: shows notifications and opens the right reminder.
   2. App shell only: the page and its static files load faster and the app can
      open while offline. API calls (/api/...) are never cached, so offline it can
      show the app but cannot send, receive or play reminders. */

const SHELL_CACHE = "heed-shell-v1";
// Notification wording in the user's language, written by the page (see NOTIFY_TEXT_* in src/i18n/index.tsx).
const TEXT_CACHE = "heed-text-v1";
const TEXT_URL = "/__heed/notification-text.json";
const ENGLISH_TEXT = {
  lang: "en-IN",
  voiceReminder: "Voice reminder",
  someone: "Someone",
  tap: "Tap to listen.",
  plain: "You have a voice reminder. Tap to listen.",
  defaultTitles: ["Voice reminder"],
};
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => undefined) // never block install on the cache
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== SHELL_CACHE && key !== TEXT_CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return; // live data: network only

  // Pages: network first (always fresh), the cached shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            const c = await caches.open(SHELL_CACHE);
            await c.put("/", res.clone());
          }
          return res;
        } catch {
          return (await caches.match("/")) || Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed build files never change: cache first.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      (async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) (await caches.open(SHELL_CACHE)).put(req, res.clone());
        return res;
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    (async () => {
      const text = await notificationText();
      const sender = data.senderName || text.someone;
      const reminderTitle = String(data.title || "").trim();
      // A reminder without a typed title stores a default title: use the plain wording instead.
      const body = !reminderTitle || text.defaultTitles.includes(reminderTitle) ? text.plain : `“${reminderTitle}” · ${text.tap}`;
      await self.registration.showNotification(`${sender} · ${text.voiceReminder}`, {
        body,
        lang: text.lang,
        dir: "auto", // right to left for Urdu
        tag: data.attemptId || "heed-reminder",
        renotify: true,
        requireInteraction: true,
        icon: "/favicon.svg",
        data: { url: data.url || "/incoming" },
      });
    })(),
  );
});

async function notificationText() {
  try {
    const res = await (await caches.open(TEXT_CACHE)).match(TEXT_URL);
    if (res) return { ...ENGLISH_TEXT, ...(await res.json()) };
  } catch {
    /* fall through to English */
  }
  return ENGLISH_TEXT;
}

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
