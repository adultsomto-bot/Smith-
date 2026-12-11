import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

/** Keeps one broken admin tab from blanking the whole dashboard, and says what went wrong. */
export class AdminBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("admin tab crashed", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: "1rem", borderRadius: "0.75rem", border: "1px solid var(--border)", background: "var(--card, #fff)", color: "var(--foreground, #111)", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
        <strong>This part of the dashboard hit a problem.</strong>
        <span style={{ fontSize: "0.85rem", overflowWrap: "anywhere" }}>{this.state.error.message || "Unknown error"}</span>
        <button type="button" onClick={() => this.setState({ error: null })} style={{ alignSelf: "flex-start", padding: "0.45rem 0.9rem", borderRadius: "999px", border: "1px solid var(--border)", background: "transparent", color: "inherit", cursor: "pointer" }}>
          Try again
        </button>
      </div>
    );
  }
}
