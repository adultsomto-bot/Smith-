import { useEffect } from "react";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import { useVoiceCall, type CallLatest, type CallPhase } from "../helpers/useVoiceCall";
import { VOICE_LANGS, getGenderPref, setGenderPref, getSpeedPref, setSpeedPref, VOICE_SPEEDS, type VoiceGender } from "../helpers/speechUtils";
import { SmithMark } from "./SmithMark";
import styles from "./VoiceCall.module.css";

interface VoiceCallProps {
  latest: CallLatest;
  send: (text: string) => void;
  stop: () => void;
  onEnd: () => void;
}

const STARTERS = [
  "Quiz me on something I am studying",
  "Tell me a surprising fact",
  "Give me a mock interview",
  "Explain something hard in a fun way",
  "Tell me a short story",
  "Give me a riddle",
];

const STATUS: Record<CallPhase, string> = {
  listening: "I'm listening, go ahead",
  transcribing: "Got it, one moment",
  thinking: "SMITH IS THINKING",
  speaking: "Smith is talking · tap to jump in",
  paused: "Tap the circle when you are ready",
  muted: "Mic is off, tap Unmute to chat",
  error: "No worries, tap the circle to try again",
};

function formatTime(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const VoiceCall = ({ latest, send, stop, onEnd }: VoiceCallProps) => {
  const call = useVoiceCall({ latest, send, stop });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEnd();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onEnd]);

  const { phase } = call;
  const orbLabel =
    phase === "speaking" || phase === "thinking"
      ? "Interrupt Smith"
      : phase === "listening"
        ? "Send what you said now"
        : "Talk to Smith";

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Voice call with Smith">
      <header className={styles.top}>
        <div className={styles.title}>
          <span className={styles.liveDot} aria-hidden="true" />
          <span>Smith</span>
          <span className={styles.time}>{formatTime(call.seconds)}</span>
        </div>
        <label className={styles.lang}>
          <span className={styles.srOnly}>Smith's voice</span>
          <select
            defaultValue={getGenderPref()}
            onChange={(e) => setGenderPref(e.target.value as VoiceGender)}
            aria-label="Smith's voice"
          >
            <option value="auto">Voice: Auto</option>
            <option value="female">Voice: Female</option>
            <option value="male">Voice: Male</option>
            <option value="boy">Voice: Boy</option>
            <option value="girl">Voice: Girl</option>
          </select>
        </label>
        <label className={styles.lang}>
          <span className={styles.srOnly}>How fast Smith talks</span>
          <select
            defaultValue={String(getSpeedPref())}
            onChange={(e) => setSpeedPref(Number(e.target.value))}
            aria-label="How fast Smith talks"
          >
            {VOICE_SPEEDS.map((o) => (
              <option key={o.value} value={String(o.value)}>
                Speed: {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.lang}>
          <span className={styles.srOnly}>Language</span>
          <select value={call.langPref} onChange={(e) => call.changeLang(e.target.value)}>
            {VOICE_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </header>

      <main className={styles.stage}>
        <button
          type="button"
          className={`${styles.orb} ${styles[phase]}`}
          style={{ ["--level" as string]: call.level }}
          onClick={call.tapOrb}
          aria-label={orbLabel}
        >
          <span className={styles.ring} aria-hidden="true" />
          <span className={`${styles.ring} ${styles.ring2}`} aria-hidden="true" />
          <span className={styles.core}>
            {phase === "speaking" ? (
              <span className={styles.bars} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            ) : (
              <SmithMark size={64} thinking={phase === "thinking" || phase === "transcribing"} />
            )}
          </span>
        </button>

        <p className={`${styles.status} ${phase === "thinking" ? styles.statusThinking : ""}`} role="status">
          {STATUS[phase]}
        </p>

        <div className={styles.captions} aria-live="polite">
          {call.voiceSource === "phone" && (
            <p className={styles.caption} style={{ fontSize: "0.78rem", opacity: 0.75 }}>
              Using your phone's built-in voice. Smith's natural voices have a free daily limit and are resting for now.
            </p>
          )}
          {call.heard && phase !== "speaking" && <p className={styles.heard}>{call.heard}</p>}
          {call.caption && (phase === "speaking" || phase === "thinking") && (
            <p className={styles.caption}>{call.caption}</p>
          )}
          {call.error && <p className={styles.error}>{call.error}</p>}
          {!call.heard && !call.caption && !call.error && phase === "listening" && (
            <p className={styles.hint}>Just talk like you would to a friend. Pause, and Smith answers out loud.</p>
          )}
          {!call.heard && !call.caption && !call.error && (phase === "listening" || phase === "paused") && (
            <div className={styles.starters}>
              {STARTERS.map((t) => (
                <button key={t} type="button" className={styles.starter} onClick={() => call.say(t)}>
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      <footer className={styles.controls}>
        <button
          type="button"
          className={`${styles.round} ${call.muted ? styles.roundActive : ""}`}
          onClick={call.toggleMute}
          aria-pressed={call.muted}
          aria-label={call.muted ? "Unmute microphone" : "Mute microphone"}
        >
          {call.muted ? <MicOff size={24} /> : <Mic size={24} />}
          <span>{call.muted ? "Unmute" : "Mute"}</span>
        </button>
        <button type="button" className={`${styles.round} ${styles.end}`} onClick={onEnd} aria-label="End call">
          <PhoneOff size={26} />
          <span>End call</span>
        </button>
      </footer>
    </div>
  );
};

