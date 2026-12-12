import type { ReactNode } from "react";

export const LegalPage = ({ title, children }: { title: string; children: ReactNode }) => (
  <div style={{ minHeight: "100vh", background: "var(--background, #f3faff)", color: "var(--foreground, #10263a)" }}>
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px 64px", lineHeight: 1.65, fontFamily: "system-ui, sans-serif" }}>
      <a href="/" style={{ color: "#1d8fd1", fontWeight: 600, textDecoration: "none" }}>← Back to Smith</a>
      <h1 style={{ margin: "18px 0 4px", fontSize: "1.9rem" }}>{title}</h1>
      <p style={{ opacity: 0.65, marginTop: 0 }}>Last updated: December 2026</p>
      {children}
    </main>
  </div>
);
