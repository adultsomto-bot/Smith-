// Plays natural-sounding server voices during a call. Falls back to the phone's own voice when they are unavailable.
import { postSpeak, SpeakFallback } from "../endpoints/speak_POST.schema";
import type { VoiceGender } from "./speechUtils";
import { getSpeedPref } from "./voiceSpeed";

type NaturalGender = "female" | "male" | "boy" | "girl";
const naturalGender = (g: VoiceGender): NaturalGender => (g === "male" || g === "boy" || g === "girl" ? g : "female");
/** Children's voices are the lighter adult voices played slightly higher and quicker. */
const PLAY_RATE: Record<NaturalGender, number> = { female: 1.02, male: 1, boy: 1.2, girl: 1.22 };

const PREF_KEY = "smith:naturalVoice:v1";
export const MAX_CHUNK = 200;

export function getNaturalPref(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setNaturalPref(on: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, on ? "1" : "0");
  } catch {
    // ignore
  }
}

let audio: HTMLAudioElement | null = null;
let stopCurrent: (() => void) | null = null;
/** When the free voice time runs out, stop asking until this time. */
let pausedUntil = 0;
/** Bumped by stopNatural so a download that finishes after a stop never plays. */
let epoch = 0;

const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

/** Call inside a tap: phones only let a page play audio after a tap, and this unlocks it for the whole call. */
export function primeNaturalAudio(): void {
  try {
    if (!audio) audio = new Audio();
    audio.src = SILENCE;
    void audio.play().catch(() => {});
  } catch {
    // ignore
  }
}

export function naturalAvailable(lang: string): boolean {
  return getNaturalPref() && lang.toLowerCase().startsWith("en") && Date.now() >= pausedUntil;
}

const cache = new Map<string, Promise<Blob | null>>();

function fetchVoice(text: string, voice: NaturalGender): Promise<Blob | null> {
  const key = `${voice}|${text}`;
  let p = cache.get(key);
  if (!p) {
    p = postSpeak({ text, voice }).then(
      (b) => b,
      (err) => {
        if (err instanceof SpeakFallback && /503|429/.test(err.message)) pausedUntil = Date.now() + 10 * 60_000;
        return null;
      },
    );
    cache.set(key, p);
    if (cache.size > 30) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

/** Start downloading a sentence's audio before it is its turn to be spoken. */
export function prefetchNatural(text: string, gender: VoiceGender): void {
  void fetchVoice(text, naturalGender(gender));
}

/** Speaks the text. Resolves true when it played, false when the caller should use the phone's voice instead. */
export async function playNatural(text: string, gender: VoiceGender, patienceMs?: number): Promise<boolean> {
  const mine = epoch;
  const pending = fetchVoice(text, naturalGender(gender));
  // With a patience limit, a slow voice service means "use the phone's voice now" instead of silence.
  const blob = patienceMs ? await Promise.race([pending, new Promise<"slow">((r) => setTimeout(() => r("slow"), patienceMs))]) : await pending;
  if (blob === "slow") return false;
  cache.delete(`${naturalGender(gender)}|${text}`);
  if (mine !== epoch) return true;
  if (!blob) return false;
  if (!audio) audio = new Audio();
  const el = audio;
  const url = URL.createObjectURL(blob);
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      el.onended = null;
      el.onerror = null;
      stopCurrent = null;
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    stopCurrent = () => {
      try {
        el.pause();
      } catch {
        // ignore
      }
      finish(true);
    };
    el.onended = () => finish(true);
    el.onerror = () => finish(false);
    try {
      const g = naturalGender(gender);
      (el as any).preservesPitch = g === "female" || g === "male";
      (el as any).webkitPreservesPitch = g === "female" || g === "male";
      const rate = Math.min(2, Math.max(0.5, PLAY_RATE[g] * getSpeedPref()));
      el.defaultPlaybackRate = rate;
      el.playbackRate = rate;
    } catch {
      // ignore
    }
    el.src = url;
    el.play().catch(() => finish(false));
  });
}

export function stopNatural(): void {
  epoch += 1;
  stopCurrent?.();
}

/** Cuts text into pieces the voice service accepts, at the nicest break it can find. */
export function splitForVoice(text: string): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > MAX_CHUNK) {
    const window = rest.slice(0, MAX_CHUNK);
    let cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
    if (cut < 60) cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(": "));
    if (cut < 60) cut = window.lastIndexOf(" ");
    if (cut < 20) cut = MAX_CHUNK - 1;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}
