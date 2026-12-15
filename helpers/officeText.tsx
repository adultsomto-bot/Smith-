// Reads the text out of Word (.docx) and PowerPoint (.pptx) files on the phone, so Study mode can use them.
// Both formats are zip files of XML; the browser's built-in DecompressionStream does the unzipping.

export const isOfficeFile = (f: { name: string }) => /\.(docx|pptx)$/i.test(f.name);

type Entry = { name: string; method: number; csize: number; offset: number };

function entries(b: Uint8Array): Entry[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_600); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const nameLen = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true);
    const comment = v.getUint16(p + 32, true);
    out.push({ method: v.getUint16(p + 10, true), csize: v.getUint32(p + 20, true), offset: v.getUint32(p + 42, true), name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)) });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

async function read(b: Uint8Array, e: Entry): Promise<string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  const raw = b.subarray(start, start + e.csize);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) throw new Error("unsupported zip");
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new TextDecoder().decode(await new Response(stream).arrayBuffer());
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function words(xml: string, tag: string, para: string) {
  const out: string[] = [];
  for (const p of xml.split(new RegExp(`</${para}>`))) {
    const bits = [...p.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g"))].map((m) => unescape(m[1]));
    const line = bits.join("").trim();
    if (line) out.push(line);
  }
  return out;
}

/** Plain text of a .docx or .pptx (paragraphs, one per line; slides are numbered). */
export async function officeText(file: File): Promise<string> {
  const b = new Uint8Array(await file.arrayBuffer());
  const list = entries(b);
  if (/\.docx$/i.test(file.name)) {
    const doc = list.find((e) => e.name === "word/document.xml");
    if (!doc) throw new Error("no text found");
    return words(await read(b, doc), "w:t", "w:p").join("\n");
  }
  const slides = list
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((x, y) => Number(x.name.match(/\d+/)![0]) - Number(y.name.match(/\d+/)![0]));
  if (!slides.length) throw new Error("no slides found");
  const out: string[] = [];
  let n = 1;
  for (const s of slides) {
    out.push(`Slide ${n++}:`, ...words(await read(b, s), "a:t", "a:p"));
  }
  return out.join("\n");
}
