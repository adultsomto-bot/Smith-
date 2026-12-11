import { useEffect, useRef } from "react";
import { postMemory } from "../endpoints/memory_POST.schema";
import { useAuth } from "./useAuth";
import type { useSmithStore } from "./useSmithStore";

type Store = ReturnType<typeof useSmithStore>;
const key = (t: string) => t.trim().toLowerCase();
const KEY = "smith:memSynced:v1";

function readSynced(userId: number): string[] | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return raw?.userId === userId && Array.isArray(raw.keys) ? raw.keys : null;
  } catch {
    return null;
  }
}
function writeSynced(userId: number, keys: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, keys }));
  } catch {
    // storage unavailable
  }
}

/**
 * Keeps Smith's saved memories the same on every device the person signs in on. Memories are merged (never
 * overwritten), deletions travel too, and nothing but the short memory sentences is uploaded.
 */
export function useMemorySync(store: Store) {
  const { authState } = useAuth();
  const userId = authState.type === "authenticated" ? authState.user.id : null;
  const memories = store.settings.memories;
  const memoriesRef = useRef(memories);
  memoriesRef.current = memories;
  const applyRef = useRef(store.updateSettings);
  applyRef.current = store.updateSettings;
  const busy = useRef(false);
  const again = useRef(false);

  const sync = useRef(async (uid: number) => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const prevKeys = readSynced(uid);
      const current = memoriesRef.current;
      const currentKeys = new Set(current.map((m) => key(m.text)));
      const known = new Set(prevKeys ?? []);
      const removed = prevKeys ? prevKeys.filter((k) => !currentKeys.has(k)) : [];
      const out = await postMemory({
        items: current.map((m) => ({ id: m.id, text: m.text, isNew: prevKeys ? !known.has(key(m.text)) : true })),
        removed,
      });
      const merged = out.items;
      const same = merged.length === current.length && merged.every((m, i) => current[i]?.id === m.id && current[i]?.text === m.text);
      if (!same) applyRef.current({ memories: merged });
      writeSynced(uid, merged.map((m) => key(m.text)));
    } catch {
      // offline or signed out: try again at the next change
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void sync.current(uid);
      }
    }
  });

  const signature = memories.map((m) => m.id + m.text).join("|");
  useEffect(() => {
    if (userId == null) return;
    const t = setTimeout(() => void sync.current(userId), 1500);
    return () => clearTimeout(t);
  }, [userId, signature]);

  useEffect(() => {
    if (userId == null) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync.current(userId);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId]);
}
