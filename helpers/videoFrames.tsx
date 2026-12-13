// Turns a recorded or picked video into a few still frames (as JPEG files) that Smith can look at.
// Runs on the person's device: the video itself is never uploaded, and Smith sees the stills, not the sound.

const MAX_SECONDS = 600;
const FRAME_SIDE = 1024;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("seek timeout")), 9000);
    video.onseeked = () => {
      clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      clearTimeout(timer);
      reject(new Error("video error"));
    };
    video.currentTime = t;
  });
}

const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Picks up to `count` evenly spaced moments (never the very first or last frame, which are often black) and returns them as JPEG files. */
export async function videoToFrames(file: File, count: number): Promise<File[]> {
  const n = Math.max(1, Math.min(6, count));
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("load timeout")), 15000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("load error"));
      };
    });
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // Some phone recordings report no length until they are seeked far ahead.
      await seek(video, 1e9).catch(() => undefined);
      duration = video.duration;
    }
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("no duration");
    if (duration > MAX_SECONDS) throw new Error("too long");
    const k = Math.min(1, FRAME_SIDE / Math.max(video.videoWidth, video.videoHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * k));
    canvas.height = Math.max(1, Math.round(video.videoHeight * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    const base = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[^\w\- ]+/g, "").slice(0, 30) || "video";
    const frames: File[] = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? duration / 2 : Math.min(duration - 0.1, Math.max(0.1, ((i + 0.5) / n) * duration));
      await seek(video, t);
      await wait(30);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.82));
      if (!blob) throw new Error("encode failed");
      frames.push(new File([blob], `${base} - frame ${i + 1} of ${n} at ${stamp(t)}.jpg`, { type: "image/jpeg" }));
    }
    canvas.width = 0;
    canvas.height = 0;
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export const isVideoFile = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(f.name);
