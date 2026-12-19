import { workspaceContext } from "./workspace";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AUTH_QUERY_KEY } from "./useAuth";
import { useAppConfig } from "./useAppConfig";
import { streamSmithReply } from "./streamSmithReply";
import { postTitle } from "../endpoints/title_POST.schema";
import type { InputType as ChatInput } from "../endpoints/chat_POST.schema";
import { makeId } from "./makeId";
import { extractFollowups, visibleText } from "./followups";
import { EXPLAIN_IN, type Attachment, type Message, type useSmithStore } from "./useSmithStore";

type Store = ReturnType<typeof useSmithStore>;
export type QuickActionName = NonNullable<ChatInput["quickAction"]>;

const ATTACHMENT_BUDGET = 4_000_000; // characters of base64/text sent per request
const MAX_HISTORY = 40;
/** Only this many of the newest messages carry their photos and PDFs. */
const RECENT_WITH_FILES = 6;

function fallbackTitle(text: string): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
  return words ? words.slice(0, 48) : "New chat";
}

function buildRequestMessages(messages: Message[], lowData = false, limit = MAX_HISTORY): ChatInput["messages"] {
  const usable = messages
    .filter((m) => m.role === "user" || (m.status !== "error" && m.content.trim().length > 0))
    .slice(lowData ? -Math.min(10, limit) : -limit);
  let budget = lowData ? 1_500_000 : ATTACHMENT_BUDGET;
  const result: ChatInput["messages"] = new Array(usable.length);
  // Newest messages get first claim on the attachment budget.
  for (let i = usable.length - 1; i >= 0; i--) {
    const m = usable[i];
    // Photos and PDFs from older turns are not sent again: it makes every reply slower, and Smith's earlier
    // answers already carry what mattered. Only the newest few messages keep their files.
    const recent = i >= usable.length - RECENT_WITH_FILES;
    const attachments = (m.attachments ?? []).map((a) => {
      if (!recent && (a.kind === "image" || a.kind === "pdf")) return { kind: a.kind, name: a.name, mime: a.mime };
      const weight = (a.dataUrl?.length ?? 0) + (a.text?.length ?? 0);
      if (weight > budget) return { kind: a.kind, name: a.name, mime: a.mime };
      budget -= weight;
      return { kind: a.kind, name: a.name, mime: a.mime, dataUrl: a.dataUrl, text: a.text };
    });
    result[i] = {
      role: m.role,
      content: m.content,
      ...(attachments.length > 0 ? { attachments } : {}),
    };
  }
  return result;
}

