// Backup web search for when Gemini's built-in Google search is rate limited or down.
// Order: Tavily (if a free TAVILY_API_KEY is set) -> DuckDuckGo -> Wikipedia (always available, no key).
import { getEnv } from "./env";
import type { ToolSource } from "./smithTools";

type Found = { output: unknown; sources: ToolSource[] };
const UA = "Mozilla/5.0 (compatible; SmithAI/1.0; +https://smith.adultsomto.workers.dev)";
const today = () => new Date().toISOString().slice(0, 10);

async function timed(url: string, init: RequestInit = {}, ms = 7000): Promise<Response> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: c.signal, headers: { "User-Agent": UA, ...(init.headers ?? {}) } });
  } finally {
    clearTimeout(t);
  }
}

const clean = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

async function tavily(query: string): Promise<Found | null> {
  const key = getEnv("TAVILY_API_KEY");
  if (!key) return null;
  const res = await timed("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: 6, include_answer: true, search_depth: "basic" }),
  });
  if (!res.ok) throw new Error(`tavily ${res.status}`);
  const data: any = await res.json();
  const results: any[] = data?.results ?? [];
  if (results.length === 0 && !data?.answer) return null;
  const sources: ToolSource[] = results.filter((r) => r?.url).map((r) => ({ url: String(r.url), title: String(r.title || r.url), snippet: clean(String(r.content ?? "")).slice(0, 220), checked: today() }));
  return {
    output: { query, answer: data?.answer ?? undefined, results: results.map((r) => ({ title: r.title, url: r.url, text: clean(String(r.content ?? "")).slice(0, 600) })) },
    sources,
  };
}

async function duckduckgo(query: string): Promise<Found | null> {
  const res = await timed(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { headers: { Accept: "text/html" } });
  if (!res.ok) throw new Error(`duckduckgo ${res.status}`);
  const html = await res.text();
  const items: { title: string; url: string; text: string }[] = [];
  const blocks = html.split(/(?=<a[^>]+class="result__a")/).slice(1);
  for (const block of blocks) {
    if (items.length >= 6) break;
    const link = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    if (!link) continue;
    let url = link[1].replace(/&amp;/g, "&");
    const u = /[?&]uddg=([^&]+)/.exec(url);
    if (u) url = decodeURIComponent(u[1]);
    else if (url.startsWith("//")) url = `https:${url}`;
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com/.test(url)) continue;
    const snip = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    items.push({ title: clean(link[2]), url, text: clean(snip?.[1] ?? "") });
  }
  if (items.length === 0) return null;
  return {
    output: { query, note: "Search results from several websites. Compare them and say when they disagree.", results: items.map((i) => ({ title: i.title, url: i.url, text: i.text })) },
    sources: items.map((i) => ({ url: i.url, title: i.title, snippet: i.text.slice(0, 220), checked: today() })),
  };
}

async function wikipedia(query: string): Promise<Found | null> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=4&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=800&format=json&origin=*`;
  const res = await timed(url);
  if (!res.ok) throw new Error(`wikipedia ${res.status}`);
  const data: any = await res.json();
  const pages: any[] = Object.values(data?.query?.pages ?? {}).sort((a: any, b: any) => (a.index ?? 9) - (b.index ?? 9));
  if (pages.length === 0) return null;
  return {
    output: { query, note: "Only Wikipedia was reachable. Say clearly that this is a single source and is not a full fact-check.", results: pages.map((p) => ({ title: p.title, url: p.fullurl, text: String(p.extract ?? "").slice(0, 800) })) },
    sources: pages.filter((p) => p.fullurl).map((p) => ({ url: String(p.fullurl), title: `${p.title} (Wikipedia)`, snippet: clean(String(p.extract ?? "")).slice(0, 220), checked: today() })),
  };
}

/** Tries each backup in turn; returns null when none produced results. Never throws. */
export async function fallbackSearch(query: string): Promise<Found | null> {
  for (const step of [tavily, duckduckgo, wikipedia]) {
    try {
      const found = await step(query);
      if (found) return found;
    } catch (err) {
      console.error("backup search step failed", step.name, err instanceof Error ? err.message : err);
    }
  }
  return null;
}
