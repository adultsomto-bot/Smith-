// Finds a real reference photo or diagram for a lesson. It tries several free sources in turn so a lesson almost never goes without
// a picture: Wikimedia Commons, Wikipedia article images, Openverse (open-licensed photos), NASA (space), and, if the owner has added
// free keys, Pixabay and Pexels. Every result is checked to really be about the thing asked for.
import { getEnv } from "./env";
export type Figure = { url: string; page: string; credit: string; caption: string; term: string; label?: string };

const UA = "SmithAI/1.0 (student learning assistant; https://smith.adultsomto.workers.dev)";
const GENERIC = new Set(["block", "diagram", "system", "systems", "example", "examples", "concept", "process", "working", "work", "structure", "model", "basic", "general", "human", "people", "person", "chart", "graph", "figure", "schematic", "illustration", "labeled", "labelled", "parts", "part", "use", "used", "using", "types", "type", "simple", "overview"]);
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "for", "with", "to", "diagram", "photo", "picture", "image", "type", "types", "basic", "simple"]);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => (w.length > 2 || /\d/.test(w)) && !STOP.has(w));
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
      credit: [artist, lic, "Wikimedia Commons"].filter(Boolean).join(" · "), caption: caption.slice(0, 240), term: q, label: best.page.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "").replace(/_/g, " ").slice(0, 90),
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
// Numbers in a name (Smart 8 vs Smart 10, HC-SR04, 2N2222) must match exactly.
const numsOk = (q: string, hay: string[]) => words(q).filter((w) => /\d/.test(w)).every((n) => hay.includes(n));
export const about = (q: string, text: string) => {
  const sig = words(q).filter((w) => !GENERIC.has(w)).map(stem);
  if (sig.length === 0) return false;
  const hay = words(text).map(stem);
  if (!numsOk(q, hay)) return false;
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
  return t.length > 0 && t.every((w) => have.has(w)) && (!first || t.includes(first)) && numsOk(q, t);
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
    return { url: th.source, page: p.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title)}`, credit: `Wikipedia: ${p.title}`, caption: caption.slice(0, 240), term: q, label: String(p.title).slice(0, 90) };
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
    return { url, page: String(r.foreign_landing_url ?? r.url ?? url), credit: [strip(r.creator).slice(0, 50), lic, r.source ? String(r.source) : "Openverse"].filter(Boolean).join(" · "), caption: caption.slice(0, 240), term: q, label: strip(r.title).slice(0, 90) || undefined };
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

// Optional free key from unsplash.com/developers (the "Access Key"). The free tier is small, so it is only asked after the free no-key sources.
async function fromUnsplash(q: string, caption: string): Promise<Figure | null> {
  const key = (getEnv("UNSPLASH_ACCESS_KEY") ?? "").trim();
  if (!key) return null;
  const data = await getJson(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=8&content_filter=high`, { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" });
  for (const r of data?.results ?? []) {
    const text = `${r.alt_description ?? ""} ${r.description ?? ""} ${(r.tags ?? []).map((t: any) => t.title).join(" ")}`;
    const url = String(r.urls?.small ?? "");
    if (!/^https:\/\//.test(url) || !about(q, text)) continue;
    const page = `${String(r.links?.html ?? "https://unsplash.com")}?utm_source=smith&utm_medium=referral`;
    return { url, page, credit: `${strip(r.user?.name).slice(0, 50)} · Unsplash`, caption: caption.slice(0, 240), term: q, label: strip(r.alt_description ?? r.description).slice(0, 90) || undefined };
  }
  return null;
}

// Smithsonian Open Access (public-domain science, technology, nature and history images). Free key from api.data.gov/signup.
async function fromSmithsonian(q: string, caption: string): Promise<Figure | null> {
  const key = (getEnv("SMITHSONIAN_API_KEY") ?? "").trim();
  if (!key) return null;
  const data = await getJson(`https://api.si.edu/openaccess/api/v1.0/search?${new URLSearchParams({ q: `${q} AND online_media_type:Images AND media_usage:CC0`, rows: "10", api_key: key })}`);
  for (const row of data?.response?.rows ?? []) {
    const d = row?.content?.descriptiveNonRepeating;
    const title = strip(d?.title?.content ?? row?.title);
    const media = (d?.online_media?.media ?? []).find((m: any) => m?.type === "Images" && (m.idsId || m.content));
    if (!media || !title || BAD.test(title)) continue;
    const text = `${title} ${(row?.content?.indexedStructured?.object_type ?? []).join(" ")} ${(row?.content?.freetext?.topic ?? []).map((t: any) => t?.content).join(" ")}`;
    if (!(titleWithin(q, title) || about(q, text))) continue;
    const url = media.idsId ? `https://ids.si.edu/ids/deliveryService?id=${encodeURIComponent(media.idsId)}&max=700` : String(media.content);
    if (!/^https:\/\//.test(url)) continue;
    return { url, page: String(d?.record_link ?? "https://www.si.edu/openaccess"), credit: `${strip(d?.data_source).slice(0, 60) || "Smithsonian"} · Smithsonian Open Access (CC0)`, caption: caption.slice(0, 240), term: q, label: title.slice(0, 90) };
  }
  return null;
}

const SOURCES = [fromCommons, fromWikipedia, fromOpenverse, fromNasa, fromSmithsonian, fromPixabay, fromUnsplash, fromPexels];

const VERIFY_MODELS = ["gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-3-flash-preview"];

/** Asks Gemini to LOOK at the picture and say whether it really shows the thing. Any failure counts as "no", because a wrong picture is worse than none. */
export async function verifyImage(url: string, term: string): Promise<"yes" | "no" | "error"> {
  const keys = ["GEMINI_API_KEY", ...[2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)].map((n) => (getEnv(n) ?? "").trim()).filter(Boolean);
  if (keys.length === 0) return "error";
  try {
    const img = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    const mime = (img.headers.get("content-type") ?? "").split(";")[0];
    if (!img.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return "no";
    const buf = new Uint8Array(await img.arrayBuffer());
    if (buf.length > 1_500_000 || buf.length < 500) return "no";
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const data = btoa(bin);
    const prompt = `A student is learning about: "${term}". Does this picture clearly show exactly that thing, as a good reference photo or diagram to learn from? If a specific model, version or number is named, it must be that one. Answer NO if it shows something else, something only related, a different model, a group or people photo, a shop display, a logo, a map, a screenshot, or an unclear scene. Reply with one word: YES or NO.`;
    // Try different keys and models when one is rate-limited (free quota is per key), at most 3 calls per picture.
    const start = Math.floor(Math.random() * keys.length);
    const tries: { key: string; model: string }[] = [];
    for (let i = 0; i < VERIFY_MODELS.length * keys.length && tries.length < 3; i++) {
      tries.push({ key: keys[(start + i) % keys.length], model: VERIFY_MODELS[Math.floor(i / keys.length) % VERIFY_MODELS.length] });
    }
    for (const { key, model } of tries) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ inlineData: { mimeType: mime, data } }, { text: prompt }] }], generationConfig: { maxOutputTokens: 8, temperature: 0 } }),
      });
      if (!res.ok) continue;
      const j: any = await res.json();
      const t = String(j?.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim().toUpperCase();
      if (t) return t.startsWith("YES") ? "yes" : "no";
    }
  } catch (err) {
    console.error("image check failed", err);
  }
  return "error"; // the checker could not run (quota or network), which is not the same as "wrong picture"
}

