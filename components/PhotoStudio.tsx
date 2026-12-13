import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { ASPECTS, drawGeometry, type Geo } from "../helpers/photoGeometry";
import { applyFx, autoEnhance, isNeutral, NO_FX, type Fx } from "../helpers/photoFx";
import { toast } from "../helpers/toast";
import styles from "./PhotoStudio.module.css";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A data URL or a File to start with; null shows the picker. */
  source: string | File | null;
  /** Hands the finished picture to the chat box so Smith can edit it with AI. */
  onSendToSmith: (file: File) => void;
}

const FILTERS: { id: Fx["filter"]; label: string }[] = [
  { id: "none", label: "None" },
  { id: "vivid", label: "Vivid" },
  { id: "bw", label: "Black & white" },
  { id: "sepia", label: "Sepia" },
  { id: "fade", label: "Fade" },
];

const SLIDERS: { key: keyof Fx; label: string; min: number; max: number }[] = [
  { key: "brightness", label: "Brightness", min: -100, max: 100 },
  { key: "contrast", label: "Contrast", min: -100, max: 100 },
  { key: "saturation", label: "Colour", min: -100, max: 100 },
  { key: "warmth", label: "Warmth", min: -100, max: 100 },
  { key: "sharpen", label: "Sharpness", min: 0, max: 100 },
  { key: "denoise", label: "Smooth grain", min: 0, max: 100 },
  { key: "vignette", label: "Vignette", min: 0, max: 100 },
];

