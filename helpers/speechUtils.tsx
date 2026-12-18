import { cleanMath } from "./mathText";
/** Small, dependency-free helpers shared by dictation, read-aloud and the hands-free voice call. */

export type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
};

export function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function speechSynthesisAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

/** Strips Markdown so the voice reads prose instead of symbols. */
export function toSpeakable(markdown: string): string {
  return cleanMath(markdown)
    .replace(/\[\[\s*IMAGE[^\]]*(\]\]|$)/gi, "")
    .replace(/^[ \t]*:::.*$/gm, "")
    .replace(/```flow[\s\S]*?(```|$)/g, " ") // a flow diagram is for the eyes, not the ears
    .replace(/```[\s\S]*?```/g, " (code block omitted) ")
    .replace(/```[\s\S]*$/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " link ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\|/g, " ")
    // Say maths symbols as words so the voice doesn't skip or mangle them.
    .replace(/\s*×\s*/g, " times ").replace(/\s*÷\s*/g, " divided by ").replace(/\s*≈\s*/g, " is approximately ")
    .replace(/\s*≤\s*/g, " is at most ").replace(/\s*≥\s*/g, " is at least ").replace(/\s*≠\s*/g, " is not equal to ")
    .replace(/\s*=\s*/g, " equals ").replace(/²/g, " squared").replace(/³/g, " cubed").replace(/√/g, "square root of ")
    .replace(/π/g, " pi ").replace(/Δ/g, " delta ").replace(/°\s*C\b/g, " degrees Celsius").replace(/°/g, " degrees")
    .replace(/μ/g, " micro ").replace(/Ω/g, " ohms ").replace(/→/g, " gives ")
    .replace(/^[-: ]{3,}$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function chunkSentences(text: string, max = 220): string[] {
  if (!text.trim()) return [];
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    if ((current + s).length > max && current) {
      chunks.push(current.trim());
      current = s;
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/** Languages offered in the voice call. "auto" follows the phone; the server transcriber detects the language itself. */
export const VOICE_LANGS = [
  { code: "auto", label: "Auto (my device)" },
  { code: "en-NG", label: "English (Nigeria)" },
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "fr-FR", label: "Français" },
  { code: "es-ES", label: "Español" },
  { code: "pt-BR", label: "Português" },
  { code: "ar-SA", label: "العربية" },
  { code: "sw-KE", label: "Kiswahili" },
] as const;

const LANG_KEY = "smith:voiceLang:v1";
const ENGINE_KEY = "smith:voiceEngine:v1";
const ENGINE_TTL = 7 * 24 * 60 * 60 * 1000;

export function getLangPref(): string {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && VOICE_LANGS.some((l) => l.code === saved)) return saved;
  } catch {
    // storage blocked
  }
  return "auto";
}

export function setLangPref(code: string): void {
  try {
    localStorage.setItem(LANG_KEY, code);
  } catch {
    // ignore
  }
}

/** The BCP-47 tag the browser should use for a saved choice. */
/** The language the built-in recognizer should expect. Phones in Nigeria get the Nigerian English model, which copes far better with local accents. */
export function recognitionLang(pref: string): string {
  if (pref && pref !== "auto") return pref;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz === "Africa/Lagos" && (!navigator.language || navigator.language.toLowerCase().startsWith("en"))) return "en-NG";
  } catch {
    // ignore
  }
  return resolveLang(pref);
}

export function resolveLang(pref: string): string {
  if (pref && pref !== "auto") return pref;
  if (typeof navigator !== "undefined" && navigator.language) return navigator.language;
  return "en-US";
}

/** If the phone's built-in recognizer failed, remember for a week to use the server transcriber instead. */
export function getStoredEngine(): "browser" | "server" | null {
  try {
    const raw = localStorage.getItem(ENGINE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { engine?: string; at?: number };
    if (parsed.engine === "server" && typeof parsed.at === "number" && Date.now() - parsed.at < ENGINE_TTL) return "server";
  } catch {
    // ignore
  }
  return null;
}

export function storeServerEngine(): void {
  try {
    localStorage.setItem(ENGINE_KEY, JSON.stringify({ engine: "server", at: Date.now() }));
  } catch {
    // ignore
  }
}

/** Picks the most natural installed voice for a language. */
export function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (!speechSynthesisAvailable()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  const wanted = lang.toLowerCase().replace("_", "-");
  const base = wanted.split("-")[0];
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const vl = v.lang.toLowerCase().replace("_", "-");
    let score = -1;
    if (vl === wanted) score = 10;
    else if (vl.split("-")[0] === base) score = 5;
    if (score < 0) continue;
    if (/natural|neural|premium|enhanced|google/i.test(v.name)) score += 3;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

import { primeNaturalAudio } from "./speakNatural";

export type VoiceGender = "auto" | "female" | "male" | "boy" | "girl";
const GENDER_KEY = "smith:voiceGender:v1";

export function getGenderPref(): VoiceGender {
  try {
    const saved = localStorage.getItem(GENDER_KEY);
    if (saved === "female" || saved === "male" || saved === "boy" || saved === "girl") return saved;
  } catch {
    // storage blocked
  }
  return "auto";
}

export function setGenderPref(gender: VoiceGender): void {
  try {
    localStorage.setItem(GENDER_KEY, gender);
  } catch {
    // ignore
  }
}

export { VOICE_SPEEDS, getSpeedPref, setSpeedPref } from "./voiceSpeed";

const FEMALE_NAMES =
  /female|woman|samantha|karen|moira|tessa|fiona|victoria|zira|susan|hazel|heera|aria|jenny|emma|ava|libby|sonia|natasha|clara|michelle|joanna|ivy|kendra|kimberly|salli|amy|sara|nicole|allison|serena|ellen|catherine|google us english/i;
const MALE_NAMES =
  /\bmale\b|daniel|alex\b|fred|david|mark\b|george|james|guy\b|ryan|davis|tom\b|oliver|arthur|thomas|ravi|prabhat|rishi|liam|brian|matthew|aaron|google uk english male/i;

function voiceGender(v: SpeechSynthesisVoice): "female" | "male" | null {
  const name = `${v.name} ${v.voiceURI}`;
  if (FEMALE_NAMES.test(name)) return "female";
  if (MALE_NAMES.test(name)) return "male";
  return null;
}

/** Best installed voice for a language and a wanted gender; falls back to any voice for the language. */
export function pickVoiceFor(lang: string, gender: VoiceGender): SpeechSynthesisVoice | null {
  if (!speechSynthesisAvailable()) return null;
  if (gender === "auto") return pickVoice(lang);
  if (gender === "boy") gender = "male";
  if (gender === "girl") gender = "female";
  const wanted = lang.toLowerCase().replace("_", "-");
  const base = wanted.split("-")[0];
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of window.speechSynthesis.getVoices()) {
    if (voiceGender(v) !== gender) continue;
    const vl = v.lang.toLowerCase().replace("_", "-");
    let score = -1;
    if (vl === wanted) score = 10;
    else if (vl.split("-")[0] === base) score = 5;
    if (score < 0) continue;
    if (/natural|neural|premium|enhanced|google/i.test(v.name)) score += 3;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best ?? pickVoice(lang);
}

/** If no voice of the wanted gender exists on the phone, shift the pitch so the choice is still audible. */
export function voicePitch(gender: VoiceGender, voice: SpeechSynthesisVoice | null): number {
  if (gender === "auto") return 1;
  if (gender === "boy") return 1.6;
  if (gender === "girl") return 1.7;
  if (voice && voiceGender(voice) === gender) return 1;
  return gender === "female" ? 1.2 : 0.7;
}

/** Phones only allow speech after a tap. Calling this inside a tap handler unlocks it for later replies. */
export function primeSpeech(): void {
  primeNaturalAudio();
  if (!speechSynthesisAvailable()) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}

