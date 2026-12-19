import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { smithDb } from "./smithDb";
import { makeId } from "./makeId";

export type AttachmentKind = "image" | "pdf" | "text";

export type Attachment = {
  id: string;
  name: string;
  kind: AttachmentKind;
  mime: string;
  size: number;
  dataUrl?: string;
  text?: string;
};

export type Source = { url: string; title: string; snippet?: string; checked?: string };

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  sources?: Source[];
  /** Screenshots Smith took of websites. Kept on this device only. */
  images?: { id: string; dataUrl: string; caption: string; url: string }[];
  status?: "streaming" | "done" | "error" | "stopped";
  phase?: "thinking" | "searching" | "writing" | "running" | "fetching";
  /** What Smith is looking up while phase is "fetching", e.g. "Checking the weather". */
  statusLabel?: string;
  /** True when the reply was cut off by the length limit and can be continued. */
  incomplete?: boolean;
  searchQuery?: string;
  usedSearch?: boolean;
  error?: string;
  errorCode?: string;
  remembered?: string[];
  mode?: "fast" | "deep" | "code";
  feedback?: "up" | "down";
  /** Suggested next questions shown under the latest reply. */
  followups?: string[];
};

export type Conversation = {
  id: string;
  title: string;
  titled?: boolean;
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
};

export const PERSONAS = [
  { id: "default", label: "Smith", hint: "Balanced, clear and warm" },
  { id: "tutor", label: "Tutor", hint: "Teaches step by step" },
  { id: "writer", label: "Writer", hint: "Vivid, polished prose" },
  { id: "coach", label: "Coach", hint: "Practical and action-focused" },
  { id: "analyst", label: "Analyst", hint: "Precise and evidence-led" },
  { id: "friend", label: "Friend", hint: "Casual, upbeat and brief" },
] as const;

export const EXPLAIN_IN: { id: SmithSettings["explainIn"]; label: string; rule: string }[] = [
  { id: "default", label: "Normal", rule: "" },
  { id: "simple", label: "Simple English", rule: "Always explain in very simple English: short sentences, everyday words, no jargon without a plain-words meaning first, and a real-life example for anything hard. Keep formulas and technical terms exact." },
  { id: "pidgin", label: "Pidgin", rule: "Always reply in clear Nigerian Pidgin, mixing in the exact English technical terms and formulas where needed so the learning is still correct." },
  { id: "igbo", label: "Igbo", rule: "Always reply in Igbo (keep technical terms and formulas in English, with the Igbo meaning beside them)." },
  { id: "yoruba", label: "Yoruba", rule: "Always reply in Yoruba (keep technical terms and formulas in English, with the Yoruba meaning beside them)." },
  { id: "hausa", label: "Hausa", rule: "Always reply in Hausa (keep technical terms and formulas in English, with the Hausa meaning beside them)." },
];

export type PersonaId = (typeof PERSONAS)[number]["id"];

export type SmithSettings = {
  name: string;
  instructions: string;
  persona: PersonaId;
  style: "concise" | "balanced" | "detailed";
  /** The language or level Smith explains in. "default" leaves it to Smith. */
  explainIn: "default" | "simple" | "pidgin" | "igbo" | "yoruba" | "hausa";
  mode: "fast" | "deep" | "code";
  webSearch: boolean;
  autoSpeak: boolean;
  /** Data saver: shorter history, no web search and smaller attachments, to use less mobile data. */
  lowData: boolean;
  memories: { id: string; text: string }[];
};

const SETTINGS_KEY = "smith:settings:v1";
const ACTIVE_KEY = "smith:active:v1";

const DEFAULT_SETTINGS: SmithSettings = {
  name: "",
  instructions: "",
  persona: "default",
  style: "balanced",
  explainIn: "default",
  mode: "fast",
  webSearch: true,
  autoSpeak: false,
  lowData: false,
  memories: [],
};

function loadSettings(): SmithSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SmithSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        explainIn: (["default", "simple", "pidgin", "igbo", "yoruba", "hausa"] as const).includes(parsed.explainIn as never) ? (parsed.explainIn as SmithSettings["explainIn"]) : "default",
        persona: PERSONAS.some((p) => p.id === parsed.persona) ? (parsed.persona as PersonaId) : "default",
        memories: Array.isArray(parsed.memories)
          ? parsed.memories.filter((m) => m && typeof m.text === "string" && typeof m.id === "string")
          : [],
      };
    }
  } catch {
    // storage unavailable or corrupted: fall back to defaults
  }
  return DEFAULT_SETTINGS;
}

