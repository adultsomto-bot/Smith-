// A short "today" list built from what the person already saved on this phone. Nothing is sent anywhere.
import { loadEntries, byTime } from "./timetable";

export type TodayItem = { text: string; to: string };

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
};
const daysTo = (d: string, now: Date) => {
  const [y, m, day] = d.split("-").map(Number);
  return Math.round((new Date(y, m - 1, day).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
};
const when = (n: number) => (n < 0 ? "overdue" : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

export function todayItems(now = new Date()): TodayItem[] {
  const out: TodayItem[] = [];
  const classes = loadEntries().filter((e) => e.day === now.getDay()).sort(byTime);
  if (classes.length) {
    out.push({ text: `Classes today: ${classes.slice(0, 3).map((c) => `${c.start} ${c.course || "class"}`).join(", ")}${classes.length > 3 ? ` +${classes.length - 3}` : ""}`, to: "/timetable" });
  }
  const proj = read<{ defence?: string; chapters?: { name: string; due: string; status: string }[] }>("smith.project");
  for (const c of proj?.chapters ?? []) {
    if (c.status !== "done" && c.due) {
      const n = daysTo(c.due, now);
      if (n <= 5) out.push({ text: `${c.name} is due ${when(n)}`, to: "/project" });
    }
  }
  if (proj?.defence) {
    const n = daysTo(proj.defence, now);
    if (n >= 0 && n <= 14) out.push({ text: `Project defence ${when(n)}`, to: "/project" });
  }
  for (const o of read<{ name: string; deadline: string }[]>("smith.opps") ?? []) {
    if (o.deadline) {
      const n = daysTo(o.deadline, now);
      if (n >= 0 && n <= 7) out.push({ text: `${o.name} closes ${when(n)}`, to: "/opportunities" });
    }
  }
  for (const t of read<{ title: string; course?: string; due?: string; done?: boolean }[]>("smith.tasks") ?? []) {
    if (!t.done && t.due) {
      const n = daysTo(t.due, now);
      if (n <= 3) out.push({ text: `${t.course ? t.course + " " : ""}${t.title} is ${n < 0 ? "overdue" : "due " + when(n)}`, to: "/tasks" });
    }
  }
  for (const o of read<{ name: string; deadline?: string; status?: string }[]>("smith.opps") ?? []) {
    if (o.deadline && o.status !== "Applied" && o.status !== "Won") {
      const n = daysTo(o.deadline, now);
      if (n >= 0 && n <= 7) out.push({ text: `${o.name} closes ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}`, to: "/opportunities" });
    }
  }
  return out.slice(0, 6);
}
