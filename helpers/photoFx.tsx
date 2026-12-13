// Photo fixes that run on the person's own device (free, no limit, no upload): auto-enhance, tone, sharpen, denoise, filters.
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export type Fx = {
  /** -100 to 100 */
  brightness: number;
  contrast: number;
  saturation: number;
  /** negative = cooler (blue), positive = warmer (orange) */
  warmth: number;
  /** 0 to 100 */
  sharpen: number;
  denoise: number;
  vignette: number;
  filter: "none" | "bw" | "sepia" | "vivid" | "fade";
  /** Black and white points (0 to 255) the tones are stretched between. */
  lo: number;
  hi: number;
};

export const NO_FX: Fx = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpen: 0, denoise: 0, vignette: 0, filter: "none", lo: 0, hi: 255 };

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Stretches the tones between the 0.5% darkest and 0.5% brightest pixel, keeps colours natural and lifts dark photos a little. */
export function autoEnhance(px: Pixels): Fx {
  const { data } = px;
  const hist = new Uint32Array(256);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 16) {
    const y = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[y]++;
    sum += y;
    n++;
  }
  if (!n) return { ...NO_FX };
  const find = (frac: number) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= n * frac) return v;
    }
    return 255;
  };
  const lo = find(0.005);
  const hi = find(0.995);
  const mean = sum / n;
  // Keep a little headroom so highlights are not clipped, and ignore tiny stretches that only add noise.
  const l = lo > 6 ? lo - 2 : 0;
  const h = hi < 249 ? hi + 3 : 255;
  const stretched = ((mean - l) / Math.max(1, h - l)) * 255;
  const brightness = Math.max(-30, Math.min(30, Math.round((122 - stretched) * 0.45)));
  return { ...NO_FX, lo: l, hi: Math.max(l + 40, h), brightness, contrast: 6, saturation: 12, sharpen: 35 };
}

function boxBlur(src: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      const i = (y * w + x) * 4;
      const a = (y * w + x0) * 4;
      const b = (y * w + x1) * 4;
      for (let c = 0; c < 3; c++) tmp[i + c] = (src[a + c] + src[i + c] + src[b + c]) / 3;
      tmp[i + 3] = src[i + 3];
    }
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = (y0 * w + x) * 4;
      const b = (y1 * w + x) * 4;
      for (let c = 0; c < 3; c++) out[i + c] = (tmp[a + c] + tmp[i + c] + tmp[b + c]) / 3;
      out[i + 3] = tmp[i + 3];
    }
  }
  return out;
}

/** Noise reduction that spares edges: blends towards a blur only where neighbouring pixels are alike. */
function denoise(px: Pixels, amount: number) {
  if (amount <= 0) return;
  const blur = boxBlur(px.data, px.width, px.height);
  const k = amount / 100;
  const threshold = 14 + 40 * k;
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const diff = Math.abs(d[i] - blur[i]) + Math.abs(d[i + 1] - blur[i + 1]) + Math.abs(d[i + 2] - blur[i + 2]);
    const w = diff < threshold ? k : k * Math.max(0, 1 - (diff - threshold) / threshold) * 0.5;
    d[i] = d[i] + (blur[i] - d[i]) * w;
    d[i + 1] = d[i + 1] + (blur[i + 1] - d[i + 1]) * w;
    d[i + 2] = d[i + 2] + (blur[i + 2] - d[i + 2]) * w;
  }
}

/** Unsharp mask: adds back the difference between the photo and a blurred copy. */
function sharpen(px: Pixels, amount: number) {
  if (amount <= 0) return;
  const blur = boxBlur(px.data, px.width, px.height);
  const k = (amount / 100) * 2.2;
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = d[i + c] - blur[i + c];
      // Tiny differences are noise: leave them alone so grain is not boosted.
      d[i + c] = clamp(d[i + c] + (Math.abs(diff) < 3 ? 0 : diff * k));
    }
  }
}

/** Applies every setting in place, in a fixed order (noise, tone, colour, filter, sharpening, vignette). */
export function applyFx(px: Pixels, fx: Fx): void {
  const { data, width, height } = px;
  denoise(px, fx.denoise);
  const bright = fx.brightness * 1.6;
  const lvScale = 255 / Math.max(40, fx.hi - fx.lo);
  const cf = (259 * (fx.contrast * 2.2 + 255)) / (255 * (259 - fx.contrast * 2.2));
  const sat = 1 + fx.saturation / 100 + (fx.filter === "vivid" ? 0.35 : 0);
  const warm = fx.warmth * 0.45;
  for (let i = 0; i < data.length; i += 4) {
    let r = (data[i] - fx.lo) * lvScale;
    let g = (data[i + 1] - fx.lo) * lvScale;
    let b = (data[i + 2] - fx.lo) * lvScale;
    r = cf * (r + bright - 128) + 128;
    g = cf * (g + bright - 128) + 128;
    b = cf * (b + bright - 128) + 128;
    r += warm;
    b -= warm;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    r = y + (r - y) * sat;
    g = y + (g - y) * sat;
    b = y + (b - y) * sat;
    if (fx.filter === "bw") r = g = b = 0.299 * r + 0.587 * g + 0.114 * b;
    else if (fx.filter === "sepia") {
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l * 1.07 + 18;
      g = l * 0.95 + 8;
      b = l * 0.78;
    } else if (fx.filter === "fade") {
      r = r * 0.86 + 30;
      g = g * 0.86 + 30;
      b = b * 0.86 + 34;
    }
    data[i] = clamp(r);
    data[i + 1] = clamp(g);
    data[i + 2] = clamp(b);
  }
  sharpen(px, fx.sharpen);
  if (fx.vignette > 0) {
    const cx = width / 2;
    const cy = height / 2;
    const maxD = Math.hypot(cx, cy);
    const k = fx.vignette / 100;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = Math.hypot(x - cx, y - cy) / maxD;
        const f = 1 - k * Math.max(0, d - 0.35) * 1.5;
        const i = (y * width + x) * 4;
        data[i] *= f;
        data[i + 1] *= f;
        data[i + 2] *= f;
      }
    }
  }
}

export const isNeutral = (fx: Fx) => (Object.keys(NO_FX) as (keyof Fx)[]).every((k) => fx[k] === NO_FX[k]);
