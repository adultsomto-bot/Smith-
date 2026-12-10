// Smith's push service worker. It shows notifications sent by the server (helpers/webPush.tsx) and
// hands taps back to the app (helpers/pushClient.tsx reads the click from IndexedDB).
const CLICK_DB = "floot-push";
const CLICK_STORE = "clicks";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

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
  const target = (picked && picked.url) || data.url || "/";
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
