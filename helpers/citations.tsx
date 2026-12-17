// Builds references and in-text citations in APA 7, Harvard and IEEE from the details the person types in.
export type Style = "apa" | "harvard" | "ieee";
export type Kind = "journal" | "book" | "website";
export type Source = {
  kind: Kind;
  authors: string; // one per line: "Given Surname" or "Surname, Given"
  year: string;
  title: string;
  container: string; // journal name, or website name
  publisher: string;
  volume: string;
  issue: string;
  pages: string;
  url: string;
  doi: string;
};
export type Seg = { t: string; i?: boolean };

export const emptySource = (): Source => ({ kind: "journal", authors: "", year: "", title: "", container: "", publisher: "", volume: "", issue: "", pages: "", url: "", doi: "" });

type Author = { last: string; initials: string };
const initialsOf = (given: string) =>
  given.split(/[\s.-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + ".").join(" ");

export function parseAuthors(text: string): Author[] {
  return text
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (l.includes(",")) {
        const [last, given = ""] = l.split(",").map((x) => x.trim());
        return { last, initials: initialsOf(given) };
      }
      const parts = l.split(/\s+/);
      if (parts.length === 1) return { last: parts[0], initials: "" };
      return { last: parts[parts.length - 1], initials: initialsOf(parts.slice(0, -1).join(" ")) };
    });
}

const lastFirst = (a: Author) => (a.initials ? `${a.last}, ${a.initials}` : a.last);
const firstLast = (a: Author) => (a.initials ? `${a.initials} ${a.last}` : a.last);

function listAuthors(as: Author[], style: Style): string {
  if (!as.length) return "";
  if (style === "ieee") {
    const f = as.map(firstLast);
    if (f.length > 6) return `${f[0]} et al.`;
    return f.length === 1 ? f[0] : f.length === 2 ? `${f[0]} and ${f[1]}` : `${f.slice(0, -1).join(", ")}, and ${f[f.length - 1]}`;
  }
  const f = as.map(lastFirst);
  if (f.length === 1) return f[0];
  if (style === "apa") return f.length > 20 ? `${f.slice(0, 19).join(", ")}, ... ${f[f.length - 1]}` : `${f.slice(0, -1).join(", ")}, & ${f[f.length - 1]}`;
  return `${f.slice(0, -1).join(", ")} and ${f[f.length - 1]}`; // Harvard
}

