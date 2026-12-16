// Tells the server a part of Smith was opened (once per feature per day on this phone). Never throws.
export function track(feature: string) {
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
