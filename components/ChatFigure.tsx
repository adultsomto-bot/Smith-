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

const box = { width: 112, height: 112, flex: "none", borderRadius: 16, boxSizing: "border-box", background: "#fff", border: "1px solid rgba(127,127,127,.25)", overflow: "hidden", display: "grid", placeItems: "center" } as const;

/**
 * A small picture box (112px, rounded) for a chat answer. Only shown after the picture has been checked.
 * While loading it is a grey box; if nothing reliable is found it is a small "Search image" box, never a wrong picture.
 */
export function ChatFigure({ term }: { term: string; caption?: string }) {
  const [fig, setFig] = useState<Fig | null | undefined>(mem.has(term.toLowerCase()) ? mem.get(term.toLowerCase()) : undefined);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let live = true;
    fetchFig(term, "").then((f) => live && setFig(f));
    return () => { live = false; };
  }, [term]);
  if (fig === undefined) return <div style={{ ...box, background: "rgba(127,127,127,.14)" }} aria-label={`Finding a picture of ${term}`} />;
  if (!fig || !ok)
    return (
      <a href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}`} target="_blank" rel="noopener noreferrer" style={{ ...box, background: "transparent", border: "1px dashed rgba(127,127,127,.5)", textAlign: "center", fontSize: 12.5, padding: 8, textDecoration: "none", color: "inherit", opacity: 0.8 }}>
        No photo found.<br />Search image
      </a>
    );
  return (
    <a href={fig.page} target="_blank" rel="noopener noreferrer" title={`${term} · ${fig.credit}`} style={box}>
      <img src={fig.url} alt={term} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
    </a>
  );
}
