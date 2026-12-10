import styles from "./SmithMark.module.css";

interface SmithMarkProps {
  size?: number;
  /** Makes the spark breathe and turn while Smith is working. */
  thinking?: boolean;
  className?: string;
}

export const SmithMark = ({ size = 28, thinking = false, className }: SmithMarkProps) => (
  <span
    className={`${styles.mark} ${thinking ? styles.thinking : ""} ${className ?? ""}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 32 32" className={styles.spark}>
      <path
        d="M16 4.5c.9 6.3 4.8 10.6 11.5 11.5-6.7.9-10.6 5.2-11.5 11.5-.9-6.3-4.8-10.6-11.5-11.5C11.2 15.1 15.1 10.8 16 4.5Z"
        fill="currentColor"
      />
    </svg>
  </span>
);
