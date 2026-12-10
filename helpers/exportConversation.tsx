import type { Conversation } from "./useSmithStore";

function toMarkdown(conversation: Conversation): string {
  const lines: string[] = [`# ${conversation.title}`, "", `_Exported from Smith on ${new Date().toLocaleString()}_`, ""];
  for (const m of conversation.messages) {
    lines.push(`## ${m.role === "user" ? "You" : "Smith"}`, "");
    if (m.attachments?.length) {
      lines.push(`_Attached: ${m.attachments.map((a) => a.name).join(", ")}_`, "");
    }
    lines.push(m.content || "_(no text)_", "");
    if (m.sources?.length) {
      lines.push("**Sources**", "", ...m.sources.map((s) => `- [${s.title}](${s.url})`), "");
    }
  }
  return lines.join("\n");
}

/** Downloads the conversation as a Markdown file. */
export function exportConversation(conversation: Conversation): void {
  const blob = new Blob([toMarkdown(conversation)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = conversation.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "smith-chat";
  a.href = url;
  a.download = `${safe}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
