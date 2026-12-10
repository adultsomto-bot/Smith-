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

  if (file.type.startsWith("text/") || TEXT_EXTENSIONS.has(ext) || file.type === "application/json") {
    if (file.size > MAX_TEXT_BYTES) throw new Error(`"${file.name}" is over 1 MB. Try a smaller file.`);
    let text = await readAsText(file);
    if (text.length > MAX_TEXT_CHARS) text = text.slice(0, MAX_TEXT_CHARS) + "\n\n[File truncated]";
    return { id: makeId(), name: file.name, kind: "text", mime: file.type || "text/plain", size: file.size, text };
  }

  throw new Error(`Smith can read images, PDFs and text or code files. "${file.name}" isn't one of those.`);
}
