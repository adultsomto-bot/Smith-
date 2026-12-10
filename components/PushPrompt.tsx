import { BellRing, X } from "lucide-react";
import styles from "./ContactTipBanner.module.css";

interface PushPromptProps {
  busy: boolean;
  onEnable: () => void;
  onClose: () => void;
}

export const PushPrompt = ({ busy, onEnable, onClose }: PushPromptProps) => (
  <div className={styles.banner} role="note">
    <BellRing size={14} className={styles.icon} aria-hidden="true" />
    <p className={styles.text}>
      <strong>Stay on track with Smith.</strong> Get 5 helpful nudges on your phone each day.
    </p>
    <button type="button" className={styles.show} onClick={onEnable} disabled={busy}>
      {busy ? "Turning on…" : "Turn on"}
    </button>
    <button type="button" className={styles.close} onClick={onClose} aria-label="Not now">
      <X size={14} />
    </button>
  </div>
);

