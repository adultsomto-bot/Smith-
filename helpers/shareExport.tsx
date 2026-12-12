import type { Conversation, Message } from "./useSmithStore";
import { exportConversation } from "./exportConversation";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A small Markdown to HTML converter, enough for chat answers (headings, bold, code, lists, quotes, paragraphs). */
export function mdToHtml(md: string): string {
  const out: string[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  let inCode = false;
  let list: "ul" | "ol" | null = null;
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const inline = (t: string) =>
    esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeList();
      out.push(inCode ? "</pre>" : "<pre>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(esc(line));
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
    } else if (ul || ol) {
      const kind = ul ? "ul" : "ol";
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((ul ?? ol)![1])}</li>`);
    } else if (/^>\s?/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ""))}</blockquote>`);
    } else if (line.trim() === "") {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  if (inCode) out.push("</pre>");
  return out.join("\n");
}

const STYLE = `body{font-family:Calibri,Arial,sans-serif;line-height:1.55;color:#10263a;max-width:760px;margin:24px auto;padding:0 16px}
h1{color:#1d8fd1}h2,h3,h4{margin:1.2em 0 .3em}.who{font-weight:700;color:#1d8fd1;margin-top:1.4em;font-size:1.05em}.who.you{color:#5d7a92}
pre{background:#f1f6fa;padding:10px 12px;border-radius:8px;white-space:pre-wrap;font-family:Consolas,monospace;font-size:.9em}
code{background:#f1f6fa;padding:1px 4px;border-radius:4px;font-family:Consolas,monospace}blockquote{border-left:3px solid #9cd3f5;margin:.6em 0;padding-left:12px;color:#456}
.foot{margin-top:2em;color:#789;font-size:.85em;border-top:1px solid #dde;padding-top:8px}`;

function toHtml(c: Conversation): string {
  const parts = c.messages
    .filter((m) => m.content.trim())
    .map((m) => `<div class="who ${m.role === "user" ? "you" : ""}">${m.role === "user" ? "You" : "Smith"}</div>${mdToHtml(m.content)}`);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>${STYLE}</style></head><body><h1>${esc(c.title)}</h1>${parts.join("\n")}<div class="foot">Exported from Smith · ${new Date().toLocaleDateString()}</div></body></html>`;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const safeName = (c: Conversation) => c.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "smith-chat";

/** A Word file (opens in Word, Google Docs and WPS). */
export function exportWord(c: Conversation): void {
  download(new Blob(["﻿", toHtml(c)], { type: "application/msword" }), `${safeName(c)}.doc`);
}

/** Opens the print sheet, where "Save as PDF" makes a PDF. Returns false when the phone blocked the window. */
export function exportPdf(c: Conversation): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open();
  w.document.write(toHtml(c).replace("</body>", "<script>setTimeout(function(){window.print()},400)</script></body>"));
  w.document.close();
  return true;
}

export function chatAsText(c: Conversation): string {
  return (
    `${c.title}\n\n` +
    c.messages.filter((m) => m.content.trim()).map((m) => `${m.role === "user" ? "You" : "Smith"}: ${m.content.trim()}`).join("\n\n") +
    "\n\nShared from Smith " + location.origin
  );
}

/** Native share sheet when available, otherwise copies the text. Returns what happened. */
export async function shareChat(c: Conversation): Promise<"shared" | "copied" | "failed"> {
  const text = chatAsText(c);
  try {
    if (navigator.share) {
      await navigator.share({ title: c.title, text });
      return "shared";
    }
  } catch (e) {
    if ((e as { name?: string }).name === "AbortError") return "failed";
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** A link that opens Smith with a question ready to send (anyone tapping it can ask the same thing). */
export function questionLink(question: string): string {
  return `${location.origin}/?q=${encodeURIComponent(question.slice(0, 500))}`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.replace(/[*#`>_]/g, "").split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > width && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

/** Draws the latest question and answer as a picture card and shares or downloads it. */
export async function shareImage(c: Conversation): Promise<"shared" | "saved" | "failed"> {
  const reply = [...c.messages].reverse().find((m): m is Message => m.role === "assistant" && !!m.content.trim());
  if (!reply) return "failed";
  const asked = [...c.messages].slice(0, c.messages.indexOf(reply)).reverse().find((m) => m.role === "user");
  const W = 1080;
  const pad = 70;
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = "36px system-ui, sans-serif";
  const answerLines = wrap(measure, reply.content.trim().slice(0, 1400), W - pad * 2).slice(0, 26);
  const askLines = asked ? wrap(measure, asked.content.trim().slice(0, 300), W - pad * 2).slice(0, 4) : [];
  const H = pad * 2 + 90 + (askLines.length ? askLines.length * 48 + 40 : 0) + answerLines.length * 50 + 90;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#e9f6ff");
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  let y = pad + 30;
  ctx.fillStyle = "#3db2f0";
  ctx.font = "bold 44px system-ui, sans-serif";
  ctx.fillText("Smith", pad, y);
  y += 70;
  ctx.font = "36px system-ui, sans-serif";
  if (askLines.length) {
    ctx.fillStyle = "#5d7a92";
    for (const l of askLines) {
      ctx.fillText(l, pad, y);
      y += 48;
    }
    y += 30;
  }
  ctx.fillStyle = "#10263a";
  for (const l of answerLines) {
    ctx.fillText(l, pad, y);
    y += 50;
  }
  ctx.fillStyle = "#789";
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText(location.host, pad, H - pad / 2);
  const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return "failed";
  const file = new File([blob], "smith-answer.png", { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: c.title });
      return "shared";
    }
  } catch (e) {
    if ((e as { name?: string }).name === "AbortError") return "failed";
  }
  download(blob, "smith-answer.png");
  return "saved";
}

export { exportConversation as exportMarkdown };
