// Finds a real reference photo or diagram for a lesson. It tries several free sources in turn so a lesson almost never goes without
// a picture: Wikimedia Commons, Wikipedia article images, Openverse (open-licensed photos), NASA (space), and, if the owner has added
// free keys, Pixabay and Pexels. Every result is checked to really be about the thing asked for.
import { getEnv } from "./env";
export type Figure = { url: string; page: string; credit: string; caption: string; term: string };

const UA = "SmithAI/1.0 (student learning assistant; https://smith.adultsomto.workers.dev)";
const GENERIC = new Set(["block", "diagram", "system", "systems", "example", "examples", "concept", "process", "working", "work", "structure", "model", "basic", "general", "human", "people", "person", "chart", "graph", "figure", "schematic", "illustration", "labeled", "labelled", "parts", "part", "use", "used", "using", "types", "type", "simple", "overview"]);
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "for", "with", "to", "diagram", "photo", "picture", "image", "type", "types", "basic", "simple"]);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");
const strip = (h: unknown) => String(h ?? "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();

type Page = { title: string; index?: number; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; width?: number; extmetadata?: Record<string, { value?: string }> }[] };

async function fromCommons(q: string, caption: string): Promise<Figure | null> {
  const params = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrsearch: q, gsrlimit: "10",
    prop: "imageinfo", iiprop: "url|mime|size|extmetadata", iiurlwidth: "700", iiextmetadatafilter: "Artist|LicenseShortName|ImageDescription",
  });
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data: any = await res.json();
    const pages: Page[] = Object.values(data?.query?.pages ?? {});
    const want = words(q).map(stem);
    let best: { score: number; page: Page } | null = null;
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii?.thumburl || !/^image\/(jpeg|png|webp|svg\+xml)$/.test(ii.mime ?? "")) continue;
      if ((ii.width ?? 0) < 300) continue;
      const text = p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "") + " " + strip(ii.extmetadata?.ImageDescription?.value);
      if (!about(q, text)) continue; // must really be about the thing, not a loose match
      const hay = words(text).map(stem);
      const hits = want.filter((w) => hay.includes(w)).length;
      const score = hits * 10 - (p.index ?? 0) - (/\b(logo|icon|map|flag|stamp)\b/i.test(p.title) ? 15 : 0);
      if (!best || score > best.score) best = { score, page: p };
    }
    if (!best) return null;
    const ii = best.page.imageinfo![0];
    const artist = strip(ii.extmetadata?.Artist?.value).slice(0, 60);
    const lic = strip(ii.extmetadata?.LicenseShortName?.value).slice(0, 30);
    return {
      url: ii.thumburl!, page: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(best.page.title)}`,
      credit: [artist, lic, "Wikimedia Commons"].filter(Boolean).join(" · "), caption: caption.slice(0, 240), term: q,
    };
  } catch (err) {
    console.error("image search failed", q, err);
    return null;
  }
}

const getJson = async (url: string, headers: Record<string, string> = {}): Promise<any | null> => {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch (err) {
    console.error("image source failed", url.slice(0, 60), err);
    return null;
  }
};
// True only when the text really is about the searched thing: most of its specific words must appear.
// Generic words ("diagram", "system", "human") never count, so "block diagram" cannot match any block diagram.
export const about = (q: string, text: string) => {
  const sig = words(q).filter((w) => !GENERIC.has(w)).map(stem);
  if (sig.length === 0) return false;
  const hay = words(text).map(stem);
  const hits = sig.filter((w) => hay.includes(w)).length;
  return sig.length === 1 ? hits === 1 : hits >= Math.max(2, Math.ceil(sig.length * 0.6));
};
// A Wikipedia article title is short, so it counts when every specific word in it is in the search term ("Thermocouple" for
// "thermocouple temperature sensor"), but not when it brings in other words ("Human skin color" for "human skin nerve endings").
export const titleWithin = (q: string, title: string) => {
  const t = words(title).filter((w) => !GENERIC.has(w)).map(stem);
  const have = new Set(words(q).map(stem));
  // The article must also be about the term's main subject (its first specific word), so a broad title like "Color" never stands in for "resistor color code".
  const first = words(q).filter((w) => !GENERIC.has(w)).map(stem)[0];
  return t.length > 0 && t.every((w) => have.has(w)) && (!first || t.includes(first));
};
const BAD = /\b(logo|icon|flag|stamp|map of|coat of arms)\b/i;

async function fromWikipedia(q: string, caption: string): Promise<Figure | null> {
  const params = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrsearch: q, gsrlimit: "6", prop: "pageimages|info", piprop: "thumbnail", pithumbsize: "700", inprop: "url" });
  const data = await getJson(`https://en.wikipedia.org/w/api.php?${params}`);
  const pages: any[] = Object.values(data?.query?.pages ?? {});
  pages.sort((a, b) => (a.index ?? 9) - (b.index ?? 9));
  for (const p of pages) {
    const th = p.thumbnail;
    if (!th?.source || (th.width ?? 0) < 250 || BAD.test(th.source) || !(titleWithin(q, p.title) || about(q, p.title))) continue;
    return { url: th.source, page: p.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title)}`, credit: `Wikipedia: ${p.title}`, caption: caption.slice(0, 240), term: q };
  }
  return null;
}

async function fromOpenverse(q: string, caption: string): Promise<Figure | null> {
  const params = new URLSearchParams({ q, page_size: "12", license_type: "all-cc", mature: "false" });
  const data = await getJson(`https://api.openverse.org/v1/images/?${params}`);
  for (const r of data?.results ?? []) {
    const url = String(r.thumbnail ?? r.url ?? "");
    if (!/^https:\/\//.test(url) || (r.width ?? 0) < 300 || BAD.test(String(r.title)) || !about(q, `${r.title ?? ""} ${(r.tags ?? []).map((t: any) => t.name).join(" ")}`)) continue;
    const lic = r.license ? `CC ${String(r.license).toUpperCase()}${r.license_version ? " " + r.license_version : ""}` : "";
    return { url, page: String(r.foreign_landing_url ?? r.url ?? url), credit: [strip(r.creator).slice(0, 50), lic, r.source ? String(r.source) : "Openverse"].filter(Boolean).join(" · "), caption: caption.slice(0, 240), term: q };
  }
  return null;
}

