// CGPA calculator logic (Nigerian 5.0 scale). Everything is saved on this device only.
export const GRADES = { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 } as const;
export type Grade = keyof typeof GRADES;
export const GRADE_LIST = Object.keys(GRADES) as Grade[];

export type Course = { id: string; name: string; units: number; grade: Grade };
export type Semester = { id: string; name: string; courses: Course[] };

const KEY = "smith.cgpa.v1";
const uid = () => Math.random().toString(36).slice(2, 9);

export const newCourse = (): Course => ({ id: uid(), name: "", units: 3, grade: "A" });
export const newSemester = (n: number): Semester => ({ id: uid(), name: `Semester ${n}`, courses: [newCourse()] });

export function gpaOf(courses: Course[]) {
  let units = 0;
  let points = 0;
  for (const c of courses) {
    const u = Number.isFinite(c.units) && c.units > 0 ? Math.min(c.units, 12) : 0;
    units += u;
    points += u * GRADES[c.grade];
  }
  return { units, points, gpa: units ? points / units : 0 };
}

export function cgpaOf(sems: Semester[]) {
  const all = sems.flatMap((s) => s.courses);
  return gpaOf(all);
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function degreeClass(cgpa: number, units: number) {
  if (!units) return "—";
  if (cgpa >= 4.5) return "First Class";
  if (cgpa >= 3.5) return "Second Class Upper";
  if (cgpa >= 2.4) return "Second Class Lower";
  if (cgpa >= 1.5) return "Third Class";
  if (cgpa >= 1) return "Pass";
  return "Below pass";
}

/** What average you need over the next `unitsLeft` units to finish on `target`. */
export function neededAverage(currentUnits: number, currentPoints: number, unitsLeft: number, target: number) {
  if (unitsLeft <= 0) return null;
  const need = (target * (currentUnits + unitsLeft) - currentPoints) / unitsLeft;
  return { need: round2(Math.max(need, 0)), possible: need <= 5 };
}

export function loadSemesters(): Semester[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(raw) && raw.length) {
      return raw.slice(0, 20).map((s: Semester) => ({
        id: String(s.id || uid()),
        name: String(s.name || "Semester").slice(0, 40),
        courses: (Array.isArray(s.courses) ? s.courses : []).slice(0, 20).map((c: Course) => ({
          id: String(c.id || uid()),
          name: String(c.name || "").slice(0, 40),
          units: Number(c.units) || 0,
          grade: (c.grade in GRADES ? c.grade : "A") as Grade,
        })),
      }));
    }
  } catch {
    /* ignore */
  }
  return [newSemester(1)];
}

export function saveSemesters(s: Semester[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
