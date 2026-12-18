import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cleanMath } from "../helpers/mathText";
import { CodeBlock } from "./CodeBlock";
import { ChatFigure } from "./ChatFigure";
import { ChatChart, parseChartSpec } from "./ChatChart";
import { FlowDiagram, parseFlow } from "./FlowDiagram";
import { splitChat } from "../helpers/chatMarkup";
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
    if (match?.[1] === "flow") {
      const steps = parseFlow(text);
      if (steps) return <FlowDiagram steps={steps} />;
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

const MAX_PICS = 12; // pictures per answer

export const MarkdownContent = memo(({ content, className }: MarkdownContentProps) => {
  const segs = splitChat(cleanMath(content));
  let pics = 0;
  const md = (text: string, key: string | number) => (
    <ReactMarkdown key={key} remarkPlugins={remarkPlugins} components={components as any}>
      {text}
    </ReactMarkdown>
  );
  return (
    <div className={`${styles.prose} ${className ?? ""}`}>
      {segs.map((p, i) => {
        if (p.kind === "md") return md(p.md, i);
        const show = pics++ < MAX_PICS;
        if (p.kind === "img") return show ? <div key={i} style={{ margin: "10px 0" }}><ChatFigure term={p.term} /></div> : null;
        return (
          <div key={i} style={{ display: "flex", gap: 14, alignItems: "flex-start", margin: "14px 0" }}>
            {show && <ChatFigure term={p.term} />}
            <div style={{ flex: 1, minWidth: 0 }}>{md(p.body, "b")}</div>
          </div>
        );
      })}
    </div>
  );
});

MarkdownContent.displayName = "MarkdownContent";
