import { postTranscribe } from "../endpoints/transcribe_POST.schema";
import { getRecognitionCtor, getStoredEngine, recognitionLang, resolveLang, storeServerEngine } from "./speechUtils";

/**
 * One spoken phrase at a time, from whichever engine works on this device:
 *  - "browser": the phone's built-in recognizer (free, instant, but flaky on some phones and home-screen apps);
 *  - "server": records the phrase, stops when the person pauses, and Smith's transcriber turns it into text.
 * If the built-in recognizer fails, Smith quietly switches to the server one.
 */

export type FailureKind = "denied" | "nomic" | "network" | "unsupported" | "failed";
export type ListenFailure = { kind: FailureKind; message: string };

export type ListenHandlers = {
  onInterim?: (text: string) => void;
  /** Microphone loudness from 0 to 1 (server engine only). */
  onLevel?: (level: number) => void;
  /** The phrase ended and is being turned into text. */
  onProcessing?: () => void;
  /** One phrase finished. Empty text means nothing was heard. */
  onResult: (text: string) => void;
  onFailure: (failure: ListenFailure) => void;
};

export type Listener = {
  /** Stop recording now and deliver what was heard so far. */
  finish: () => void;
  /** Stop and throw everything away. No callback fires afterwards. */
  cancel: () => void;
};

const NOOP: Listener = { finish: () => {}, cancel: () => {} };

export function browserEngineAvailable(): boolean {
  return getRecognitionCtor() !== null;
}

export function serverEngineAvailable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined" &&
    (typeof window === "undefined" || window.isSecureContext !== false)
  );
}

export function listenerAvailable(): boolean {
  return browserEngineAvailable() || serverEngineAvailable();
}

const MESSAGES: Record<FailureKind, string> = {
  denied: "Microphone access is blocked. Allow the microphone for Smith in your browser or phone settings, then try again.",
  nomic: "Smith can't find a microphone on this device.",
  network: "Voice needs an internet connection. Check your connection and try again.",
  unsupported: "Voice isn't supported in this browser.",
  failed: "The microphone stopped unexpectedly. Please try again.",
};

function failure(kind: FailureKind, message?: string): ListenFailure {
  return { kind, message: message ?? MESSAGES[kind] };
}

// ---------------------------------------------------------------- browser engine

