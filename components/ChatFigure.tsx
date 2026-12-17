import { useEffect, useState } from "react";
import { postFigure, type FigureResult } from "../endpoints/figure_POST.schema";

type Fig = NonNullable<FigureResult["figure"]>;
const mem = new Map<string, Fig | null>();
const pending = new Map<string, Promise<Fig | null>>();
const KEY = "smith.figcache";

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
      const f = r.figure ? { ...r.figure, caption } : null;
      if (f) { mem.set(k, f); save(k, f); }
      pending.delete(k);
      return f;
    }).catch(() => { pending.delete(k); return null; });
    pending.set(k, p);
  }
  return p;
}

/** A reference picture inside a chat answer. Shows nothing while loading or if no good match exists. */
export function ChatFigure({ term, caption }: { term: string; caption: string }) {
  const [fig, setFig] = useState<Fig | null>(mem.get(term.toLowerCase()) ?? null);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let live = true;
    fetchFig(term, caption).then((f) => live && setFig(f));
    return () => { live = false; };
  }, [term, caption]);
  if (!fig || !ok) return null;
  return (
    <figure style={{ margin: "12px 0", padding: 8, borderRadius: 12, border: "1px solid rgba(127,127,127,.25)", background: "rgba(127,127,127,.06)" }}>
      <a href={fig.page} target="_blank" rel="noopener noreferrer">
        <img src={fig.url} alt={caption || term} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} style={{ width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 8, display: "block", background: "#fff" }} />
      </a>
      {caption && <figcaption style={{ marginTop: 8, fontSize: 14 }}><strong>Look at: </strong>{caption}</figcaption>}
      <div style={{ marginTop: 4, fontSize: 11.5, opacity: 0.65 }}>{fig.credit}</div>
    </figure>
  );
}
