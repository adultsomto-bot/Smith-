import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, X } from "lucide-react";
import styles from "./StudyBanner.module.css";

const KEY = "smith:study-banner-dismissed";

/** Tells people Study mode exists. The owner can switch it off for everyone in the admin dashboard. */
export const StudyBanner = () => {
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  return (
    <div className={styles.bar} role="region" aria-label="Study mode">
      <BookOpen size={18} className={styles.icon} />
      <button type="button" className={styles.text} onClick={() => navigate("/study")}>
        <strong>New: Study mode.</strong> Drop your PDF notes or past questions and play a timed quiz of 35 questions with full answers.
      </button>
      <button type="button" className={styles.go} onClick={() => navigate("/study")}>Try it</button>
      <button
        type="button"
        className={styles.close}
        aria-label="Hide this banner"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            // ignore
          }
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
};
