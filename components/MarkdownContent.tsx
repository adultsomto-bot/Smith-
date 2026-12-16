import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cleanMath } from "../helpers/mathText";
import { CodeBlock } from "./CodeBlock";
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

export const MarkdownContent = memo(({ content, className }: MarkdownContentProps) => (
  <div className={`${styles.prose} ${className ?? ""}`}>
    <ReactMarkdown remarkPlugins={remarkPlugins} components={components as any}>
      {cleanMath(content)}
    </ReactMarkdown>
  </div>
));

MarkdownContent.displayName = "MarkdownContent";
