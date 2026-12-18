import { useEffect } from "react";
import { postUserData, type UserDataItem } from "../endpoints/userdata_POST.schema";
import { SYNC_KEYS, MAX_VALUE } from "./syncKeys";

const META = "smith:toolSync:v1";
const RELOADED = "smith.toolsync.reloaded";
type Meta = Record<string, { hash: string; at: number; pushed: boolean }>;

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${h}`;
};
const readMeta = (): Meta => { try { return JSON.parse(localStorage.getItem(META) ?? "{}"); } catch { return {}; } };
const writeMeta = (m: Meta) => { try { localStorage.setItem(META, JSON.stringify(m)); } catch { /* ignore */ } };

/** Marks tool data that changed on this device since it was last uploaded. */
function scan(meta: Meta): string[] {
  const dirty: string[] = [];
  for (const k of SYNC_KEYS) {
    let v: string | null = null;
    try { v = localStorage.getItem(k); } catch { /* ignore */ }
    if (v == null || v.length > MAX_VALUE) continue;
    const h = hash(v);
    const m = meta[k];
    if (!m || m.hash !== h) meta[k] = { hash: h, at: Date.now(), pushed: false };
    if (!meta[k].pushed) dirty.push(k);
  }
  return dirty;
}

async function push(meta: Meta) {
  const dirty = scan(meta);
  if (dirty.length === 0) { writeMeta(meta); return; }
  for (let i = 0; i < dirty.length; i += 5) {
    const part = dirty.slice(i, i + 5);
    const items: UserDataItem[] = part.map((k) => ({ key: k, value: localStorage.getItem(k) ?? "", updatedAt: meta[k].at }));
    await postUserData({ op: "push", items });
    for (const k of part) meta[k].pushed = true;
  }
  writeMeta(meta);
}

/** Applies newer server copies (new phone, or edited on another device). Returns true if anything on this device changed. */
function applyRemote(items: UserDataItem[], meta: Meta): boolean {
  let changed = false;
  for (const s of items) {
    if (!(SYNC_KEYS as readonly string[]).includes(s.key)) continue;
    let local: string | null = null;
    try { local = localStorage.getItem(s.key); } catch { /* ignore */ }
    const m = meta[s.key];
    let useServer = false;
    if (local == null) useServer = true; // nothing here yet: restore it
    else if (m && m.hash === hash(local)) useServer = s.updatedAt > m.at; // unchanged here since last sync
    else if (m) useServer = false; // edited here since the last check: keep this phone's version and upload it
    else useServer = s.value.length > local.length; // first sync on this device with data on both sides: keep the bigger one
    if (!useServer) continue;
    try {
      localStorage.setItem(s.key, s.value);
      meta[s.key] = { hash: hash(s.value), at: s.updatedAt, pushed: true };
      changed = true;
    } catch { /* storage full */ }
  }
  return changed;
}

/**
 * Keeps courses, notes, budget, tasks and the other tool data in the person's account, so a new phone gets it all back.
 * Runs once at start (restore) and then uploads changes every 30 seconds and when the app is hidden.
 */
export function useToolSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const meta = readMeta();
    (async () => {
      try {
        const res = await postUserData({ op: "pull" });
        if (stop) return;
        const changed = applyRemote(res.items, meta);
        writeMeta(meta);
        // Tool pages read their data when they open, so refresh once to show what was restored.
        if (changed && !sessionStorage.getItem(RELOADED)) {
          sessionStorage.setItem(RELOADED, "1");
          location.reload();
          return;
        }
        await push(meta);
      } catch { /* offline or signed out: try next time */ }
    })();
    const tick = () => { if (!stop) void push(meta).catch(() => {}); };
    const timer = setInterval(() => { if (document.visibilityState === "visible") tick(); }, 30_000);
    const onHide = () => { if (document.visibilityState === "hidden") tick(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { stop = true; clearInterval(timer); document.removeEventListener("visibilitychange", onHide); };
  }, [enabled]);
}
