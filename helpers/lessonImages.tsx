// Finds a real reference photo or diagram for a lesson from Wikimedia Commons (free, no key), with its credit.
export type Figure = { url: string; page: string; credit: string; caption: string; term: string };

const UA = "SmithAI/1.0 (student learning assistant; https://smith.adultsomto.workers.dev)";
const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "for", "with", "to", "diagram", "photo", "picture", "image", "type", "types", "basic", "simple"]);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");
const strip = (h: unknown) => String(h ?? "").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();

type Page = { title: string; index?: number; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; width?: number; extmetadata?: Record<string, { value?: string }> }[] };

export async function findImage(term: string, caption: string): Promise<Figure | null> {
  const q = term.replace(/[^\p{L}\p{N} \-.]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 3) return null;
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
      const hay = words(p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "") + " " + strip(ii.extmetadata?.ImageDescription?.value)).map(stem);
      const hits = want.filter((w) => hay.includes(w)).length;
      if (hits === 0 || hits < Math.min(2, want.length)) continue; // must really be about the thing, not a loose match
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
