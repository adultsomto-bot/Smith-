import { useEffect, useState } from "react";
import { postFigure, type FigureResult } from "../endpoints/figure_POST.schema";

type Fig = NonNullable<FigureResult["figure"]>;
const mem = new Map<string, Fig | null>();
const pending = new Map<string, Promise<Fig | null>>();
const KEY = "smith.figcache2";

function load(): Record<string, Fig | null> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
}
function save(k: string, v: Fig | null) {
  // Only found pictures are kept, so a miss can be retried later. Newest 60.
  if (!v) return;
  try {
    const all = load();
    all[k] = v;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 60))) delete all[old];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage may be unavailable */ }
}

function fetchFig(term: string, caption: string): Promise<Fig | null> {
  const k = term.toLowerCase();
  if (mem.has(k)) return Promise.resolve(mem.get(k)!);
  const stored = load()[k];
  if (stored) { mem.set(k, stored); return Promise.resolve(stored); }
  let p = pending.get(k);
  if (!p) {
    p = postFigure({ term, caption }).then((r) => {
      const f = r.figure ?? null;
      if (f) { mem.set(k, f); save(k, f); }
      pending.delete(k);
      return f;
    }).catch(() => { pending.delete(k); return null; });
    pending.set(k, p);
  }
  return p;
}

/** A reference picture inside a chat answer. Only shown after the picture has been checked. If none is found, says so and offers a search. */
export function ChatFigure({ term }: { term: string; caption?: string }) {
  const [fig, setFig] = useState<Fig | null | undefined>(mem.has(term.toLowerCase()) ? mem.get(term.toLowerCase()) : undefined);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let live = true;
    fetchFig(term, "").then((f) => live && setFig(f));
    return () => { live = false; };
  }, [term]);
  if (fig === undefined) return <p style={{ margin: "8px 0", fontSize: 13, opacity: 0.6 }}>Finding a picture of {term}…</p>;
  if (!fig || !ok)
    return (
      <p style={{ margin: "8px 0", fontSize: 13.5, opacity: 0.8 }}>
        No reliable picture of “{term}” found.{" "}
        <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}`} target="_blank" rel="noopener noreferrer">Search images</a>
      </p>
    );
  return (
    <figure style={{ margin: "12px 0", padding: 8, borderRadius: 12, border: "1px solid rgba(127,127,127,.25)", background: "rgba(127,127,127,.06)" }}>
      <a href={fig.page} target="_blank" rel="noopener noreferrer">
        <img src={fig.url} alt={term} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} style={{ width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 8, display: "block", background: "#fff" }} />
      </a>
      <figcaption style={{ marginTop: 8, fontSize: 14 }}><strong>{term}</strong></figcaption>
      <div style={{ marginTop: 4, fontSize: 11.5, opacity: 0.65 }}>{fig.credit}</div>
    </figure>
  );
}