export const PhotoStudio = ({ open, onOpenChange, source, onSendToSmith }: Props) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [name, setName] = useState("photo");
  const [fx, setFx] = useState<Fx>(NO_FX);
  const [geo, setGeo] = useState<Geo>({ turns: 0, flip: false, aspect: "free", upscale: false });
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadUrl = useCallback((url: string, label: string, revoke?: () => void) => {
    const el = new Image();
    el.onload = () => {
      setImg(el);
      setName(label.replace(/\.[a-z0-9]+$/i, "").replace(/[^\w\- ]+/g, "").slice(0, 40) || "photo");
      setFx(NO_FX);
      setGeo({ turns: 0, flip: false, aspect: "free", upscale: false });
      setError("");
      revoke?.();
    };
    el.onerror = () => {
      setError("This picture couldn't be opened. Try a JPEG or PNG.");
      revoke?.();
    };
    el.src = url;
  }, []);

  useEffect(() => {
    if (!open) return;
    if (typeof source === "string") loadUrl(source, "smith-picture");
    else if (source) {
      const url = URL.createObjectURL(source);
      loadUrl(url, source.name, () => URL.revokeObjectURL(url));
    } else {
      setImg(null);
      setError("");
    }
  }, [open, source, loadUrl]);

  const maxPreview = typeof window !== "undefined" && window.innerWidth < 600 ? 640 : 900;

  // Redraw the preview whenever a setting changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || !img || !canvas) return;
    const id = requestAnimationFrame(() => {
      try {
        const base = drawGeometry(img, geo, maxPreview, true);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        canvas.width = base.width;
        canvas.height = base.height;
        ctx.drawImage(base, 0, 0);
        if (!compare && !isNeutral(fx)) {
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          applyFx(data, { ...fx, sharpen: Math.min(100, fx.sharpen + (geo.upscale ? 15 : 0)) });
          ctx.putImageData(data, 0, 0);
        }
      } catch {
        setError("This picture is too large to edit on this device. Try a smaller one.");
      }
    });
    return () => cancelAnimationFrame(id);
  }, [open, img, fx, geo, compare, maxPreview]);

  const render = useCallback(
    (mime: "image/jpeg" | "image/png"): Promise<Blob> =>
      new Promise((resolve, reject) => {
        if (!img) return reject(new Error("no picture"));
        const small = Math.max(img.naturalWidth, img.naturalHeight) <= 1600;
        const canvas = drawGeometry(img, geo, small && geo.upscale ? 3200 : 3000, true);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return reject(new Error("no canvas"));
        if (!isNeutral(fx) || geo.upscale) {
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          applyFx(data, { ...fx, sharpen: Math.min(100, fx.sharpen + (geo.upscale ? 15 : 0)) });
          ctx.putImageData(data, 0, 0);
        }
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("export failed"))), mime, 0.92);
      }),
    [img, fx, geo],
  );

  const save = async (mime: "image/jpeg" | "image/png") => {
    setBusy(true);
    try {
      const blob = await render(mime);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${name}-smith.${mime === "image/png" ? "png" : "jpg"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast.success("Saved to your device.");
    } catch {
      toast.error("Couldn't save that picture. Try a smaller one.");
    } finally {
      setBusy(false);
    }
  };

  const sendToSmith = async () => {
    setBusy(true);
    try {
      const blob = await render("image/jpeg");
      onSendToSmith(new File([blob], `${name}-edited.jpg`, { type: "image/jpeg" }));
      onOpenChange(false);
    } catch {
      toast.error("Couldn't attach that picture.");
    } finally {
      setBusy(false);
    }
  };

  const changed = useMemo(() => !isNeutral(fx) || geo.turns !== 0 || geo.flip || geo.aspect !== "free" || geo.upscale, [fx, geo]);
  const set = (k: keyof Fx, v: number | string) => setFx((f) => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.head}>
          <DialogTitle>Photo studio</DialogTitle>
          <DialogDescription>Sharpen, brighten, crop and fix your pictures. It runs on your phone, so it's free, private and has no daily limit.</DialogDescription>
        </div>
        <div className={styles.body}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) {
                const url = URL.createObjectURL(f);
                loadUrl(url, f.name, () => URL.revokeObjectURL(url));
              }
            }}
          />
          {error && <p className={styles.error} role="alert">{error}</p>}
          {!img ? (
            <div className={styles.empty}>
              <Button onClick={() => fileRef.current?.click()}>Choose a picture</Button>
            </div>
          ) : (
            <>
              <div className={styles.stage}>
                <canvas ref={canvasRef} className={styles.canvas} aria-label="Preview of your picture" />
              </div>
              <div className={styles.row}>
                <Button size="sm" onClick={() => setFx((f) => ({ ...autoEnhance(readPixels(img, geo)), filter: f.filter, warmth: f.warmth, denoise: f.denoise, vignette: f.vignette }))}>✨ Auto enhance</Button>
                <Button
                  size="sm"
                  variant="outline"
                  onPointerDown={() => setCompare(true)}
                  onPointerUp={() => setCompare(false)}
                  onPointerLeave={() => setCompare(false)}
                  onPointerCancel={() => setCompare(false)}
                  disabled={!changed}
                >
                  Hold to compare
                </Button>
                <Button size="sm" variant="ghost" disabled={!changed} onClick={() => { setFx(NO_FX); setGeo({ turns: 0, flip: false, aspect: "free", upscale: false }); }}>Reset</Button>
              </div>

              <div className={styles.group}>
                <span className={styles.label}>Turn and crop</span>
                <div className={styles.chips}>
                  <button type="button" className={styles.chip} onClick={() => setGeo((g) => ({ ...g, turns: (g.turns + 3) % 4 }))}>⟲ Left</button>
                  <button type="button" className={styles.chip} onClick={() => setGeo((g) => ({ ...g, turns: (g.turns + 1) % 4 }))}>⟳ Right</button>
                  <button type="button" className={styles.chip} onClick={() => setGeo((g) => ({ ...g, flip: !g.flip }))}>⇋ Flip</button>
                  {ASPECTS.map((a) => (
                    <button key={a.id} type="button" className={`${styles.chip} ${geo.aspect === a.id ? styles.chipOn : ""}`} onClick={() => setGeo((g) => ({ ...g, aspect: a.id }))}>
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.group}>
                <span className={styles.label}>Look</span>
                <div className={styles.chips}>
                  {FILTERS.map((f) => (
                    <button key={f.id} type="button" className={`${styles.chip} ${fx.filter === f.id ? styles.chipOn : ""}`} onClick={() => set("filter", f.id)}>
                      {f.label}
                    </button>
                  ))}
                  <button type="button" className={`${styles.chip} ${geo.upscale ? styles.chipOn : ""}`} onClick={() => setGeo((g) => ({ ...g, upscale: !g.upscale }))}>
                    Enlarge 2×
                  </button>
                </div>
              </div>

              <div className={styles.sliders}>
                {SLIDERS.map((s) => (
                  <label key={s.key} className={styles.slider}>
                    <span className={styles.sliderTop}>
                      <span>{s.label}</span>
                      <span className={styles.value}>{fx[s.key] as number}</span>
                    </span>
                    <input type="range" min={s.min} max={s.max} value={fx[s.key] as number} onChange={(e) => set(s.key, Number(e.target.value))} />
                  </label>
                ))}
              </div>

              <div className={styles.row}>
                <Button disabled={busy} onClick={() => void save("image/jpeg")}>Save JPEG</Button>
                <Button variant="outline" disabled={busy} onClick={() => void save("image/png")}>Save PNG</Button>
                <Button variant="outline" disabled={busy} onClick={() => void sendToSmith()}>Ask Smith to change it with AI</Button>
              </div>
              <p className={styles.note}>Enlarge 2× makes a small picture bigger and sharper. It cannot add detail that was never there; for a bigger leap, Smith's AI editing can redraw it.</p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** Reads a small copy of the current crop so Auto enhance can measure the real tones. */
function readPixels(img: HTMLImageElement, geo: Geo) {
  const c = drawGeometry(img, { ...geo, upscale: false }, 400, false);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  return ctx.getImageData(0, 0, c.width, c.height);
}
