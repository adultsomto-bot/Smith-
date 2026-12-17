export type Task = { id: string; title: string; course: string; due: string; done: boolean; star?: boolean };
export const KEY = "smith.tasks";
export const daysTo = (d: string, now = new Date()) => {
  const [y, m, day] = d.split("-").map(Number);
  return Math.round((new Date(y, m - 1, day).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
};
export const dueText = (n: number) => (n < 0 ? `${-n} day${n === -1 ? "" : "s"} overdue` : n === 0 ? "due today" : n === 1 ? "due tomorrow" : `due in ${n} days`);
export const cleanTasks = (r: unknown): Task[] =>
  Array.isArray(r)
    ? (r as Task[]).filter((t) => t && typeof t.title === "string" && typeof t.id === "string").slice(0, 200).map((t) => ({ id: t.id, title: t.title.slice(0, 120), course: String(t.course ?? "").slice(0, 20), due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : "", done: !!t.done, star: !!t.star }))
    : [];
// Open tasks first, soonest due first, undated last; finished ones sink to the bottom.
export const sortTasks = (a: Task[]) =>
  [...a].sort((x, y) => Number(x.done) - Number(y.done) || Number(!!y.star) - Number(!!x.star) || (x.due || "9999").localeCompare(y.due || "9999") || x.title.localeCompare(y.title));