async function fromNasa(q: string, caption: string): Promise<Figure | null> {
  if (!/\b(space|planet|moon|sun|star|galaxy|nebula|orbit|rocket|satellite|astronaut|mars|earth|solar|telescope|comet|asteroid|iss|nasa)\b/i.test(q)) return null;
  const data = await getJson(`https://images-api.nasa.gov/search?media_type=image&q=${encodeURIComponent(q)}`);
  for (const it of (data?.collection?.items ?? []).slice(0, 8)) {
    const d = it.data?.[0];
    const url = it.links?.find((l: any) => l.render === "image")?.href;
    if (!d || !url || !/^https:\/\//.test(url) || !about(q, `${d.title} ${d.keywords?.join(" ") ?? ""}`)) continue;
    return { url, page: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`, credit: `NASA${d.center ? " · " + d.center : ""}`, caption: caption.slice(0, 240), term: q };
  }
  return null;
}

// Optional: free keys the owner can add in Cloudflare. Without them these are simply skipped.
async function fromPixabay(q: string, caption: string): Promise<Figure | null> {
  const key = (getEnv("PIXABAY_API_KEY") ?? "").trim();
  if (!key) return null;
  const data = await getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&image_type=photo&safesearch=true&per_page=8`);
  for (const h of data?.hits ?? []) {
    if (!about(q, String(h.tags))) continue;
    return { url: String(h.webformatURL), page: String(h.pageURL), credit: `${strip(h.user)} · Pixabay`, caption: caption.slice(0, 240), term: q };
  }
  return null;
}
async function fromPexels(q: string, caption: string): Promise<Figure | null> {
  const key = (getEnv("PEXELS_API_KEY") ?? "").trim();
  if (!key) return null;
  const data = await getJson(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=8`, { Authorization: key });
  for (const p of data?.photos ?? []) {
    if (!about(q, `${p.alt ?? ""} ${String(p.url ?? "").replace(/-/g, " ")}`)) continue;
    return { url: String(p.src?.large ?? p.src?.medium), page: String(p.url), credit: `${strip(p.photographer).slice(0, 50)} · Pexels`, caption: caption.slice(0, 240), term: q };
  }
  return null;
}

const SOURCES = [fromCommons, fromWikipedia, fromOpenverse, fromNasa, fromPixabay, fromPexels];

/** Tries the full search term, then shorter versions of it, across every source (in priority order, looked up together). */
export async function findImage(term: string, caption: string): Promise<Figure | null> {
  const q = term.replace(/[^\p{L}\p{N} \-.]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 3) return null;
  // Only the full term, and, for long terms, the same term without its last word. Never loose single words.
  const w = q.split(" ");
  const variants = [q, w.length >= 5 ? w.slice(0, -1).join(" ") : ""].filter((v) => v.length >= 3);
  const work = (async () => {
    for (const v of variants) {
      const results = await Promise.all(SOURCES.map((src) => src(v, caption).catch(() => null)));
      const hit = results.find(Boolean);
      if (hit) return hit;
    }
    return null;
  })();
  return Promise.race([work, new Promise<null>((r) => setTimeout(() => r(null), 14_000))]);
}

/** Swaps every [[IMAGE: term | caption]] in a lesson for a [[FIG:n]] marker and looks the pictures up. Missing pictures simply vanish. */
export async function attachFigures(md: string): Promise<{ markdown: string; figs: Figure[] }> {
  const found: { term: string; caption: string }[] = [];
  const text = md.replace(/\[\[\s*IMAGE\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi, (_m, term: string, cap: string) => {
    if (found.length >= 4) return "";
    found.push({ term, caption: cap ?? "" });
    return `\n\n[[FIG:${found.length - 1}]]\n\n`;
  });
  const results = await Promise.all(found.map((f) => findImage(f.term, f.caption)));
  const figs: Figure[] = [];
  const map = new Map<number, number>();
  results.forEach((r, i) => { if (r) { map.set(i, figs.length); figs.push(r); } });
  const markdown = text.replace(/\[\[FIG:(\d+)\]\]/g, (_m, n: string) => (map.has(Number(n)) ? `[[FIG:${map.get(Number(n))}]]` : "")).replace(/\n{3,}/g, "\n\n");
  return { markdown, figs };
}
