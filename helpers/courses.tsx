export type Fig = { url: string; page: string; credit: string; caption: string; term: string };
export type Extra = { label: string; md: string };
export type Qa = { q: string; a: string };
export type Lesson = { title: string; goal: string; md?: string; figs?: Fig[]; done?: boolean; extras?: Extra[]; qa?: Qa[]; best?: number; seen?: number; missed?: number };
export type Course = { id: string; topic: string; level: string; language: string; notes?: string; title: string; summary: string; lessons: Lesson[]; createdAt: number; revision?: string; examBest?: number };
export const COURSES_KEY = "smith.masterclass";
export const cleanCourses = (r: unknown): Course[] =>
  Array.isArray(r)
    ? (r as Course[])
        .filter((c) => c && typeof c.id === "string" && Array.isArray(c.lessons) && c.lessons.length > 0)
        .slice(0, 8)
        .map((c) => ({ ...c, notes: typeof c.notes === "string" ? c.notes.slice(0, 6000) : undefined, revision: typeof c.revision === "string" ? c.revision.slice(0, 20000) : undefined, examBest: typeof c.examBest === "number" ? Math.max(0, Math.min(100, c.examBest)) : undefined, lessons: c.lessons.slice(0, 12).map((l) => ({ title: String(l.title ?? ""), goal: String(l.goal ?? ""), md: typeof l.md === "string" ? l.md : undefined, figs: Array.isArray(l.figs) ? l.figs.filter((f) => f && /^https:\/\//.test(f.url)).slice(0, 4) : undefined, done: !!l.done, extras: Array.isArray(l.extras) ? l.extras.filter((e) => e && typeof e.md === "string").slice(0, 8).map((e) => ({ label: String(e.label ?? "").slice(0, 40), md: e.md })) : undefined, qa: Array.isArray(l.qa) ? l.qa.filter((x) => x && typeof x.a === "string").slice(0, 12).map((x) => ({ q: String(x.q ?? "").slice(0, 600), a: x.a })) : undefined, best: typeof l.best === "number" ? Math.max(0, Math.min(100, l.best)) : undefined, seen: typeof l.seen === "number" ? Math.max(0, Math.min(5000, Math.round(l.seen))) : undefined, missed: typeof l.missed === "number" ? Math.max(0, Math.min(5000, Math.round(l.missed))) : undefined })) }))
    : [];
export const progress = (c: Course) => Math.round((c.lessons.filter((l) => l.done).length / c.lessons.length) * 100);
export const nextLesson = (c: Course) => {
  const i = c.lessons.findIndex((l) => !l.done);
  return i < 0 ? null : i;
};
