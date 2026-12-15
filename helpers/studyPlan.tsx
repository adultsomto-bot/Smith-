// A simple day-by-day study plan built on the phone from the exam date, weak topics and revision pile. No AI needed.
export type PlanDay = { label: string; date: string; tasks: string[]; mock?: boolean };

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function buildPlan(opts: { daysLeft: number; weak: string[]; due: number; pile: number; now?: Date }): PlanDay[] {
  const { daysLeft, weak, due, pile } = opts;
  const now = opts.now ?? new Date();
  const span = Math.max(1, Math.min(7, daysLeft + 1));
  const out: PlanDay[] = [];
  for (let i = 0; i < span; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const left = daysLeft - i;
    const tasks: string[] = [];
    let mock = false;
    if (left <= 0) {
      tasks.push("Exam day: a light 10-minute Smart review only, then rest and go in calm.");
    } else if (left === 1) {
      tasks.push("Take one full Hard set as a mock and mark every answer.", "Read the worked solutions of everything you got wrong.", "Sleep early.");
      mock = true;
    } else {
      if (i === 0 && due > 0) tasks.push(`Start with Smart review (${due} due today).`);
      else if (i > 0) tasks.push("Smart review first (it is due again as you learn).");
      if (weak.length) {
        const a = weak[i % weak.length];
        tasks.push(`Practise "${a}" for 20 minutes (a Weak-topic set or flashcards).`);
        if (weak.length > 1 && left > 3) tasks.push(`Then 10 minutes on "${weak[(i + 1) % weak.length]}".`);
      } else {
        tasks.push("Drop a new set of notes or a past paper and play one Hard set.");
      }
      if (pile > 0 && i % 2 === 1) tasks.push(`Clear 10 from your revision pile (${pile} waiting).`);
      if (left <= 3) {
        tasks.push("Play one timed Hard set under exam conditions.");
        mock = true;
      }
    }
    out.push({ label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : DAY[d.getDay()], date: d.toISOString().slice(0, 10), tasks, mock });
  }
  return out;
}