/**
 * Finds a picture for a term across every source (in priority order), then, when verify is on, lets Gemini look at the best
 * candidates and keeps only one it confirms. Returns null rather than a doubtful picture.
 */
const RETRY = Symbol("retry"); // the checker was down, so "no picture" must not be remembered
async function findImageLive(term: string, caption: string, opts: { verify?: boolean; candidates?: number; oneSearch?: boolean } = {}): Promise<Figure | null | typeof RETRY> {
  const q = term.replace(/[^\p{L}\p{N} \-.]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 3) return null;
  // The model often writes long names ("dht11 sensor temperature and humidity sensor") that no photo title matches word for word.
  // So the full name is tried first, then shorter forms of it (first 4, 3, 2 words). Gemini still checks every picture against the FULL name.
  const w = q.split(" ").filter((x) => !STOP.has(x.toLowerCase()));
  const shorter = [4, 3, 2].filter((n) => w.length > n).map((n) => w.slice(0, n).join(" "));
  const variants = [...new Set([q, ...(opts.oneSearch ? [] : shorter)])].filter((v) => v.length >= 3).slice(0, 4);
  let checks = 0; // keeps one request inside the free plan's limit on outside calls
  const work = (async () => {
    for (const v of variants) {
      const results = await Promise.all(SOURCES.map((src) => src(v, caption).catch(() => null)));
      const hits = results.filter((x): x is Figure => !!x);
      if (hits.length === 0) continue;
      if (!opts.verify) return hits[0];
      let unsure = false;
      for (const h of hits.slice(0, opts.candidates ?? 2)) {
        if (checks >= 5) break;
        checks++;
        const v = await verifyImage(h.url, q);
        if (v === "yes") return h;
        // If the checker itself is down (free quota used up) nothing is shown: a wrong picture is worse than none.
        if (v === "error") unsure = true;
      }
      if (unsure) return RETRY;
      // every candidate was a "no": try the next, shorter form of the name
    }
    return null;
  })();
  return Promise.race([work, new Promise<typeof RETRY>((r) => setTimeout(() => r(RETRY), 25_000))]);
}

