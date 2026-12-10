import { useMemo, useState } from "react";
import { Check, ChevronDown, Code2, Copy, Download, Eye, Maximize2, RefreshCw, WrapText } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import sql from "highlight.js/lib/languages/sql";
import java from "highlight.js/lib/languages/java";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import go from "highlight.js/lib/languages/go";
import rust from "highlight.js/lib/languages/rust";
import ruby from "highlight.js/lib/languages/ruby";
import php from "highlight.js/lib/languages/php";
import yaml from "highlight.js/lib/languages/yaml";
import markdown from "highlight.js/lib/languages/markdown";
import diff from "highlight.js/lib/languages/diff";
import swift from "highlight.js/lib/languages/swift";
import kotlin from "highlight.js/lib/languages/kotlin";
import ini from "highlight.js/lib/languages/ini";
import styles from "./CodeBlock.module.css";

const LANGUAGES: Record<string, any> = {
  javascript, typescript, python, bash, json, css, xml, sql, java, c, cpp, csharp, go, rust, ruby, php, yaml, markdown, diff, swift, kotlin, ini,
};
for (const [name, def] of Object.entries(LANGUAGES)) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, def);
}

const ALIASES: Record<string, string> = {
  jsonc: "json",
  vue: "xml",
  svelte: "xml",
  shell: "bash",
  powershell: "bash",
  ps1: "bash",
  dockerfile: "bash",
  env: "ini",
  toml: "ini",
  jsx: "javascript",
  tsx: "typescript",
  "c++": "cpp",
  "c#": "csharp",
  golang: "go",
  kt: "kotlin",
  md: "markdown",
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

interface CodeBlockProps {
  code: string;
  language?: string;
}

const EXTENSIONS: Record<string, string> = {
  javascript: "js", js: "js", jsx: "jsx", typescript: "ts", ts: "ts", tsx: "tsx", python: "py", py: "py",
  html: "html", htm: "html", css: "css", json: "json", jsonc: "json", bash: "sh", sh: "sh", shell: "sh",
  powershell: "ps1", sql: "sql", java: "java", c: "c", cpp: "cpp", "c++": "cpp", csharp: "cs", "c#": "cs",
  go: "go", golang: "go", rust: "rs", ruby: "rb", php: "php", yaml: "yml", yml: "yml", markdown: "md",
  md: "md", swift: "swift", kotlin: "kt", kt: "kt", xml: "xml", svg: "svg", toml: "toml", dockerfile: "Dockerfile",
};

const COLLAPSE_AFTER_LINES = 28;

function isPreviewable(language: string | undefined, code: string): "html" | "svg" | null {
  const lang = (language ?? "").toLowerCase();
  const head = code.trimStart().slice(0, 200).toLowerCase();
  if (lang === "svg" || (lang === "xml" && head.startsWith("<svg"))) return "svg";
  if (lang === "html" || lang === "htm") return "html";
  if (!lang && (head.startsWith("<!doctype html") || head.startsWith("<html"))) return "html";
  return null;
}

function buildPreviewDocument(kind: "html" | "svg", code: string): string {
  if (kind === "svg") {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%}body{display:grid;place-items:center;background:#fff}svg{max-width:100%;max-height:100vh}</style></head><body>${code}</body></html>`;
  }
  return code;
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const SANDBOX = "allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock";

export const CodeBlock = ({ code, language }: CodeBlockProps) => {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<"code" | "preview">("code");
  const [snapshot, setSnapshot] = useState("");
  const [fullscreen, setFullscreen] = useState(false);

  const lineCount = useMemo(() => code.split("\n").length, [code]);
  const collapsible = lineCount > COLLAPSE_AFTER_LINES && !expanded;
  const previewKind = useMemo(() => isPreviewable(language, code), [language, code]);

  const openPreview = () => {
    // The preview runs a snapshot of the code, so it does not flicker while a reply is still streaming in.
    setSnapshot(buildPreviewDocument(previewKind ?? "html", code));
    setView("preview");
  };

  const handleDownload = () => {
    const key = (language ?? "").toLowerCase();
    const ext = EXTENSIONS[key] ?? "txt";
    const name = ext === "html" ? "index.html" : ext === "Dockerfile" ? "Dockerfile" : `smith-code.${ext}`;
    downloadText(name, code);
  };

  const html = useMemo(() => {
    const key = language ? (ALIASES[language.toLowerCase()] ?? language.toLowerCase()) : undefined;
    if (key && hljs.getLanguage(key)) {
      try {
        return hljs.highlight(code, { language: key, ignoreIllegals: true }).value;
      } catch {
        // fall through to plain text
      }
    }
    return escapeHtml(code);
  }, [code, language]);

  const handleCopy = async () => {
    if (await copyText(code)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className={styles.block}>
      <div className={styles.header}>
        <span className={styles.language}>{language || "text"}</span>
        <div className={styles.actions}>
          {previewKind && (
            <div className={styles.seg} role="group" aria-label="View">
              <button
                type="button"
                className={`${styles.segBtn} ${view === "code" ? styles.segOn : ""}`}
                onClick={() => setView("code")}
              >
                <Code2 size={13} /> Code
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${view === "preview" ? styles.segOn : ""}`}
                onClick={openPreview}
              >
                <Eye size={13} /> Preview
              </button>
            </div>
          )}
          {view === "preview" ? (
            <>
              <button type="button" className={styles.copy} onClick={openPreview} aria-label="Reload preview">
                <RefreshCw size={13} />
                <span className={styles.label}>Reload</span>
              </button>
              <button type="button" className={styles.copy} onClick={() => setFullscreen(true)} aria-label="Open preview full screen">
                <Maximize2 size={13} />
                <span className={styles.label}>Full screen</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`${styles.copy} ${wrap ? styles.copyOn : ""}`}
              onClick={() => setWrap((v) => !v)}
              aria-pressed={wrap}
              aria-label="Wrap long lines"
            >
              <WrapText size={13} />
              <span className={styles.label}>Wrap</span>
            </button>
          )}
          <button type="button" className={styles.copy} onClick={handleDownload} aria-label="Download code as a file">
            <Download size={13} />
            <span className={styles.label}>Download</span>
          </button>
          <button type="button" className={styles.copy} onClick={handleCopy} aria-label="Copy code">
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span className={styles.label}>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      {view === "preview" ? (
        <div className={styles.previewWrap}>
          <iframe
            title="Live preview"
            className={styles.frame}
            sandbox={SANDBOX}
            srcDoc={snapshot}
            referrerPolicy="no-referrer"
          />
          <p className={styles.previewNote}>Running in an isolated sandbox. Nothing here can touch your chats.</p>
        </div>
      ) : (
        <div className={styles.codeWrap}>
          <pre className={`${styles.pre} ${wrap ? styles.wrapped : ""} ${collapsible ? styles.collapsed : ""}`}>
            <code dangerouslySetInnerHTML={{ __html: html }} />
          </pre>
          {collapsible && (
            <button type="button" className={styles.expand} onClick={() => setExpanded(true)}>
              <ChevronDown size={14} /> Show all {lineCount} lines
            </button>
          )}
        </div>
      )}

      {previewKind && (
        <Dialog open={fullscreen} onOpenChange={setFullscreen}>
          <DialogContent className={styles.fullDialog}>
            <DialogTitle className={styles.srOnly}>Live preview</DialogTitle>
            <DialogDescription className={styles.srOnly}>Full screen preview of the code from Smith</DialogDescription>
            <iframe
              title="Live preview, full screen"
              className={styles.fullFrame}
              sandbox={SANDBOX}
              srcDoc={snapshot}
              referrerPolicy="no-referrer"
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};
