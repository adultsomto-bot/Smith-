import type { ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./ToolPage.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

export const Card = ({ title, icon, children }: { title?: string; icon?: ReactNode; children: ReactNode }) => (
  <section className={styles.card}>
    {title && <h2 className={styles.cardTitle}>{icon}{title}</h2>}
    {children}
  </section>
);
export const Hero = ({ children }: { children: ReactNode }) => <section className={styles.hero}>{children}</section>;
export const Row = ({ children }: { children: ReactNode }) => <div className={styles.row}>{children}</div>;
export const Grow = ({ children }: { children: ReactNode }) => <div className={styles.grow}>{children}</div>;
export const Grid2 = ({ children }: { children: ReactNode }) => <div className={styles.grid2}>{children}</div>;
export const Note = ({ children }: { children: ReactNode }) => <p className={styles.note}>{children}</p>;
export const Big = ({ children }: { children: ReactNode }) => <div className={styles.big}>{children}</div>;
export const Item = ({ children }: { children: ReactNode }) => <div className={styles.item}>{children}</div>;
export const Bar = ({ percent }: { percent: number }) => (
  <div className={styles.barTrack}><div className={styles.barFill} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} /></div>
);
export const Btn = ({ primary, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => (
  <button type="button" {...p} className={cx(styles.btn, primary && styles.btnPrimary, className)} />
);
export const IconBtn = ({ className, ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={cx(styles.icon, className)} />;
export const Chips = ({ children }: { children: ReactNode }) => <div className={styles.chips}>{children}</div>;
export const Chip = ({ on, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) => (
  <button type="button" {...p} className={cx(styles.chip, on && styles.chipOn)} />
);