function browserListener(lang: string, h: ListenHandlers): Listener {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    queueMicrotask(() => h.onFailure(failure("unsupported")));
    return NOOP;
  }
  let rec: InstanceType<typeof Ctor>;
  try {
    rec = new Ctor();
  } catch {
    queueMicrotask(() => h.onFailure(failure("unsupported")));
    return NOOP;
  }
  // Own end-of-speech timer: the phone's built-in one cuts people off at the first short pause.
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = lang;
  try {
    rec.maxAlternatives = 1;
  } catch {
    // optional
  }

  let finalText = "";
  let interim = "";
  let failed = false;
  let done = false;
  let userStopped = false;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let lastShown = "";
  let lastWasFinal = false;
  const startedAt = Date.now();

  const endSoon = () => {
    // Quick answers ("yes", "stop") finish fast; longer sentences get room for a thinking pause.
    const words = lastShown.split(/\s+/).filter(Boolean).length;
    // When the phone's recognizer has already marked the last words as final, it decided the sentence ended: answer fast.
    const wait = lastWasFinal ? 450 : words <= 2 ? 700 : words <= 6 ? 950 : 1250;
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => {
      userStopped = true;
      try { rec.stop(); } catch { /* already stopped */ }
    }, wait);
  };
  const noSpeech = setTimeout(() => {
    if (!lastShown && !done) {
      userStopped = true;
      try { rec.stop(); } catch { /* already stopped */ }
    }
  }, 9000);

  rec.onresult = (e) => {
    if (done) return;
    const parts: { text: string; final: boolean }[] = [];
    for (let k = 0; k < e.results.length; k++) {
      const r = e.results[k];
      parts.push({ text: String(r[0].transcript ?? "").trim(), final: !!r.isFinal });
    }
    // Some Android phones repeat the whole sentence in every new result. Keep only the fullest one.
    const kept: typeof parts = [];
    for (const p of parts) {
      const prev = kept[kept.length - 1];
      if (prev && p.text.toLowerCase().startsWith(prev.text.toLowerCase())) kept[kept.length - 1] = p;
      else kept.push(p);
    }
    finalText = kept.filter((p) => p.final).map((p) => p.text).join(" ");
    interim = kept.filter((p) => !p.final).map((p) => p.text).join(" ");
    const shown = (finalText + " " + interim).trim();
    lastWasFinal = !!finalText && !interim;
    if (shown && shown !== lastShown) {
      lastShown = shown;
      h.onInterim?.(shown);
      endSoon();
    }
  };
  rec.onerror = (e) => {
    if (done) return;
    const code: string = e?.error ?? "";
    if (code === "no-speech" || code === "aborted") return;
    failed = true;
    clearTimeout(silenceTimer);
    clearTimeout(noSpeech);
    if (code === "not-allowed" || code === "service-not-allowed") h.onFailure(failure("denied"));
    else if (code === "audio-capture") h.onFailure(failure("nomic"));
    else if (code === "network") h.onFailure(failure("network"));
    else if (code === "language-not-supported") h.onFailure(failure("failed", "language-not-supported"));
    else h.onFailure(failure("failed"));
  };
  rec.onend = () => {
    if (done) return;
    done = true;
    clearTimeout(silenceTimer);
    clearTimeout(noSpeech);
    if (failed) return;
    const text = (finalText || interim ? `${finalText} ${interim}` : "").trim();
    // An engine that ends instantly with no sound and no error is broken on this phone.
    if (!text && !userStopped && Date.now() - startedAt < 700) {
      h.onFailure(failure("failed", "The built-in voice recognizer didn't start."));
      return;
    }
    h.onResult(text);
  };

  try {
    rec.start();
  } catch {
    done = true;
    queueMicrotask(() => h.onFailure(failure("failed")));
    return NOOP;
  }

  return {
    finish: () => {
      userStopped = true;
      try {
        rec.stop();
      } catch {
        // already stopped
      }
    },
    cancel: () => {
      done = true;
      clearTimeout(silenceTimer);
      clearTimeout(noSpeech);
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // already stopped
      }
    },
  };
}

// ---------------------------------------------------------------- server engine

function pickMime(): string | undefined {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      // keep looking
    }
  }
  return undefined;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

const MAX_PHRASE_MS = 45_000;
const NO_SPEECH_MS = 9_000;
const PAUSE_SHORT_MS = 750; // a quick reply like "yes"
const PAUSE_LONG_MS = 1100; // a longer sentence: room for a thinking pause

