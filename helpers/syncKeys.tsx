// The tool data that follows a person to a new phone: courses, notes, budget, tasks, timetable, CGPA and the rest.
// Only these exact names are ever synced or backed up, so nothing private (like login state) can slip in.
export const SYNC_KEYS = [
  "smith.masterclass", // Teach Me courses
  "smith.courses", // Notes
  "smith.budget.entries",
  "smith.budget.limit",
  "smith.cgpa.v1",
  "smith.cite.list",
  "smith.cite.style",
  "smith.lang",
  "smith.lang.known",
  "smith.mood",
  "smith.opps",
  "smith.project",
  "smith.tasks",
  "smith.timetable.v1",
  "smith.write.history",
  "smith:focus:sessions",
  "smith:streak:v1",
  "smith:study:v1",
  "smith:workspace:v1",
  "smith.a11y",
  "smith.flashcards",
  "smith.exams",
  "smith.attendance",
  "smith.habits",
  "smith.planner",
] as const;

export const MAX_VALUE = 1_000_000; // characters per item
export const MAX_TOTAL = 4_000_000; // characters per person
export const isSyncKey = (k: string) => (SYNC_KEYS as readonly string[]).includes(k);