/** Swaps every [[IMAGE: term | caption]] in a lesson for a [[FIG:n]] marker and looks the pictures up. Missing pictures simply vanish. */
export async function attachFigures(md: string): Promise<{ markdown: string; figs: Figure[] }> {
  const found: { term: string; caption: string }[] = [];
  const text = md.replace(/\[\[\s*IMAGE\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi, (_m, term: string, cap: string) => {
    if (found.length >= 4) return "";
    found.push({ term, caption: cap ?? "" });
    return `\n\n[[FIG:${found.length - 1}]]\n\n`;
  });
  const results = await Promise.all(found.map((f) => findImage(f.term, f.caption, { verify: true, candidates: 1, oneSearch: true })));
  const figs: Figure[] = [];
  const map = new Map<number, number>();
  results.forEach((r, i) => { if (r) { map.set(i, figs.length); figs.push(r); } });
  const markdown = text.replace(/\[\[FIG:(\d+)\]\]/g, (_m, n: string) => (map.has(Number(n)) ? `[[FIG:${map.get(Number(n))}]]` : "")).replace(/\n{3,}/g, "\n\n");
  return { markdown, figs };
}

// Shared memory for every user: a picture found and checked once is reused instantly, with no outside requests and no Gemini use.
let cacheReady = false;
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export async function findImage(term: string, caption: string, opts: { verify?: boolean; candidates?: number; oneSearch?: boolean; fresh?: boolean; state?: { retry?: boolean } } = {}): Promise<Figure | null> {
  const key = norm(term);
  if (key.length < 3) return null;
  let sqlTag: any = null, db: any = null;
  try {
    ({ sql: sqlTag } = await import("kysely"));
    ({ db } = await import("./db"));
    if (!cacheReady) {
      await sqlTag`create table if not exists figure_cache (term text primary key, figure jsonb, found boolean not null, created_at timestamptz not null default now())`.execute(db);
      cacheReady = true;
    }
    const row = opts.fresh ? undefined : (await sqlTag`select figure, found, created_at > now() - interval '20 minutes' as fresh from figure_cache where term = ${key}`.execute(db)).rows[0] as any;
    if (row?.found && row.figure) return { ...(row.figure as Figure), caption: caption.slice(0, 240) };
    if (row && !row.found && row.fresh && (row.figure as any)?.v === 2) return null; // looked recently and nothing reliable exists
  } catch (err) {
    console.error("figure cache read failed", err);
    db = null;
  }
  const live = await findImageLive(term, caption, opts);
  if (live === RETRY) { if (opts.state) opts.state.retry = true; return null; }
  const fig = live;
  if (db && sqlTag && (opts.verify || !fig)) {
    // A verified picture is kept; a miss is remembered for 20 minutes so the same failing search is not repeated (short, because a slow network can look like a miss).
    try {
      if (Math.random() < 0.02) await sqlTag`delete from figure_cache where not found and created_at < now() - interval '1 day'`.execute(db);
      await sqlTag`insert into figure_cache (term, figure, found) values (${key}, ${fig ? JSON.stringify(fig) : '{"v":2}'}::jsonb, ${!!fig})
        on conflict (term) do update set figure = excluded.figure, found = excluded.found, created_at = now()`.execute(db);
    } catch (err) {
      console.error("figure cache write failed", err);
    }
  }
  return fig;
}
