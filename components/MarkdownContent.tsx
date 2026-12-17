import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cleanMath } from "../helpers/mathText";
import { CodeBlock } from "./CodeBlock";
import { ChatFigure } from "./ChatFigure";
import { ChatChart, parseChartSpec } from "./ChatChart";
import styles from "./MarkdownContent.module.css";

interface MarkdownContentProps {
  content: string;
  className?: string;
}

const remarkPlugins = [remarkGfm];

const components = {
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className={styles.tableWrap}>
      <table>{children}</table>
    </div>
  ),
  pre: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  code: ({ className, children }: { className?: string; children?: React.ReactNode }) => {
    const match = /language-([\w+#-]+)/.exec(className ?? "");
    const text = String(children ?? "");
    if (match?.[1] === "chart") {
      const spec = parseChartSpec(text);
      if (spec) return <ChatChart spec={spec} />;
    }
    if (match || text.includes("\n")) {
      return <CodeBlock code={text.replace(/\n$/, "")} language={match?.[1]} />;
    }
    return <code className={styles.inlineCode}>{children}</code>;
  },
  // Remote images in a reply would load from third-party servers; show them as links instead.
  img: ({ src, alt }: { src?: string; alt?: string }) =>
    src ? (
      <a href={src} target="_blank" rel="noopener noreferrer">
        {alt || src}
      </a>
    ) : null,
};

const IMG_RE = /\[\[\s*IMAGE\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi;

export const MarkdownContent = memo(({ content, className }: MarkdownContentProps) => {
  // Hide a picture marker that is still being typed, then split the text at each finished marker.
  const text = cleanMath(content).replace(/\[\[\s*I(?:M(?:A(?:G(?:E)?)?)?)?[^\]]*$/i, "");
  const parts: ({ md: string } | { term: string; caption: string })[] = [];
  let last = 0;
  let shown = 0;
  for (const m of text.matchAll(IMG_RE)) {
    parts.push({ md: text.slice(last, m.index) });
    if (shown++ < 3) parts.push({ term: m[1], caption: m[2] ?? "" });
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push({ md: text.slice(last) });
  return (
    <div className={`${styles.prose} ${className ?? ""}`}>
      {parts.map((p, i) =>
        "term" in p ? (
          <ChatFigure key={i} term={p.term} caption={p.caption} />
        ) : p.md.trim() || parts.length === 1 ? (
          <ReactMarkdown key={i} remarkPlugins={remarkPlugins} components={components as any}>
            {p.md}
          </ReactMarkdown>
        ) : null,
      )}
    </div>
  );
});

MarkdownContent.displayName = "MarkdownContent";
