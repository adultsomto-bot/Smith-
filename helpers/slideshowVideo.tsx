// Makes a short video from photos, entirely on the person's device (free, nothing is uploaded).
import { toast } from "./toast";
import { saveBlob } from "./fileBuilders";

const SECONDS_EACH = 3;
const FADE = 0.6;
const FPS = 30;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("bad image"));
    };
    img.src = url;
  });
}

const pickMime = () => ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));

/** Draws the photo to fill the frame, slowly zooming in. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number, progress: number, alpha: number) {
  const zoom = 1 + 0.08 * progress;
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.globalAlpha = 1;
}

export async function makeSlideshow(files: File[], caption?: string): Promise<Blob> {
  const mime = pickMime();
  if (!mime) throw new Error("This browser cannot record video.");
  const images: HTMLImageElement[] = [];
  for (const f of files.slice(0, 12)) images.push(await loadImage(f));
  const portrait = images[0].height > images[0].width;
  const w = portrait ? 720 : 1280;
  const h = portrait ? 1280 : 720;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas.");
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(250);
  const total = images.length * SECONDS_EACH;
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) return resolve();
      const i = Math.min(images.length - 1, Math.floor(t / SECONDS_EACH));
      const local = t - i * SECONDS_EACH;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      if (i > 0 && local < FADE) drawCover(ctx, images[i - 1], w, h, 1, 1 - local / FADE);
      drawCover(ctx, images[i], w, h, local / SECONDS_EACH, i > 0 && local < FADE ? local / FADE : 1);
      if (caption) {
        ctx.font = `600 ${Math.round(w * 0.045)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, h - h * 0.14, w, h * 0.14);
        ctx.fillStyle = "#fff";
        ctx.fillText(caption.slice(0, 60), w / 2, h - h * 0.05);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await stopped;
  return new Blob(chunks, { type: mime.split(";")[0] });
}

/** Opens the photo picker, builds the video and saves it. */
export function startSlideshow() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.onchange = async () => {
    const files = Array.from(input.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    const id = toast.loading(`Making a ${Math.min(files.length, 12) * SECONDS_EACH}-second video. Keep this screen open…`);
    try {
      const blob = await makeSlideshow(files);
      saveBlob(blob, `smith-video.${blob.type.includes("mp4") ? "mp4" : "webm"}`);
      toast.success("Your video is saved to your downloads.", { id });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the video.", { id });
    }
  };
  input.click();
}
