// Class timetable kept on this device (and a copy on the server only if the person turns reminders on).
export type ClassEntry = { id: string; course: string; day: number; start: string; end: string; venue: string };

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const KEY = "smith.timetable.v1";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const newEntry = (day: number): ClassEntry => ({ id: Math.random().toString(36).slice(2, 9), course: "", day, start: "08:00", end: "10:00", venue: "" });

export function cleanEntries(raw: unknown): ClassEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((e: Partial<ClassEntry>) => ({
    id: String(e.id || Math.random().toString(36).slice(2, 9)).slice(0, 12),
    course: String(e.course ?? "").slice(0, 40),
    day: Number.isInteger(e.day) && (e.day as number) >= 0 && (e.day as number) <= 6 ? (e.day as number) : 1,
    start: HHMM.test(String(e.start)) ? String(e.start) : "08:00",
    end: HHMM.test(String(e.end)) ? String(e.end) : "10:00",
    venue: String(e.venue ?? "").slice(0, 40),
  }));
}

export function loadEntries(): ClassEntry[] {
  try {
    return cleanEntries(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
}
export function saveEntries(e: ClassEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(e));
  } catch {
    /* ignore */
  }
}

export const byTime = (a: ClassEntry, b: ClassEntry) => a.start.localeCompare(b.start);

/** The next class from `now` (local time), looking up to a week ahead. */
export function nextClass(entries: ClassEntry[], now = new Date()): { entry: ClassEntry; inDays: number } | null {
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  for (let d = 0; d <= 7; d++) {
    const day = (now.getDay() + d) % 7;
    const list = entries.filter((e) => e.day === day && (d > 0 || e.start > hhmm)).sort(byTime);
    if (list[0]) return { entry: list[0], inDays: d };
  }
  return null;
}
