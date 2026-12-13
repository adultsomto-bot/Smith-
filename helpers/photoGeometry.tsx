// Rotate, flip and crop for the Photo studio (pure canvas code, no UI).
export const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: "Original", ratio: null },
  { id: "1:1", label: "Square", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

export type Geo = { turns: number; flip: boolean; aspect: string; upscale: boolean };

/** Draws the rotated, flipped and cropped picture into a canvas that is at most maxSide wide or tall. */
export function drawGeometry(img: HTMLImageElement, geo: Geo, maxSide: number, allowUpscale: boolean): HTMLCanvasElement {
  const swap = geo.turns % 2 === 1;
  const sw = swap ? img.naturalHeight : img.naturalWidth;
  const sh = swap ? img.naturalWidth : img.naturalHeight;
  const ratio = ASPECTS.find((a) => a.id === geo.aspect)?.ratio ?? null;
  let cw = sw;
  let ch = sh;
  if (ratio) {
    if (sw / sh > ratio) cw = Math.round(sh * ratio);
    else ch = Math.round(sw / ratio);
  }
  const k = Math.min(allowUpscale && geo.upscale ? 2 : 1, maxSide / Math.max(cw, ch));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(cw * k));
  out.height = Math.max(1, Math.round(ch * k));
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((geo.turns * Math.PI) / 2);
  if (geo.flip) ctx.scale(-1, 1);
  // After rotating, the source is drawn centred at its own (unswapped) size times k.
  ctx.drawImage(img, (-img.naturalWidth * k) / 2, (-img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  return out;
}