const ensureDot = (s: string) => (/[.?!]$/.test(s) ? s : s + ".");
const link = (s: Source) => (s.doi.trim() ? `https://doi.org/${s.doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//, "")}` : s.url.trim());
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const accessed = (d: Date, style: Style) =>
  style === "ieee" ? `${["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."][d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

export function reference(s: Source, style: Style, n = 1, now = new Date()): Seg[] {
  const as = parseAuthors(s.authors);
  const au = listAuthors(as, style);
  const yr = s.year.trim() || "n.d.";
  const title = s.title.trim();
  const L = link(s);
  const segs: Seg[] = [];
  const push = (t: string, i?: boolean) => t && segs.push({ t, i });
  const vol = s.volume.trim();
  const iss = s.issue.trim();
  const pg = s.pages.trim().replace(/-/g, "–");

  if (style === "apa") {
    push(au ? ensureDot(au) + " " : "");
    push(`(${yr}). `);
    if (s.kind === "journal") {
      push(ensureDot(title) + " ");
      push(s.container.trim(), true);
      if (vol) push(", ");
      if (vol) push(vol, true);
      if (iss) push(`(${iss})`);
      if (pg) push(`, ${pg}`);
      push(".");
      if (L) push(` ${L}`);
    } else if (s.kind === "book") {
      push(ensureDot(title), true);
      if (s.publisher.trim()) push(` ${ensureDot(s.publisher.trim())}`);
      if (L) push(` ${L}`);
    } else {
      push(ensureDot(title), true);
      if (s.container.trim()) push(` ${ensureDot(s.container.trim())}`);
      if (L) push(` ${L}`);
    }
  } else if (style === "harvard") {
    push(au ? `${au} ` : "");
    push(`(${yr}) `);
    if (s.kind === "journal") {
      push(`'${title}', `);
      push(s.container.trim(), true);
      if (vol) push(`, ${vol}`);
      if (iss) push(`(${iss})`);
      if (pg) push(`, pp. ${pg}`);
      push(".");
      if (L) push(` Available at: ${L}.`);
    } else if (s.kind === "book") {
      push(ensureDot(title), true);
      if (s.publisher.trim()) push(` ${ensureDot(s.publisher.trim())}`);
    } else {
      push(ensureDot(title), true);
      if (s.container.trim()) push(` ${ensureDot(s.container.trim())}`);
      if (L) push(` Available at: ${L} (Accessed: ${accessed(now, style)}).`);
    }
  } else {
    push(`[${n}] `);
    if (au) push(`${au}, `);
    if (s.kind === "journal") {
      push(`"${title},"`);
      push(` `);
      push(s.container.trim(), true);
      if (vol) push(`, vol. ${vol}`);
      if (iss) push(`, no. ${iss}`);
      if (pg) push(`, pp. ${pg}`);
      push(`, ${yr}.`);
      if (L) push(` ${L}`);
    } else if (s.kind === "book") {
      push(title, true);
      push(".");
      if (s.publisher.trim()) push(` ${s.publisher.trim()},`);
      push(` ${yr}.`);
    } else {
      push(`"${title},"`);
      if (s.container.trim()) push(` ${s.container.trim()},`);
      push(` ${yr}.`);
      if (L) push(` [Online]. Available: ${L} (accessed ${accessed(now, style)}).`);
    }
  }
  return segs;
}

export const plain = (segs: Seg[]) => segs.map((x) => x.t).join("").replace(/\s+/g, " ").trim();

/** What goes in the body of the text next to a quote or idea. */
export function inText(s: Source, style: Style, n = 1): string {
  const as = parseAuthors(s.authors);
  const yr = s.year.trim() || "n.d.";
  if (style === "ieee") return `[${n}]`;
  if (!as.length) return `(${s.title.trim().split(/\s+/).slice(0, 3).join(" ")}, ${yr})`;
  const names = as.length === 1 ? as[0].last : as.length === 2 ? `${as[0].last} ${style === "apa" ? "&" : "and"} ${as[1].last}` : `${as[0].last} et al.`;
  return `(${names}, ${yr})`;
}

export function sortKey(s: Source) {
  return (parseAuthors(s.authors)[0]?.last ?? s.title).toLowerCase();
}

/** Looks a DOI up on Crossref (free, no key) and returns the filled-in source. */
export async function lookupDoi(doiRaw: string): Promise<Source> {
  const doi = doiRaw.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) throw new Error("That doesn't look like a DOI (it starts with 10.)");
  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  if (!res.ok) throw new Error("Couldn't find that DOI.");
  const m = (await res.json()).message;
  const authors = (m.author ?? []).map((a: { given?: string; family?: string; name?: string }) => (a.family ? `${a.family}, ${a.given ?? ""}` : a.name ?? "")).join("\n");
  const year = String(m.issued?.["date-parts"]?.[0]?.[0] ?? "");
  const isBook = /book/.test(m.type ?? "") && !/chapter/.test(m.type ?? "");
  return {
    ...emptySource(),
    kind: isBook ? "book" : "journal",
    authors,
    year,
    title: String(m.title?.[0] ?? ""),
    container: String(m["container-title"]?.[0] ?? ""),
    publisher: String(m.publisher ?? ""),
    volume: String(m.volume ?? ""),
    issue: String(m.issue ?? ""),
    pages: String(m.page ?? ""),
    doi,
  };
}

/** Looks a book up by its ISBN on Open Library (free, no key). */
export async function lookupIsbn(raw: string): Promise<Source> {
  const isbn = raw.replace(/[\s-]/g, "");
  if (!/^(\d{9}[\dXx]|\d{13})$/.test(isbn)) throw new Error("An ISBN has 10 or 13 digits.");
  const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  if (!res.ok) throw new Error("Couldn't reach the book catalogue.");
  const b = (await res.json())[`ISBN:${isbn}`];
  if (!b) throw new Error("No book found for that ISBN.");
  const authors = (b.authors ?? []).map((a: { name?: string }) => {
    const parts = String(a.name ?? "").trim().split(/\s+/);
    return parts.length > 1 ? `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(" ")}` : parts[0];
  }).filter(Boolean).join("\n");
  const year = String(b.publish_date ?? "").match(/\d{4}/)?.[0] ?? "";
  return { ...emptySource(), kind: "book", authors, year, title: [b.title, b.subtitle].filter(Boolean).join(": "), publisher: String(b.publishers?.[0]?.name ?? "") };
}

/** A Word-openable file (.doc) of the reference list with hanging indents, the way most departments want it. */
export function referencesDoc(refs: Seg[][], title = "References"): Blob {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = refs.map((segs) => `<p style="margin:0 0 10pt 36pt;text-indent:-36pt;font:12pt 'Times New Roman',serif;line-height:1.5">${segs.map((x) => (x.i ? `<i>${esc(x.t)}</i>` : esc(x.t))).join("")}</p>`).join("");
  return new Blob([`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${title}</title></head><body><h2 style="text-align:center;font:bold 14pt 'Times New Roman',serif">${title}</h2>${body}</body></html>`], { type: "application/msword" });
}
