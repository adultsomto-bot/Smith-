// Smith's push service worker. It shows notifications sent by the server (helpers/webPush.tsx) and
// hands taps back to the app (helpers/pushClient.tsx reads the click from IndexedDB).
const CLICK_DB = "floot-push";
const CLICK_STORE = "clicks";

// ---- Offline shell -------------------------------------------------------------------------------------------
// The app's own files are kept on the phone, so Smith opens instantly and still opens with no data. Chats are
// already stored on the device; only sending a message needs the internet. Calls to /_api are never cached.
const SHELL_CACHE = "smith-shell-v1";
const SHELL_URLS = ["/", "/manifest.json", "/icons/smith-icon-192.png", "/icons/smith-icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SHELL_CACHE);
        await Promise.all(SHELL_URLS.map((u) => cache.add(u).catch(() => undefined)));
      } catch (e) {}
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => n.startsWith("smith-shell-") && n !== SHELL_CACHE).map((n) => caches.delete(n)));
      } catch (e) {}
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_api/") || url.pathname === "/setup" || url.pathname === "/push-sw.js") return;

  // Page loads: the network first (so updates arrive at once), the saved copy when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put("/", fresh.clone()).catch(() => undefined);
          }
          return fresh;
        } catch (e) {
          const cached = await caches.match("/");
          if (cached) return cached;
          return new Response("Smith is offline. Connect to the internet and open Smith again.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  // Built files (named by content, so they never change) and icons: saved copy first.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname === "/manifest.json") {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(req, fresh.clone()).catch(() => undefined);
        }
        return fresh;
      })(),
    );
  }
});

function openClickDb() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CLICK_DB, 1);
      req.onupgradeneeded = () => {
        try {
          req.result.createObjectStore(CLICK_STORE, { keyPath: "id" });
        } catch (e) {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

async function saveClick(click) {
  const db = await openClickDb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(CLICK_STORE, "readwrite");
      tx.objectStore(CLICK_STORE).put(click);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch (e) {
      resolve();
    }
  });
  db.close();
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: "Smith", body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Tell open windows so the app can show its own in-app toast and refresh.
      for (const client of windows) client.postMessage({ type: "floot-push", payload });

      // A badge-only message carries no title: just move the app badge.
      if (!payload.title) {
        if (typeof payload.badgeCount === "number" && self.navigator.setAppBadge) {
          try {
            payload.badgeCount > 0 ? await self.navigator.setAppBadge(payload.badgeCount) : await self.navigator.clearAppBadge();
          } catch (e) {}
        }
        return;
      }

      const focused = windows.some((c) => c.focused || c.visibilityState === "visible");
      if (focused && payload.showWhenFocused === false) return;

      await self.registration.showNotification(payload.title, {
        body: payload.body || "",
        icon: payload.icon || "/icons/smith-icon-192.png",
        badge: "/icons/smith-badge-96.png",
        tag: payload.tag || undefined,
        renotify: !!payload.tag,
        actions: (payload.actions || []).slice(0, 2).map((a) => ({ action: a.action, title: a.title, icon: a.icon })),
        data: { url: payload.url || "/", actions: payload.actions || [], extra: payload.data || {} },
      });
      if (typeof payload.badgeCount === "number" && self.navigator.setAppBadge) {
        try {
          await self.navigator.setAppBadge(payload.badgeCount);
        } catch (e) {}
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  notification.close();
  const data = notification.data || {};
  const action = event.action || "";
  const picked = (data.actions || []).find((a) => a.action === action);
  let target = (picked && picked.url) || data.url || "/";
  try {
    const u = new URL(target, self.location.origin);
    target = u.origin === self.location.origin ? u.pathname + u.search + u.hash : "/";
  } catch (e) {
    target = "/";
  }
  const click = {
    id: String(Date.now()) + "-" + Math.random().toString(36).slice(2),
    ts: Date.now(),
    action,
    url: target,
    data: data.extra || {},
  };

  event.waitUntil(
    (async () => {
      await saveClick(click);
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows[0];
      if (existing) {
        await existing.focus().catch(() => undefined);
        existing.postMessage({ type: "floot-notificationclick", id: click.id });
      } else {
        await self.clients.openWindow(target);
      }
    })(),
  );
});
