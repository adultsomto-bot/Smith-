import { makeId } from "./makeId";
import type { Attachment } from "./useSmithStore";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "js", "jsx", "ts", "tsx", "mjs", "cjs",
  "py", "java", "c", "h", "cpp", "hpp", "cs", "go", "rs", "rb", "php", "swift", "kt", "html",
  "htm", "css", "scss", "sql", "yaml", "yml", "xml", "sh", "bash", "zsh", "log", "ini", "toml",
  "env", "r", "lua", "dart", "vue", "svelte", "tex", "srt", "rtf",
]);

const MAX_PDF_BYTES = 3_500_000;
const MAX_TEXT_BYTES = 1_000_000;
const MAX_TEXT_CHARS = 100_000;
const MAX_IMAGE_SIDE = 1568;

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsText(file);
  });
}

/** Reads an image's size from its header without decoding the whole picture (big phone photos are heavy). */
async function probeSize(file: File): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el.naturalWidth > 0 ? { width: el.naturalWidth, height: el.naturalHeight } : null);
      el.onerror = () => resolve(null);
      el.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadBitmap(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    // Shrink while decoding: a 12 to 50 megapixel photo never has to sit in memory at full size,
    // which is what makes phones close or reload the page.
    const size = await probeSize(file);
    if (size && Math.max(size.width, size.height) > MAX_IMAGE_SIDE) {
      const k = MAX_IMAGE_SIDE / Math.max(size.width, size.height);
      const bitmap = await createImageBitmap(file, {
        resizeWidth: Math.max(1, Math.round(size.width * k)),
        resizeHeight: Math.max(1, Math.round(size.height * k)),
        resizeQuality: "medium",
      });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
    }
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("This image format isn't supported. Try PNG or JPEG."));
        el.src = url;
      });
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

async function prepareImage(file: File): Promise<string> {
  const { source, width, height, close } = await loadBitmap(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't process that image.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    let quality = 0.86;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length > 1_800_000 && quality > 0.5) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    // Hand the canvas memory back right away; phones are tight on it.
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } finally {
    close();
  }
}


// ---------------------------------------------------------------- Word, Excel and PowerPoint files
// These are zip files full of XML. Reading them in the browser (no library) means the text is extracted on the
// person's device and only that text is sent to Smith.

const MAX_OFFICE_BYTES = 6_000_000;

type ZipEntry = { name: string; method: number; compSize: number; offset: number };

function readZipIndex(buf: ArrayBuffer): ZipEntry[] {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66_000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That file doesn't look like a valid Office document.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count && p + 46 <= buf.byteLength; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    out.push({ name: dec.decode(new Uint8Array(buf, p + 46, nameLen)), method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function readZipText(buf: ArrayBuffer, e: ZipEntry): Promise<string> {
  const v = new DataView(buf);
  const nameLen = v.getUint16(e.offset + 26, true);
  const extraLen = v.getUint16(e.offset + 28, true);
  const start = e.offset + 30 + nameLen + extraLen;
  const data = new Uint8Array(buf, start, e.compSize);
  if (e.method === 0) return new TextDecoder().decode(data);
  if (e.method !== 8 || typeof DecompressionStream === "undefined") throw new Error("This browser can't open that kind of file.");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

const xmlDecode = (t: string) =>
  t
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const textRuns = (xml: string, tag: string) =>
  Array.from(xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))).map((m) => xmlDecode(m[1]));