export function useSmithStore() {
  const [ready, setReady] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<SmithSettings>(loadSettings);

  const savedRef = useRef(new Map<string, Conversation>());
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // Load saved chats once.
  useEffect(() => {
    let cancelled = false;
    smithDb.loadConversations<Conversation>().then((list) => {
      if (cancelled) return;
      const normalised = list.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.status === "streaming" ? { ...m, status: "stopped" as const, phase: undefined } : m,
        ),
      }));
      normalised.sort((a, b) => b.updatedAt - a.updatedAt);
      savedRef.current = new Map(normalised.map((c) => [c.id, c]));
      setConversations(normalised);
      // Every time Smith is opened it starts on a fresh chat. Older chats stay in the history list.
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(ACTIVE_KEY, activeId ?? "");
    } catch {
      // ignore
    }
  }, [activeId, ready]);

  const persist = useCallback(() => {
    const saved = savedRef.current;
    const next = new Map<string, Conversation>();
    for (const c of conversationsRef.current) {
      next.set(c.id, c);
      if (saved.get(c.id) !== c) void smithDb.saveConversation(c);
    }
    for (const id of saved.keys()) {
      if (!next.has(id)) void smithDb.deleteConversation(id);
    }
    savedRef.current = next;
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(persist, 600);
    return () => clearTimeout(t);
  }, [conversations, ready, persist]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") persist();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", persist);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", persist);
    };
  }, [persist]);

  const createConversation = useCallback((): string => {
    const id = makeId();
    const now = Date.now();
    const conversation: Conversation = {
      id,
      title: "New chat",
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setConversations((prev) => [conversation, ...prev]);
    setActiveId(id);
    return id;
  }, []);

  /** Copies a chat up to and including one message into a new chat, so another direction can be explored. */
  const branchConversation = useCallback((fromId: string, messageId: string): string | null => {
    const src = conversationsRef.current.find((c) => c.id === fromId);
    const at = src ? src.messages.findIndex((m) => m.id === messageId) : -1;
    if (!src || at < 0) return null;
    const id = makeId();
    const now = Date.now();
    const messages = src.messages.slice(0, at + 1).map((m) => ({ ...m, id: makeId(), status: m.status === "streaming" ? "done" : m.status }));
    const copy: Conversation = { id, title: `${src.title} (branch)`.slice(0, 80), titled: true, createdAt: now, updatedAt: now, messages: messages as Conversation["messages"] };
    setConversations((prev) => [copy, ...prev]);
    setActiveId(id);
    return id;
  }, []);

  const startNewChat = useCallback(() => setActiveId(null), []);
  const selectConversation = useCallback((id: string) => setActiveId(id), []);

  const updateConversation = useCallback((id: string, updater: (c: Conversation) => Conversation) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? updater(c) : c)));
  }, []);

  const updateMessage = useCallback(
    (conversationId: string, messageId: string, updater: (m: Message) => Message) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? { ...c, messages: c.messages.map((m) => (m.id === messageId ? updater(m) : m)) }
            : c,
        ),
      );
    },
    [],
  );

  const deleteConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    setActiveId((current) => (current === id ? null : current));
  }, []);

  const renameConversation = useCallback((id: string, title: string) => {
    const clean = title.trim().slice(0, 80);
    if (!clean) return;
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: clean, titled: true } : c)));
  }, []);

  const togglePin = useCallback((id: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)));
  }, []);

  const clearAllConversations = useCallback(() => {
    setConversations([]);
    setActiveId(null);
  }, []);

  const updateSettings = useCallback((patch: Partial<SmithSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const addMemory = useCallback((text: string) => {
    const clean = text.trim().slice(0, 400);
    if (!clean) return;
    setSettings((prev) => {
      if (prev.memories.length >= 50 || prev.memories.some((m) => m.text.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      return { ...prev, memories: [...prev.memories, { id: makeId(), text: clean }] };
    });
  }, []);

  const removeMemory = useCallback((id: string) => {
    setSettings((prev) => ({ ...prev, memories: prev.memories.filter((m) => m.id !== id) }));
  }, []);

  /** Merges chats from the cloud copy: newer wins, and chats deleted on another device disappear here too. */
  const mergeRemote = useCallback((remote: Conversation[], deleted: Record<string, number>) => {
    setConversations((prev) => {
      const byId = new Map(prev.map((c) => [c.id, c]));
      for (const r of remote) {
        const tomb = deleted[r.id];
        if (tomb && tomb >= r.updatedAt) continue;
        const local = byId.get(r.id);
        if (!local || r.updatedAt > local.updatedAt) {
          byId.set(r.id, {
            ...r,
            messages: r.messages.map((m) => (m.status === "streaming" ? { ...m, status: "stopped" as const, phase: undefined } : m)),
          });
        }
      }
      for (const [id, ts] of Object.entries(deleted)) {
        const local = byId.get(id);
        if (local && local.updatedAt <= ts) byId.delete(id);
      }
      return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  return {
    ready,
    conversations,
    conversationsRef,
    activeId,
    activeConversation,
    settings,
    createConversation,
    branchConversation,
    startNewChat,
    selectConversation,
    updateConversation,
    updateMessage,
    deleteConversation,
    renameConversation,
    togglePin,
    clearAllConversations,
    updateSettings,
    addMemory,
    removeMemory,
    mergeRemote,
  };
}
