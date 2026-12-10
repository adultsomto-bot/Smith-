/** Small formatting helpers for the admin dashboard. Times always show in the admin's own time zone. */

export const tzOffsetMinutes = () => -new Date().getTimezoneOffset();

export const nf = new Intl.NumberFormat();

export function fmtTime(d: Date | string | number): string {
  return new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function fmtDateTime(d: Date | string | number): string {
  return new Date(d).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function fmtDate(d: Date | string | number): string {
  return new Date(d).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

export function fmtDayLong(d: Date | string | number): string {
  return new Date(d).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** "2026-12-02" -> "2 Dec" */
export function fmtShortDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString([], { day: "numeric", month: "short", timeZone: "UTC" });
}

export function timeAgo(d: Date | string | number | null | undefined): string {
  if (!d) return "never";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return fmtDate(d);
}

export function hourLabel(h: number): string {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toLocaleTimeString([], { hour: "numeric" });
}

