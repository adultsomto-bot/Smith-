import { useCallback, useEffect, useRef, useState } from "react";
import { postSync, type SyncConversation } from "../endpoints/sync_POST.schema";
import { toast } from "./toast";
import type { Conversation, useSmithStore } from "./useSmithStore";

type Store = ReturnType<typeof useSmithStore>;

const KEY = "smith:cloudSync:v1";
const PUSH_DELAY = 5000;
const PULL_EVERY = 2 * 60 * 1000;
const CHUNK_BYTES = 400_000;

/** On for everyone unless the person turned it off, so chats are never lost when a phone is replaced. */
function readEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

/** A cheap fingerprint of a chat, so only chats that really changed are uploaded. */
function signature(c: Conversation): string {
  const last = c.messages[c.messages.length - 1];
  return `${c.updatedAt}:${c.title}:${c.pinned ? 1 : 0}:${c.messages.length}:${last?.content.length ?? 0}:${last?.status ?? ""}`;
}

/** Chats go to the cloud without photos or PDFs (those stay on the device they were added on). */
function strip(c: Conversation): SyncConversation {
  return {
    ...c,
    messages: c.messages
      .filter((m) => m.status !== "streaming")
      .map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({ id: a.id, name: a.name, kind: a.kind, mime: a.mime, size: a.size })),
      })),
  } as SyncConversation;
}

/**
 * Automatic backup so chats follow the person to a new phone. They can turn it off in the account menu.
 * One small row per person, written a few seconds after a chat changes, so it stays cheap.
 */
export function useCloudSync(store: Store) {
  const [enabled, setEnabled] = useState(readEnabled);
  const [busy, setBusy] = useState(false);
  const [pulled, setPulled] = useState(false);
  const pushedRef = useRef(new Map<string, string>());
  const lastPullRef = useRef(0);
  const storeRef = useRef(store);
  storeRef.current = store;
  const { ready, conversations, mergeRemote } = store;

  const pull = useCallback(async () => {
    const res = await postSync({ op: "pull" });
    lastPullRef.current = Date.now();
    mergeRemote(res.conversations as unknown as Conversation[], res.deleted);
    for (const c of res.conversations) {
      pushedRef.current.set(c.id, signature(c as unknown as Conversation));
    }
  }, [mergeRemote]);

  // First sync after the chats have loaded.
  useEffect(() => {
    if (!enabled || !ready) return;
    let cancelled = false;
    setBusy(true);
    pull()
      .then(() => {
        if (!cancelled) setPulled(true);
      })
      .catch(() => {
        // offline or signed out: try again next time the app opens
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, ready, pull]);

  // Pick up chats from other devices when the app comes back to the front.
  useEffect(() => {
    if (!enabled || !pulled) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPullRef.current < PULL_EVERY) return;
      if (storeRef.current.conversationsRef.current.some((c) => c.messages.some((m) => m.status === "streaming"))) return;
      void pull().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, pulled, pull]);

  // Upload what changed, a few seconds after the last change.
  useEffect(() => {
    if (!enabled || !pulled) return;
    const timer = setTimeout(async () => {
      const list = storeRef.current.conversationsRef.current;
      const changed: { id: string; sig: string; body: SyncConversation }[] = [];
      for (const c of list) {
        if (c.messages.some((m) => m.status === "streaming")) continue;
        if (c.messages.length === 0) continue;
        const sig = signature(c);
        if (pushedRef.current.get(c.id) !== sig) changed.push({ id: c.id, sig, body: strip(c) });
      }
      const alive = new Set(list.map((c) => c.id));
      const deleted = Array.from(pushedRef.current.keys()).filter((id) => !alive.has(id));
      if (changed.length === 0 && deleted.length === 0) return;

      try {
        let batch: typeof changed = [];
        let size = 0;
        const flush = async (ids: string[]) => {
          const payload = batch.map((b) => b.body);
          await postSync({ op: "push", conversations: payload, deleted: ids });
          for (const b of batch) pushedRef.current.set(b.id, b.sig);
          batch = [];
          size = 0;
        };
        let pendingDeleted = deleted;
        for (const item of changed) {
          const itemSize = JSON.stringify(item.body).length;
          if (batch.length > 0 && (size + itemSize > CHUNK_BYTES || batch.length >= 30)) {
            await flush(pendingDeleted);
            pendingDeleted = [];
          }
          batch.push(item);
          size += itemSize;
        }
        await flush(pendingDeleted);
        for (const id of deleted) pushedRef.current.delete(id);
      } catch {
        // keep the changes for the next attempt
      }
    }, PUSH_DELAY);
    return () => clearTimeout(timer);
  }, [enabled, pulled, conversations]);

  const enable = useCallback(() => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // ignore
    }
    setEnabled(true);
    toast.success("Chat sync is on. Your chats are saved privately to your account.");
  }, []);

  const disable = useCallback(async () => {
    try {
      localStorage.setItem(KEY, "0");
    } catch {
      // ignore
    }
    setEnabled(false);
    setPulled(false);
    pushedRef.current.clear();
    try {
      await postSync({ op: "wipe" });
      toast.success("Chat sync is off and your cloud copy was deleted. Chats stay on this device.");
    } catch {
      toast.error("Sync is off, but the cloud copy couldn't be deleted. Turn it on and off again to retry.");
    }
  }, []);

  return { enabled, busy, enable, disable };
}