function serverListener(langCode: string | undefined, h: ListenHandlers, hint?: string): Listener {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let cancelled = false;
  let finished = false;
  let heardSpeech = false;
  const chunks: Blob[] = [];

  const cleanup = () => {
    if (timer) clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    try {
      void ctx?.close();
    } catch {
      // ignore
    }
    ctx = null;
  };

  const stopRecording = () => {
    if (finished) return;
    finished = true;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
        return;
      } catch {
        // fall through
      }
    }
    cleanup();
    if (!cancelled) h.onResult("");
  };

  const begin = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      if (cancelled) return;
      const name = (err as { name?: string } | null)?.name ?? "";
      if (name === "NotAllowedError" || name === "SecurityError") h.onFailure(failure("denied"));
      else if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") h.onFailure(failure("nomic"));
      else h.onFailure(failure("failed"));
      return;
    }
    if (cancelled) {
      cleanup();
      return;
    }
    if (finished) {
      cleanup();
      h.onResult("");
      return;
    }

    try {
      const mime = pickMime();
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const type = (recorder.mimeType || mime || "audio/webm").split(";")[0];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        cleanup();
        if (cancelled) return;
        const blob = new Blob(chunks, { type });
        if (!heardSpeech || blob.size < 1500) {
          h.onResult("");
          return;
        }
        h.onProcessing?.();
        try {
          const base64 = await blobToBase64(blob);
          const { text } = await postTranscribe({ audio: base64, mime: type, ...(langCode ? { lang: langCode } : {}), ...(hint ? { hint } : {}) });
          if (!cancelled) h.onResult(text.trim());
        } catch (err) {
          if (cancelled) return;
          const message = err instanceof Error && err.message ? err.message : MESSAGES.failed;
          h.onFailure(failure("failed", message));
        }
      };
      recorder.start(250);
    } catch {
      cleanup();
      if (!cancelled) h.onFailure(failure("failed"));
      return;
    }

    // Level meter and "the person stopped talking" detection.
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      ctx = new AC();
      void ctx.resume?.();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now();
      // The quiet level is tracked all the time (it falls fast and rises slowly), so someone who starts talking at once is still heard.
      let floor = 0.02;
      let lastVoice = Date.now();
      let voiceMs = 0;
      timer = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const x = (buf[i] - 128) / 128;
          sum += x * x;
        }
        const rms = Math.sqrt(sum / buf.length);
        h.onLevel?.(Math.min(1, rms * 6));
        const now = Date.now();
        floor = rms < floor ? rms : floor + (rms - floor) * 0.002;
        if (now - startedAt < 250) return;
        if (rms > Math.max(0.022, floor * 2.2 + 0.008)) {
          heardSpeech = true;
          lastVoice = now;
          voiceMs += 80;
        }
        const pause = voiceMs < 1600 ? PAUSE_SHORT_MS : PAUSE_LONG_MS;
        if (heardSpeech && now - lastVoice > pause) stopRecording();
        else if (!heardSpeech && now - startedAt > NO_SPEECH_MS) stopRecording();
        else if (now - startedAt > MAX_PHRASE_MS) stopRecording();
      }, 80);
    } catch {
      // No level meter: fall back to a fixed recording window so the phrase is still captured.
      heardSpeech = true;
      setTimeout(stopRecording, 7000);
    }
  };

  void begin();

  return {
    finish: () => {
      // If the person tapped "done" while they were talking, count it as speech.
      stopRecording();
    },
    cancel: () => {
      cancelled = true;
      finished = true;
      try {
        if (recorder && recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
    },
  };
}

// ---------------------------------------------------------------- public entry

/** Starts listening for one phrase, with automatic fallback from the built-in recognizer to the server one. */
export function listen(langPref: string, handlers: ListenHandlers, opts: { hint?: string } = {}): Listener {
  let cancelled = false;
  let current: Listener = NOOP;
  let sessionServerOnly = false;
  let triedDefaultLang = false;

  const run = (engine: "browser" | "server") => {
    const wrapped: ListenHandlers = {
      ...handlers,
      onFailure: (f) => {
        if (cancelled) return;
        // The phone has no Nigerian English model: use its normal language instead of giving up on the built-in recognizer.
        if (engine === "browser" && f.message === "language-not-supported" && !triedDefaultLang) {
          triedDefaultLang = true;
          run("browser");
          return;
        }
        const canFallBack = engine === "browser" && f.kind !== "nomic" && serverEngineAvailable();
        if (canFallBack) {
          if (f.kind === "unsupported" || f.kind === "failed" || f.kind === "network") storeServerEngine();
          sessionServerOnly = true;
          run("server");
          return;
        }
        handlers.onFailure(f);
      },
    };
    current =
      engine === "browser"
        ? browserListener(triedDefaultLang ? resolveLang(langPref) : recognitionLang(langPref), wrapped)
        : serverListener(langPref === "auto" ? undefined : langPref, wrapped, opts.hint);
  };

  const preferServer = sessionServerOnly || getStoredEngine() === "server" || !browserEngineAvailable();
  if (preferServer && serverEngineAvailable()) run("server");
  else if (browserEngineAvailable()) run("browser");
  else queueMicrotask(() => handlers.onFailure(failure("unsupported")));

  return {
    finish: () => current.finish(),
    cancel: () => {
      cancelled = true;
      current.cancel();
    },
  };
}

