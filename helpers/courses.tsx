export type Fig = { url: string; page: string; credit: string; caption: string; term: string };
export type Lesson = { title: string; goal: string; md?: string; figs?: Fig[]; done?: boolean };
export type Course = { id: string; topic: string; level: string; language: string; title: string; summary: string; lessons: Lesson[]; createdAt: number };
export const COURSES_KEY = "smith.masterclass";
export const cleanCourses = (r: unknown): Course[] =>
  Array.isArray(r)
    ? (r as Course[])
        .filter((c) => c && typeof c.id === "string" && Array.isArray(c.lessons) && c.lessons.length > 0)
        .slice(0, 8)
        .map((c) => ({ ...c, lessons: c.lessons.slice(0, 12).map((l) => ({ title: String(l.title ?? ""), goal: String(l.goal ?? ""), md: typeof l.md === "string" ? l.md : undefined, figs: Array.isArray(l.figs) ? l.figs.filter((f) => f && /^https:\/\//.test(f.url)).slice(0, 4) : undefined, done: !!l.done })) }))
    : [];
export const progress = (c: Course) => Math.round((c.lessons.filter((l) => l.done).length / c.lessons.length) * 100);
export const nextLesson = (c: Course) => {
  const i = c.lessons.findIndex((l) => !l.done);
  return i < 0 ? null : i;
};
