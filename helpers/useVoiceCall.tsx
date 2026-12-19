import { MAX_CHUNK, naturalAvailable, playNatural, prefetchNatural, splitForVoice, stopNatural } from "./speakNatural";
import { useCallback, useEffect, useRef, useState } from "react";
import { listen, listenerAvailable, type Listener } from "./speechListener";
import {
  chunkSentences,
  getLangPref,
  getGenderPref,
  pickVoiceFor,
  voicePitch,
  resolveLang,
  setLangPref,
  speechSynthesisAvailable,
  toSpeakable,
  getSpeedPref,
} from "./speechUtils";

export type CallPhase = "listening" | "transcribing" | "thinking" | "speaking" | "paused" | "muted" | "error";

export type CallLatest = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: "streaming" | "done" | "error" | "stopped";
  error?: string;
} | null;

/** Empty listening rounds in a row before the call pauses itself (saves battery and data). */
const MAX_EMPTY_ROUNDS = 4;
/** Give up waiting for a reply that never starts. */
const REPLY_START_TIMEOUT = 25_000;

/**
 * The hands-free call loop: listen → send → Smith thinks → Smith speaks each sentence as it arrives → listen again.
 * Everything runs in the browser (speech in, speech out), so the call adds no hosting cost beyond the chat reply itself.
 */
