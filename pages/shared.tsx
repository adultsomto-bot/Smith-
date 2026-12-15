import { useEffect, useState } from "react";
import { MarkdownContent } from "../components/MarkdownContent";
import { postChatShare, type SharedChat } from "../endpoints/share/chat_POST.schema";

export default function SharedChatPage() {
  const [chat, setChat] = useState<SharedChat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("c") ?? "";
    postChatShare<SharedChat>({ op: "get", code })
      .then(setChat)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div style={{ minHeight: "100dvh", background: "var(--background, #f3faff)", color: "var(--foreground, #10263a)" }}>
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px 64px", fontFamily: "system-ui, sans-serif", lineHeight: 1.6 }}>
        <title>{chat ? `${chat.title} · Smith` : "Shared chat · Smith"}</title>
        <meta name="robots" content="noindex" />
        <a href="/" style={{ color: "#1d8fd1", fontWeight: 600, textDecoration: "none" }}>Open Smith</a>
        {error && <p>{error}</p>}
        {!chat && !error && <p>Loading…</p>}
        {chat && (
          <>
            <h1 style={{ fontSize: "1.5rem", margin: "14px 0 4px" }}>{chat.title}</h1>
            <p style={{ opacity: 0.65, marginTop: 0, fontSize: "0.85rem" }}>A chat shared from Smith. Read-only.</p>
            {chat.messages.map((m, i) => (
              <div
                key={i}
                style={{
                  margin: "12px 0",
                  padding: "10px 14px",
                  borderRadius: 16,
                  background: m.role === "user" ? "#d9effc" : "rgba(127,127,127,0.1)",
                  marginLeft: m.role === "user" ? "12%" : 0,
                  overflowWrap: "anywhere",
                }}
              >
                {m.role === "user" ? <span style={{ whiteSpace: "pre-wrap" }}>{m.content}</span> : <MarkdownContent content={m.content} />}
              </div>
            ))}
          </>
        )}
      </main>
    </div>
  );
}
