// Focus timer maths: sessions are logged per day; the streak counts consecutive days with at least one session.
export type Session = { date: string; mins: number; label: string };
export const dayKey = (d = new Date()) => {
  const l = new Date(d.getTime() + 60 * 60_000); // Lagos is UTC+1
  return l.toISOString().slice(0, 10);
};
export function streak(sessions: Session[], today = dayKey()): number {
  const days = new Set(sessions.map((s) => s.date));
  let n = 0;
  const d = new Date(today + "T00:00:00Z");
  if (!days.has(today)) d.setUTCDate(d.getUTCDate() - 1); // today may not be done yet
  while (days.has(d.toISOString().slice(0, 10))) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}
export const minsOn = (sessions: Session[], date: string) => sessions.filter((s) => s.date === date).reduce((a, s) => a + s.mins, 0);
export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
