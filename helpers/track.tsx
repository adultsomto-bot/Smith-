// Tells the server a part of Smith was opened (once per feature per day on this phone). Never throws.
export const RECENT_KEY = "smith.tools.recent";
/** Remembers the last few tools opened on this phone, for the "Recently used" row on All tools. */
function remember() {
  try {
    const path = window.location.pathname;
    if (path === "/" || path === "/tools") return;
    const old: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    localStorage.setItem(RECENT_KEY, JSON.stringify([path, ...old.filter((p) => p !== path)].slice(0, 5)));
  } catch {
    /* ignore */
  }
}

export function track(feature: string) {
  remember();
  try {
    const key = `smith.track.${feature}`;
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key) === today) return;
    localStorage.setItem(key, today);
    void fetch("/_api/track", { method: "POST", body: JSON.stringify({ feature }), headers: { "Content-Type": "application/json" }, credentials: "include" }).catch(() => undefined);
  } catch {
    /* ignore */
  }
}