export function useVoiceCall(opts: {
  latest: CallLatest;
  send: (text: string) => void;
  stop: () => void;
  onFatal?: () => void;
}) {
  const [phase, setPhaseState] = useState<CallPhase>("listening");
  const [heard, setHeard] = useState("");
  const [caption, setCaption] = useState("");
  const [voiceSource, setVoiceSource] = useState<"natural" | "phone" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [level, setLevel] = useState(0);
  const [langPref, setLangPrefState] = useState(getLangPref);

  const optsRef = useRef(opts);
  optsRef.current = opts;
  const phaseRef = useRef<CallPhase>("listening");
  const openRef = useRef(false);
  const mutedRef = useRef(false);
  const langRef = useRef(langPref);
  const listenerRef = useRef<Listener | null>(null);
  const epochRef = useRef(0);
  const emptyRef = useRef(0);
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waitTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // reply tracking
  const waitingRef = useRef(false);
  const baselineRef = useRef<string | null>(null);
  const currentIdRef = useRef<string | null>(null);
  const spokenRawRef = useRef(0);
  const replyDoneRef = useRef(false);
  const replyErrorRef = useRef<string | null>(null);
  const queueRef = useRef<string[]>([]);
  const speakingRef = useRef(false);
  const speakTokenRef = useRef(0);
  const firstPieceRef = useRef(true);
  const fillerTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fillerCountRef = useRef(0);

  const setPhase = (p: CallPhase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timersRef.current.delete(t);
      fn();
    }, ms);
    timersRef.current.add(t);
  };

  const cancelListener = () => {
    epochRef.current += 1;
    listenerRef.current?.cancel();
    listenerRef.current = null;
    setLevel(0);
  };

  const cancelSpeech = () => {
    clearTimeout(fillerTimerRef.current);
    speakTokenRef.current += 1;
    queueRef.current = [];
    speakingRef.current = false;
    clearTimeout(watchdogRef.current);
    stopNatural();
    try {
      if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  };

  // The functions below call each other, so they live on a ref that is refreshed every render.
  const api = useRef({} as {
    startListening: () => void;
    submit: (text: string) => void;
    pump: () => void;
    filler: () => void;
    finishIfDone: () => void;
  });

  api.current.startListening = () => {
    if (!openRef.current || mutedRef.current || waitingRef.current || speakingRef.current) return;
    cancelListener();
    const epoch = epochRef.current;
    setError(null);
    setHeard("");
    setPhase("listening");
    const last = optsRef.current.latest;
    const hint = last?.role === "assistant" ? toSpeakable(last.content).slice(-300) : undefined;
    listenerRef.current = listen(langRef.current, {
      onInterim: (text) => {
        if (epoch === epochRef.current) setHeard(text);
      },
      onLevel: (v) => {
        if (epoch !== epochRef.current) return;
        const rounded = Math.round(v * 10) / 10;
        setLevel((prev) => (prev === rounded ? prev : rounded));
      },
      onProcessing: () => {
        if (epoch !== epochRef.current) return;
        setLevel(0);
        setPhase("transcribing");
      },
      onResult: (text) => {
        if (epoch !== epochRef.current) return;
        listenerRef.current = null;
        setLevel(0);
        if (text) {
          emptyRef.current = 0;
          api.current.submit(text);
        } else {
          emptyRef.current += 1;
          if (emptyRef.current >= MAX_EMPTY_ROUNDS) setPhase("paused");
          else later(() => api.current.startListening(), 200);
        }
      },
      onFailure: (failure) => {
        if (epoch !== epochRef.current) return;
        listenerRef.current = null;
        setLevel(0);
        setError(failure.message);
        setPhase("error");
      },
    }, { hint });
  };

  api.current.submit = (text: string) => {
    setHeard(text);
    setCaption("");
    waitingRef.current = true;
    replyDoneRef.current = false;
    replyErrorRef.current = null;
    spokenRawRef.current = 0;
    firstPieceRef.current = true;
    currentIdRef.current = null;
    baselineRef.current = optsRef.current.latest?.id ?? null;
    queueRef.current = [];
    setPhase("thinking");
    clearTimeout(waitTimerRef.current);
    waitTimerRef.current = setTimeout(() => {
      if (waitingRef.current && currentIdRef.current == null) {
        waitingRef.current = false;
        setError("Smith didn't answer. Tap the circle to try again.");
        setPhase("paused");
      }
    }, REPLY_START_TIMEOUT);
    // If the answer is slow, say a short "hmm" so the call never goes silent and still feels like a conversation.
    clearTimeout(fillerTimerRef.current);
    fillerTimerRef.current = setTimeout(() => api.current.filler(), 1300);
    optsRef.current.send(text);
  };

  api.current.filler = () => {
    if (!openRef.current || !waitingRef.current || speakingRef.current || queueRef.current.length > 0 || currentIdRef.current != null) return;
    if (!speechSynthesisAvailable()) return;
    const FILLERS = ["Hmm.", "Okay.", "Let me think.", "Right, one second.", "Mm-hm."];
    const word = FILLERS[fillerCountRef.current++ % FILLERS.length];
    const token = speakTokenRef.current;
    speakingRef.current = true;
    const done = () => {
      if (token !== speakTokenRef.current) return;
      clearTimeout(watchdogRef.current);
      speakingRef.current = false;
      api.current.pump();
    };
    try {
      const lang = resolveLang(langRef.current);
      const gender = getGenderPref();
      const u = new SpeechSynthesisUtterance(word);
      u.lang = lang;
      const voice = pickVoiceFor(lang, gender);
      if (voice) u.voice = voice;
      u.pitch = voicePitch(gender, voice);
      u.rate = Math.min(2, Math.max(0.5, 1.05 * getSpeedPref()));
      u.onend = done;
      u.onerror = done;
      clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(done, 3000);
      window.speechSynthesis.speak(u);
    } catch {
      speakingRef.current = false;
    }
  };

  api.current.finishIfDone = () => {
    if (!replyDoneRef.current || queueRef.current.length > 0 || speakingRef.current) return;
    waitingRef.current = false;
    clearTimeout(waitTimerRef.current);
    if (replyErrorRef.current) {
      setError(replyErrorRef.current);
      setPhase("paused");
      return;
    }
    if (mutedRef.current) {
      setPhase("muted");
      return;
    }
    later(() => api.current.startListening(), 120);
  };

  api.current.pump = () => {
    if (speakingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) {
      api.current.finishIfDone();
      return;
    }
    speakingRef.current = true;
    setPhase("speaking");
    setCaption(next);
    const token = speakTokenRef.current;
    let ended = false;
    const end = () => {
      if (ended || token !== speakTokenRef.current) return;
      ended = true;
      clearTimeout(watchdogRef.current);
      speakingRef.current = false;
      api.current.pump();
    };
    const lang = resolveLang(langRef.current);
    const gender = getGenderPref();
    const speakWithPhoneVoice = (text: string) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        const voice = pickVoiceFor(lang, gender);
        if (voice) u.voice = voice;
        u.pitch = voicePitch(gender, voice);
        u.rate = Math.min(2, Math.max(0.5, 1.03 * getSpeedPref()));
        u.onend = end;
        u.onerror = end;
        clearTimeout(watchdogRef.current);
        watchdogRef.current = setTimeout(end, 4000 + text.length * 140);
        window.speechSynthesis.speak(u);
      } catch {
        end();
      }
    };

    if (naturalAvailable(lang)) {
      // A natural voice from the server, one short piece at a time. Anything it cannot do goes to the phone's voice.
      const pieces = splitForVoice(next);
      const text = pieces[0] ?? next;
      if (pieces.length > 1) queueRef.current.unshift(...pieces.slice(1));
      setCaption(text);
      {
        const upcoming = queueRef.current[0];
        if (upcoming && upcoming.length <= MAX_CHUNK) prefetchNatural(upcoming, gender);
      }
      clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(end, 20000 + text.length * 120);
      // The first piece of a reply must not leave the person in silence: if the server voice is slow, the phone's voice starts instead.
      const patience = firstPieceRef.current ? 1500 : undefined;
      firstPieceRef.current = false;
      void playNatural(text, gender, patience).then((ok) => {
        if (token !== speakTokenRef.current || ended) return;
        if (ok) {
          setVoiceSource("natural");
          end();
        } else if (speechSynthesisAvailable()) {
          setVoiceSource("phone");
          speakWithPhoneVoice(text);
        }
        else end();
      });
      return;
    }
    speakWithPhoneVoice(next);
  };

  const enqueue = (chunks: string[]) => {
    if (chunks.length === 0) return;
    clearTimeout(fillerTimerRef.current);
    const natural = naturalAvailable(resolveLang(langRef.current));
    if (!speechSynthesisAvailable() && !natural) {
      setCaption(chunks[chunks.length - 1]);
      return;
    }
    for (const chunk of chunks) {
      const q = queueRef.current;
      // Fewer, fuller pieces sound smoother and use less of the free voice time.
      if (natural && q.length > 0 && q[q.length - 1].length + 1 + chunk.length <= MAX_CHUNK) q[q.length - 1] += ` ${chunk}`;
      else q.push(chunk);
    }
    api.current.pump();
  };

  // Follow the reply as it streams in and speak each finished sentence straight away.
  const latest = opts.latest;
  useEffect(() => {
    if (!openRef.current || !waitingRef.current) return;
    const l = latest;
    if (!l || l.role !== "assistant") return;
    if (currentIdRef.current == null) {
      if (l.id === baselineRef.current) return;
      currentIdRef.current = l.id;
      clearTimeout(waitTimerRef.current);
    }
    if (l.id !== currentIdRef.current) return;

    const finished = !!l.status && l.status !== "streaming";
    const raw = l.content;
    let upto = raw.length;
    if (!finished) {
      const from = spokenRawRef.current;
      const rest = raw.slice(from);
      const m = /[\s\S]*[.!?\n](?=\s)/.exec(rest);
      upto = m ? from + m[0].length : from;
      // Start talking sooner: the first words go out at the first comma instead of waiting for a full sentence.
      if (!m && from === 0 && rest.length >= 24) {
        const early = /^[\s\S]{12,}?[,;:—](?=\s)/.exec(rest);
        if (early) upto = early[0].length;
        // No comma yet? Do not wait for the whole sentence: start at a word boundary once there is enough to say.
        else if (rest.length >= 55) {
          const cut = rest.lastIndexOf(" ", 55);
          if (cut >= 25) upto = cut + 1;
        }
      }
      // Never speak half of a code block.
      if ((raw.slice(0, upto).match(/```/g) ?? []).length % 2 === 1) upto = from;
      // Nor half of a picture marker like [[IMAGE: thermocouple]] that is still being typed.
      if (/\[\[\s*I[^\]]*$/i.test(raw.slice(0, upto))) upto = from;
    }
    if (upto > spokenRawRef.current) {
      const segment = raw.slice(spokenRawRef.current, upto);
      spokenRawRef.current = upto;
      if (segment.trim() !== "[[NO_REPLY]]") enqueue(chunkSentences(toSpeakable(segment)));
    }
    if (finished) {
      replyDoneRef.current = true;
      if (l.status === "error") replyErrorRef.current = l.error ?? "Smith ran into a problem. Tap the circle to try again.";
      api.current.pump();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?.id, latest?.content, latest?.status]);

  // Open / close lifecycle (the component only mounts while the call is on screen).
  useEffect(() => {
    openRef.current = true;
    mutedRef.current = false;
    waitingRef.current = false;
    emptyRef.current = 0;
    const tick = setInterval(() => setSeconds((s) => s + 1), 1000);
    let lock: any = null;
    const requestLock = () => {
      try {
        (navigator as any).wakeLock?.request("screen").then((l: any) => (lock = l)).catch(() => {});
      } catch {
        // not supported
      }
    };
    requestLock();
    later(() => api.current.startListening(), 300);

    const onVisible = () => {
      if (document.visibilityState !== "visible" || !openRef.current) return;
      if (!lock || lock.released) requestLock();
      if (phaseRef.current === "listening" && !listenerRef.current) api.current.startListening();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      openRef.current = false;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current.clear();
      clearTimeout(waitTimerRef.current);
      cancelListener();
      cancelSpeech();
      try {
        lock?.release?.();
      } catch {
        // ignore
      }
      if (waitingRef.current) optsRef.current.stop();
      waitingRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Tap on the big circle: interrupt Smith, finish your sentence early, or wake the call back up. */
  const tapOrb = useCallback(() => {
    const p = phaseRef.current;
    if (p === "speaking" || p === "thinking" || p === "transcribing") {
      if (p === "transcribing") return;
      cancelSpeech();
      optsRef.current.stop();
      waitingRef.current = false;
      replyDoneRef.current = true;
      clearTimeout(waitTimerRef.current);
      setCaption("");
      later(() => api.current.startListening(), 200);
    } else if (p === "listening") {
      listenerRef.current?.finish();
    } else {
      if (p === "muted") {
        mutedRef.current = false;
        setMuted(false);
      }
      emptyRef.current = 0;
      api.current.startListening();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMute = useCallback(() => {
    if (mutedRef.current) {
      mutedRef.current = false;
      setMuted(false);
      if (!waitingRef.current && !speakingRef.current) api.current.startListening();
    } else {
      mutedRef.current = true;
      setMuted(true);
      cancelListener();
      if (!waitingRef.current && !speakingRef.current) setPhase("muted");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeLang = useCallback((code: string) => {
    setLangPref(code);
    langRef.current = code;
    setLangPrefState(code);
    if (phaseRef.current === "listening" || phaseRef.current === "paused" || phaseRef.current === "error") {
      cancelListener();
      later(() => api.current.startListening(), 150);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    supported: typeof window !== "undefined" && listenerAvailable(),
    phase,
    heard,
    caption,
    error,
    seconds,
    muted,
    level,
    langPref,
    voiceSource,
    tapOrb,
    say: (text: string) => api.current.submit(text),
    toggleMute,
    changeLang,
  };
}

