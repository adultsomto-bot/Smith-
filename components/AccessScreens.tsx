import { useState } from "react";
import { CloudOff, Construction, Info, CheckCircle2, TriangleAlert, X, RefreshCw, LogOut } from "lucide-react";
import { SmithMark } from "./SmithMark";
import { Button } from "./Button";
import styles from "./AccessScreens.module.css";

/** Shown for a moment while Smith checks who is signed in. */
export const SplashScreen = () => (
  <div className={styles.screen} role="status" aria-label="Loading Smith">
    <div className={styles.splash}>
      <SmithMark size={64} thinking />
      <span className={styles.wordmark}>Smith</span>
    </div>
  </div>
);

interface MaintenanceScreenProps {
  message: string;
  onLogout?: () => void;
}

export const MaintenanceScreen = ({ message, onLogout }: MaintenanceScreenProps) => (
  <div className={styles.screen}>
    <div className={styles.card}>
      <span className={styles.badge}>
        <Construction size={26} />
      </span>
      <h1 className={styles.title}>Smith is getting an upgrade</h1>
      <p className={styles.text}>{message}</p>
      <div className={styles.actions}>
        <Button shape="pill" onClick={() => window.location.reload()}>
          <RefreshCw /> Check again
        </Button>
        {onLogout && (
          <Button variant="ghost" shape="pill" onClick={onLogout}>
            <LogOut /> Log out
          </Button>
        )}
      </div>
    </div>
  </div>
);

export const RetryScreen = ({ onRetry }: { onRetry: () => void }) => (
  <div className={styles.screen}>
    <div className={styles.card}>
      <span className={styles.badge}>
        <CloudOff size={26} />
      </span>
      <h1 className={styles.title}>Can't reach Smith</h1>
      <p className={styles.text}>Check your internet connection. You stay signed in, so nothing is lost.</p>
      <div className={styles.actions}>
        <Button shape="pill" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      </div>
    </div>
  </div>
);

interface AnnouncementBarProps {
  text: string;
  tone: "info" | "success" | "warning";
  link?: string;
  linkLabel?: string;
}

function hashOf(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return String(h);
}

/** A message from the owner at the top of Smith. People can close it; a new message shows again. */
export const AnnouncementBar = ({ text, tone, link, linkLabel }: AnnouncementBarProps) => {
  const key = `smith:announce:${hashOf(text)}`;
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(key) === "1" || sessionStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  if (!text.trim() || closed) return null;
  const Icon = tone === "warning" ? TriangleAlert : tone === "success" ? CheckCircle2 : Info;
  return (
    <div className={`${styles.bar} ${styles[`tone_${tone}`]}`} role="status">
      <Icon size={16} className={styles.barIcon} />
      <p className={styles.barText}>
        {text}
        {link && (
          <>
            {" "}
            <a className={styles.barLink} href={link} {...(/^https?:/i.test(link) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
              {linkLabel?.trim() || "Learn more"}
            </a>
          </>
        )}
      </p>
      <button
        type="button"
        className={styles.barClose}
        aria-label="Dismiss announcement"
        onClick={() => {
          try {
            localStorage.setItem(key, "1");
          } catch {
            // ignore
          }
          setClosed(true);
        }}
      >
        <X size={15} />
      </button>
    </div>
  );
};