function wordText(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:tc>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .split("\n")
    .map((l) => xmlDecode(l).trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const colIndex = (ref: string) => {
  let n = 0;
  for (const ch of ref.replace(/[^A-Z]/gi, "").toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
};

async function extractOffice(file: File, kind: "docx" | "xlsx" | "pptx"): Promise<string> {
  const buf = await file.arrayBuffer();
  const entries = readZipIndex(buf);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const read = async (name: string) => {
    const e = byName.get(name);
    return e ? await readZipText(buf, e) : "";
  };
  const numbered = (prefix: string) =>
    entries
      .filter((e) => e.name.startsWith(prefix) && e.name.endsWith(".xml"))
      .sort((a, b) => Number(a.name.replace(/\D/g, "")) - Number(b.name.replace(/\D/g, "")));

  if (kind === "docx") return wordText(await read("word/document.xml"));

  if (kind === "pptx") {
    const parts: string[] = [];
    let n = 0;
    for (const e of numbered("ppt/slides/slide")) {
      n += 1;
      const xml = await readZipText(buf, e);
      const lines = xml.split(/<\/a:p>/).map((p) => textRuns(p, "a:t").join("")).filter((l) => l.trim());
      const notes = await read(`ppt/notesSlides/notesSlide${e.name.replace(/\D/g, "")}.xml`);
      const noteText = notes ? textRuns(notes, "a:t").join(" ").trim() : "";
      parts.push(`--- Slide ${n} ---\n${lines.join("\n")}${noteText ? `\n(Speaker notes: ${noteText})` : ""}`);
    }
    return parts.join("\n\n");
  }

  // xlsx
  const shared = (await read("xl/sharedStrings.xml"))
    ? Array.from((await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)).map((m) => textRuns(m[1], "t").join(""))
    : [];
  const workbook = await read("xl/workbook.xml");
  const names = Array.from(workbook.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)).map((m) => xmlDecode(m[1]));
  const parts: string[] = [];
  let sheetNo = 0;
  for (const e of numbered("xl/worksheets/sheet")) {
    const xml = await readZipText(buf, e);
    const rows: string[] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const body = c[2] ?? "";
        const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1] ?? "";
        const type = attrs.match(/\bt="(\w+)"/)?.[1] ?? "";
        let val = "";
        if (type === "s") val = shared[Number(body.match(/<v>(\d+)<\/v>/)?.[1])] ?? "";
        else if (type === "inlineStr") val = textRuns(body, "t").join("");
        else val = xmlDecode(body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "");
        const formula = body.match(/<f[^>]*>([\s\S]*?)<\/f>/)?.[1];
        if (formula && val) val = `${val} (=${xmlDecode(formula)})`;
        if (ref) cells[colIndex(ref)] = val.replace(/[\r\n\t]+/g, " ");
      }
      if (cells.some((x) => x)) rows.push(Array.from(cells, (x) => x ?? "").join("\t"));
      if (rows.length >= 1000) {
        rows.push("[more rows not shown]");
        break;
      }
    }
    parts.push(`--- Sheet: ${names[sheetNo] ?? `Sheet ${sheetNo + 1}`} ---\n${rows.join("\n")}`);
    sheetNo += 1;
  }
  return parts.join("\n\n");
}

/** Turns a picked or dropped file into something Smith can read. Throws a friendly Error when it can't. */
export async function processFile(file: File): Promise<Attachment> {
  const ext = extensionOf(file.name);

  if (file.type.startsWith("image/")) {
    const dataUrl = await prepareImage(file);
    return { id: makeId(), name: file.name, kind: "image", mime: "image/jpeg", size: file.size, dataUrl };
  }

  if (file.type === "application/pdf" || ext === "pdf") {
    if (file.size > MAX_PDF_BYTES) throw new Error(`"${file.name}" is over 3.5 MB. Try a smaller PDF.`);
    const dataUrl = await readAsDataUrl(file);
    return { id: makeId(), name: file.name, kind: "pdf", mime: "application/pdf", size: file.size, dataUrl };
  }

  if (ext === "docx" || ext === "xlsx" || ext === "pptx") {
    if (file.size > MAX_OFFICE_BYTES) throw new Error(`"${file.name}" is over 6 MB. Try a smaller file.`);
    let text: string;
    try {
      text = await extractOffice(file, ext);
    } catch (err) {
      throw new Error(err instanceof Error && err.message ? err.message : `Couldn't read "${file.name}".`);
    }
    if (!text.trim()) throw new Error(`"${file.name}" has no readable text in it.`);
    if (text.length > MAX_TEXT_CHARS) text = text.slice(0, MAX_TEXT_CHARS) + "\n\n[File truncated]";
    return { id: makeId(), name: file.name, kind: "text", mime: file.type || "text/plain", size: file.size, text };
  }

  if (file.type.startsWith("text/") || TEXT_EXTENSIONS.has(ext) || file.type === "application/json") {
    if (file.size > MAX_TEXT_BYTES) throw new Error(`"${file.name}" is over 1 MB. Try a smaller file.`);
    let text = await readAsText(file);
    if (text.length > MAX_TEXT_CHARS) text = text.slice(0, MAX_TEXT_CHARS) + "\n\n[File truncated]";
    return { id: makeId(), name: file.name, kind: "text", mime: file.type || "text/plain", size: file.size, text };
  }

  throw new Error(`Smith can read images, PDFs, Word, Excel and PowerPoint files, and text or code files. "${file.name}" isn't one of those.`);
}
