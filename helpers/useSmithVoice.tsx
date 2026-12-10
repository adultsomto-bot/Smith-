import { useCallback, useEffect, useRef, useState } from "react";
import { listen, listenerAvailable, type Listener } from "./speechListener";
import {
  chunkSentences,
  getLangPref,
  pickVoice,
  resolveLang,
  speechSynthesisAvailable,
  toSpeakable,
} from "./speechUtils";

/** Silent phrases in a row before dictation switches itself off. */
const MAX_SILENT_PHRASES = 2;

export function useSmithVoice() {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const listenerRef = useRef<Listener | null>(null);
  const runRef = useRef(0);
  const stoppedRef = useRef(false);
  const speakTokenRef = useRef(0);

  const dictationSupported = typeof window !== "undefined" && listenerAvailable();
  const speechSupported = speechSynthesisAvailable();

  const endDictation = useCallback(() => {
    runRef.current += 1;
    listenerRef.current?.cancel();
    listenerRef.current = null;
    setListening(false);
    setTranscribing(false);
  }, []);

  const stopDictation = useCallback(() => {
    stoppedRef.current = true;
    const listener = listenerRef.current;
    if (!listener) {
      endDictation();
      return;
    }
    const run = runRef.current;
    listener.finish();
    // Safety net: if the engine never reports back, switch the mic off anyway.
    setTimeout(() => {
      if (run === runRef.current && listenerRef.current === listener) endDictation();
    }, 12000);
  }, [endDictation]);

  /**
   * Dictation keeps listening, phrase after phrase, until the person taps stop or stays quiet.
   * onTranscript gets everything confirmed so far (ending in a space) and the phrase still being heard.
   */
  const startDictation = useCallback(
    (onTranscript: (finalText: string, interim: string) => void, onProblem?: (message: string) => void): boolean => {
      if (!listenerAvailable()) return false;
      endDictation();
      if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
      setSpeakingId(null);
      speakTokenRef.current += 1;

      const run = runRef.current;
      stoppedRef.current = false;
      let committed = "";
      let silent = 0;
      setListening(true);

      const cleanPhrase = (s: string) => s.replace(/\s+/g, " ").trim();

      const next = () => {
        if (run !== runRef.current) return;
        listenerRef.current = listen(getLangPref(), {
          onInterim: (text) => {
            if (run !== runRef.current) return;
            onTranscript(committed, cleanPhrase(text));
          },
          onProcessing: () => {
            if (run === runRef.current) setTranscribing(true);
          },
          onResult: (text) => {
            if (run !== runRef.current) return;
            listenerRef.current = null;
            setTranscribing(false);
            const phrase = cleanPhrase(text);
            if (phrase) {
              committed += `${phrase} `;
              silent = 0;
              onTranscript(committed, "");
            } else {
              silent += 1;
            }
            if (stoppedRef.current || silent >= MAX_SILENT_PHRASES) endDictation();
            else next();
          },
          onFailure: (failure) => {
            if (run !== runRef.current) return;
            listenerRef.current = null;
            endDictation();
            onProblem?.(failure.message);
          },
        });
      };

      next();
      return true;
    },
    [endDictation],
  );

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
    setSpeakingId(null);
  }, []);

  const speak = useCallback(
    (id: string, markdown: string) => {
      if (!speechSupported) return;
      window.speechSynthesis.cancel();
      const token = ++speakTokenRef.current;
      const chunks = chunkSentences(toSpeakable(markdown));
      if (chunks.length === 0) return;
      setSpeakingId(id);
      const lang = resolveLang(getLangPref());
      const next = (i: number) => {
        if (token !== speakTokenRef.current) return;
        if (i >= chunks.length) {
          setSpeakingId(null);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[i]);
        utterance.lang = lang;
        const voice = pickVoice(lang);
        if (voice) utterance.voice = voice;
        utterance.onend = () => next(i + 1);
        utterance.onerror = () => {
          if (token === speakTokenRef.current) setSpeakingId(null);
        };
        window.speechSynthesis.speak(utterance);
      };
      next(0);
    },
    [speechSupported],
  );

  useEffect(
    () => () => {
      runRef.current += 1;
      listenerRef.current?.cancel();
      try {
        if (speechSynthesisAvailable()) window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    },
    [],
  );

  return {
    listening,
    transcribing,
    speakingId,
    dictationSupported,
    speechSupported,
    startDictation,
    stopDictation,
    speak,
    stopSpeaking,
  };
}