export function useSmithChat(store: Store, onReplyComplete?: (messageId: string, text: string) => void) {
  const queryClient = useQueryClient();
  const appConfig = useAppConfig();
  const appConfigRef = useRef(appConfig);
  appConfigRef.current = appConfig;
  const [streamingConversationId, setStreamingConversationId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const storeRef = useRef(store);
  storeRef.current = store;
  const completeRef = useRef(onReplyComplete);
  completeRef.current = onReplyComplete;

  useEffect(() => () => abortRef.current?.abort(), []);

  const runReply = useCallback(async (conversationId: string, assistantId: string, history: Message[], quickAction?: QuickActionName, attempt = 0): Promise<void> => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStreamingConversationId(conversationId);

    const { settings, updateMessage } = storeRef.current;
    let pending = "";
    let raw = "";
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      timer = null;
      if (!pending) return;
      raw += pending;
      pending = "";
      const shown = visibleText(raw);
      updateMessage(conversationId, assistantId, (m) => ({ ...m, content: shown }));
    };
    const schedule = () => {
      if (timer == null) timer = setTimeout(flush, 45);
    };
    const finish = (patch: Partial<Message>) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      flush();
      updateMessage(conversationId, assistantId, (m) => ({ ...m, phase: undefined, ...patch }));
    };

    let succeeded = false;
    // A busy or dropped connection before any text arrived is tried once more, quietly.
    let retry = false;

    try {
      const body: ChatInput = {
        messages: buildRequestMessages(history, settings.lowData, appConfigRef.current?.chatHistoryLimit ?? MAX_HISTORY),
        mode: settings.mode,
        webSearch: (settings.webSearch || quickAction === "factcheck") && !settings.lowData,
        ...(quickAction ? { quickAction } : {}),
        profile: {
          name: settings.name.trim() || undefined,
          instructions: [settings.instructions.trim(), EXPLAIN_IN.find((x) => x.id === settings.explainIn)?.rule ?? ""].filter(Boolean).join("\n").slice(0, 2000) || undefined,
          persona: settings.persona,
          style: settings.style,
          memories: settings.memories.map((m) => m.text),
          ...workspaceContext(),
        },
        clientTime: {
          iso: new Date().toISOString(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos",
        },
      };

      let finished = false;
      for await (const event of streamSmithReply(body, controller.signal)) {
        switch (event.type) {
          case "status":
            updateMessage(conversationId, assistantId, (m) => ({
              ...m,
              phase: event.status,
              ...(event.status === "searching"
                ? { usedSearch: true, searchQuery: event.query ?? m.searchQuery }
                : {}),
              ...(event.status === "fetching" ? { statusLabel: event.label } : {}),
            }));
            break;
          case "mode":
            updateMessage(conversationId, assistantId, (m) => ({ ...m, mode: event.mode }));
            break;
          case "delta":
            pending += event.text;
            schedule();
            break;
          case "sources":
            flush();
            updateMessage(conversationId, assistantId, (m) => ({ ...m, sources: event.sources }));
            break;
          case "image":
            flush();
            updateMessage(conversationId, assistantId, (m) => ({
              ...m,
              images: [...(m.images ?? []), { id: event.id, dataUrl: event.dataUrl, caption: event.caption, url: event.url }],
            }));
            break;
          case "memory":
            storeRef.current.addMemory(event.fact);
            updateMessage(conversationId, assistantId, (m) => ({
              ...m,
              remembered: [...(m.remembered ?? []), event.fact],
            }));
            break;
          case "done":
            finished = true;
            succeeded = true;
            flush();
            {
              const parsed = extractFollowups(raw);
              finish({
                status: "done",
                incomplete: event.incomplete ? true : undefined,
                ...(parsed.followups.length > 0 ? { followups: parsed.followups, content: parsed.text } : {}),
              });
            }
            // "Do not reply": the hidden marker becomes a truly empty reply.
            updateMessage(conversationId, assistantId, (m) =>
              m.content.trim() === "[[NO_REPLY]]" ? { ...m, content: "" } : m,
            );
            break;
          case "error":
            finished = true;
            if (attempt === 0 && !raw && !pending && (event.code === "BUSY" || event.code === "OUT_OF_CREDITS")) {
              retry = true;
              break;
            }
            // The session ended or the account was paused: send the person back to the sign-in screen.
            if (event.code === "AUTH_REQUIRED" || event.code === "SUSPENDED") {
              void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
            }
            finish({ status: "error", error: event.message, errorCode: event.code });
            break;
        }
      }
      if (!finished) {
        succeeded = true;
        finish({ status: "done" });
      }
    } catch (err) {
      if ((err as { name?: string } | null)?.name === "AbortError" || controller.signal.aborted) {
        finish({ status: "stopped" });
      } else if (attempt === 0 && !raw && !pending) {
        retry = true;
      } else {
        console.error("Reply failed", err);
        finish({
          status: "error",
          error: "Couldn't reach Smith. Check your connection and try again.",
        });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreamingConversationId(null);
    }

    if (retry) {
      // Keep the Stop button working during the short wait.
      const wait = new AbortController();
      abortRef.current = wait;
      setStreamingConversationId(conversationId);
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 4000);
        wait.signal.addEventListener("abort", () => {
          clearTimeout(t);
          resolve();
        });
      });
      if (abortRef.current !== wait || wait.signal.aborted) {
        if (abortRef.current === wait) abortRef.current = null;
        setStreamingConversationId(null);
        finish({ status: wait.signal.aborted ? "stopped" : "error", error: wait.signal.aborted ? undefined : "Smith is very busy right now. Please try again in a minute." });
        return;
      }
      abortRef.current = null;
      return runReply(conversationId, assistantId, history, quickAction, 1);
    }

    if (!succeeded) return;

    // Reply finished: hand the text to listeners and name the chat after its first exchange.
    const conversation = storeRef.current.conversationsRef.current.find((c) => c.id === conversationId);
    const reply = conversation?.messages.find((m) => m.id === assistantId);
    if (!conversation || !reply || !reply.content.trim()) return;
    // A finished reply counts as the latest activity (keeps chat order and cloud sync accurate).
    storeRef.current.updateConversation(conversationId, (c) => ({ ...c, updatedAt: Date.now() }));
    completeRef.current?.(assistantId, reply.content);

    if (!conversation.titled && conversation.messages.length <= 2) {
      const userText = conversation.messages.find((m) => m.role === "user")?.content ?? "";
      try {
        const { title } = await postTitle({
          userText: userText || conversation.messages[0]?.attachments?.[0]?.name || "Attachment",
          assistantText: reply.content.slice(0, 3000),
        });
        if (title.trim()) {
          storeRef.current.updateConversation(conversationId, (c) => (c.titled ? c : { ...c, title: title.trim(), titled: true }));
        }
      } catch {
        // the first-words title already in place is fine
      }
    }
  }, []);

  const makeAssistant = useCallback((): Message => {
    const { settings } = storeRef.current;
    return {
      id: makeId(),
      role: "assistant",
      content: "",
      createdAt: Date.now(),
      status: "streaming",
      phase: "thinking",
      mode: settings.mode,
    };
  }, []);

  const send = useCallback(
    async (text: string, attachments: Attachment[], quickAction?: QuickActionName) => {
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;
      if (abortRef.current) return;

      const s = storeRef.current;
      const conversationId = s.activeId ?? s.createConversation();
      const existing = s.conversationsRef.current.find((c) => c.id === conversationId)?.messages ?? [];

      const userMessage: Message = {
        id: makeId(),
        role: "user",
        content: trimmed,
        createdAt: Date.now(),
        ...(attachments.length > 0 ? { attachments } : {}),
      };
      const assistantMessage = makeAssistant();

      s.updateConversation(conversationId, (c) => ({
        ...c,
        title: c.messages.length === 0 ? fallbackTitle(trimmed || attachments[0]?.name || "") : c.title,
        updatedAt: Date.now(),
        messages: [...c.messages, userMessage, assistantMessage],
      }));

      await runReply(conversationId, assistantMessage.id, [...existing, userMessage], quickAction);
    },
    [makeAssistant, runReply],
  );

  const regenerate = useCallback(
    async (assistantMessageId: string) => {
      if (abortRef.current) return;
      const s = storeRef.current;
      const conversation = s.activeConversation;
      if (!conversation) return;
      const index = conversation.messages.findIndex((m) => m.id === assistantMessageId);
      if (index < 1) return;
      const history = conversation.messages.slice(0, index);
      const assistantMessage = makeAssistant();
      s.updateConversation(conversation.id, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...history, assistantMessage],
      }));
      await runReply(conversation.id, assistantMessage.id, history);
    },
    [makeAssistant, runReply],
  );

  const editAndResend = useCallback(
    async (userMessageId: string, newText: string) => {
      if (abortRef.current) return;
      const s = storeRef.current;
      const conversation = s.activeConversation;
      if (!conversation) return;
      const index = conversation.messages.findIndex((m) => m.id === userMessageId);
      if (index < 0) return;
      const edited: Message = { ...conversation.messages[index], content: newText.trim() };
      if (!edited.content && !edited.attachments?.length) return;
      const history = [...conversation.messages.slice(0, index), edited];
      const assistantMessage = makeAssistant();
      s.updateConversation(conversation.id, (c) => ({
        ...c,
        updatedAt: Date.now(),
        messages: [...history, assistantMessage],
      }));
      await runReply(conversation.id, assistantMessage.id, history);
    },
    [makeAssistant, runReply],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  return { streamingConversationId, isStreaming: streamingConversationId !== null, send, regenerate, editAndResend, stop };
}
