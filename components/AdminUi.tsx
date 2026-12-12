import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Spinner } from "./Spinner";
import { Button } from "./Button";
import styles from "./AdminUi.module.css";

interface AdminCardProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export const AdminCard = ({ title, subtitle, action, className, children }: AdminCardProps) => (
  <section className={`${styles.card} ${className ?? ""}`}>
    {(title || action) && (
      <header className={styles.cardHead}>
        <div className={styles.cardTitles}>
          {title && <h2 className={styles.cardTitle}>{title}</h2>}
          {subtitle && <p className={styles.cardSub}>{subtitle}</p>}
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
);

interface StatTileProps {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  accent?: boolean;
}

export const StatTile = ({ label, value, hint, icon, accent }: StatTileProps) => (
  <div className={`${styles.tile} ${accent ? styles.tileAccent : ""}`}>
    {icon && <span className={styles.tileIcon}>{icon}</span>}
    <span className={styles.tileLabel}>{label}</span>
    <strong className={styles.tileValue}>{value}</strong>
    {hint && <span className={styles.tileHint}>{hint}</span>}
  </div>
);

export const Chip = ({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button type="button" className={`${styles.chip} ${active ? styles.chipActive : ""}`} onClick={onClick} aria-pressed={active}>
    {children}
  </button>
);

export const LoadingBlock = ({ label = "Loading…" }: { label?: string }) => (
  <div className={styles.loading} role="status">
    <Spinner size="md" />
    <span>{label}</span>
  </div>
);

export const ErrorNote = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className={styles.error} role="alert">
    <span>{message}</span>
    {onRetry && (
      <Button size="sm" variant="outline" shape="pill" onClick={onRetry}>
        <RefreshCw /> Retry
      </Button>
    )}
  </div>
);

export const EmptyNote = ({ children }: { children: ReactNode }) => <p className={styles.empty}>{children}</p>;

export const Avatar = ({ name, size = 36 }: { name: string; size?: number }) => (
  <span className={styles.avatar} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
    {(name.trim()[0] ?? "?").toUpperCase()}
  </span>
);

