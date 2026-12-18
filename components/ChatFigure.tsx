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

// Looks are done a couple at a time with a pause between, so the free checker is not hit by 8 requests at once (that made most pictures fail).
let active = 0;
const waiting: (() => void)[] = [];
async function turn<T>(job: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await job(); } finally { active--; waiting.shift()?.(); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lookup(term: string, caption: string): Promise<Fig | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await turn(() => postFigure({ term, caption }));
    if (r.figure) return r.figure;
    if (!r.retry) return null; // really nothing reliable found
    await sleep(2500 * (attempt + 1)); // checker was busy: try again shortly
  }
  return null;
}

function fetchFig(term: string, caption: string): Promise<Fig | null> {
  const k = term.toLowerCase();
  if (mem.has(k)) return Promise.resolve(mem.get(k)!);
  const stored = load()[k];
  if (stored) { mem.set(k, stored); return Promise.resolve(stored); }
  let p = pending.get(k);
  if (!p) {
    p = lookup(term, caption).then((f) => {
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
  const first = term.split("|")[0].trim().toLowerCase();
  const [fig, setFig] = useState<Fig | null | undefined>(mem.get(first) ?? undefined);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    let live = true;
    // "main name | other name": if the first name finds no reliable picture, the other name is tried, so more items get a picture.
    const names = term.split("|").map((x) => x.trim()).filter((x) => x.length >= 3).slice(0, 3);
    (async () => {
      let f: Fig | null = null;
      for (const n of names) { f = await fetchFig(n, ""); if (f) break; }
      if (live) setFig(f);
    })();
    return () => { live = false; };
  }, [term]);
  if (fig === undefined) return <div style={{ ...box, background: "rgba(127,127,127,.14)" }} aria-label={`Finding a picture of ${term}`} />;
  if (!fig || !ok) return null; // nothing reliable found: show nothing, the text carries on without a picture
  return (
    <a href={fig.page} target="_blank" rel="noopener noreferrer" title={`${term} · ${fig.credit}`} style={box}>
      <img src={fig.url} alt={term} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
    </a>
  );
}
