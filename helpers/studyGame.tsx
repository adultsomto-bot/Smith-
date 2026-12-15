// The rules of Study mode: shuffling, time, scoring and what is remembered on the phone.
import type { StudyQuestion, StudySet } from "../endpoints/study_POST.schema";

export type GameQuestion = StudyQuestion & { id: number };

export type Session = {
  title: string;
  kind: "notes" | "past";
  instant: boolean;
  questions: GameQuestion[];
  /** Chosen option index per question id, or null. */
  answers: (number | null)[];
  flags: boolean[];
  /** Options removed by 50/50, per question. */
  removed: number[][];
  lifelines: number;
  idx: number;
  /** Wall-clock end time while running, or null while paused. */
  endAt: number | null;
  /** Time left while paused. */
  pausedLeftMs: number;
  totalMs: number;
  startedAt: number;
  /** Seconds spent beyond the first answer, for the time bonus. */
  addedMs: number;
  phase: "playing" | "finished";
  finishedAt: number | null;
  timeLeftAtFinishMs: number;
  /** Which saved set this game came from, so its best score can be remembered. */
  libId?: string;
  /** True for the one-a-day challenge. */
  daily?: boolean;
  /** Code of the shared challenge this game belongs to. */
  challenge?: string;
};

export const MAX_MINUTES = 240;
export const LIFELINES = 2;

export function shuffle<T>(items: T[], rnd: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffles the questions and the options of each one, keeping the answer key correct. */
export function shuffleSet(questions: StudyQuestion[], rnd: () => number = Math.random): GameQuestion[] {
  return shuffle(questions, rnd).map((q, id) => {
    const order = shuffle([0, 1, 2, 3], rnd);
    return { ...q, id, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
  });
}

export function newSession(set: Pick<StudySet, "title" | "kind"> & { questions: StudyQuestion[] }, minutes: number, instant: boolean, now = Date.now()): Session {
  const questions = shuffleSet(set.questions);
  const totalMs = Math.max(1, Math.min(MAX_MINUTES, Math.round(minutes))) * 60_000;
  return {
    title: set.title,
    kind: set.kind,
    instant,
    questions,
    answers: questions.map(() => null),
    flags: questions.map(() => false),
    removed: questions.map(() => []),
    lifelines: LIFELINES,
    idx: 0,
    endAt: now + totalMs,
    pausedLeftMs: totalMs,
    totalMs,
    startedAt: now,
    addedMs: 0,
    phase: "playing",
    finishedAt: null,
    timeLeftAtFinishMs: 0,
  };
}

export const timeLeftMs = (s: Session, now = Date.now()) => (s.phase === "finished" ? s.timeLeftAtFinishMs : s.endAt === null ? s.pausedLeftMs : Math.max(0, s.endAt - now));

export function extendTime(s: Session, minutes: number, now = Date.now()): Session {
  const add = Math.max(1, Math.min(MAX_MINUTES, Math.round(minutes))) * 60_000;
  return {
    ...s,
    totalMs: s.totalMs + add,
    addedMs: s.addedMs + add,
    endAt: s.endAt === null ? null : Math.max(s.endAt, now) + add,
    pausedLeftMs: s.endAt === null ? s.pausedLeftMs + add : s.pausedLeftMs,
  };
}

export const pause = (s: Session, now = Date.now()): Session => (s.endAt === null || s.phase !== "playing" ? s : { ...s, pausedLeftMs: Math.max(0, s.endAt - now), endAt: null });
export const resume = (s: Session, now = Date.now()): Session => (s.endAt !== null || s.phase !== "playing" ? s : { ...s, endAt: now + s.pausedLeftMs });

export function finish(s: Session, now = Date.now()): Session {
  if (s.phase === "finished") return s;
  return { ...s, phase: "finished", finishedAt: now, timeLeftAtFinishMs: timeLeftMs(s, now), endAt: null };
}

/** 50/50: removes two wrong options. Returns the same session when it is not allowed. */
export function useFiftyFifty(s: Session, rnd: () => number = Math.random): Session {
  const q = s.questions[s.idx];
  if (s.lifelines <= 0 || s.removed[s.idx].length > 0 || s.phase !== "playing") return s;
  const wrong = shuffle([0, 1, 2, 3].filter((i) => i !== q.answer), rnd).slice(0, 2);
  const removed = s.removed.map((r, i) => (i === s.idx ? wrong : r));
  const answers = s.answers.map((a, i) => (i === s.idx && a !== null && wrong.includes(a) ? null : a));
  return { ...s, lifelines: s.lifelines - 1, removed, answers };
}

export type Result = {
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  percent: number;
  points: number;
  bestStreak: number;
  timeUsedMs: number;
  byTopic: { topic: string; correct: number; total: number }[];
  grade: { title: string; emoji: string };
};

export function gradeFor(percent: number): { title: string; emoji: string } {
  if (percent >= 90) return { title: "Genius", emoji: "🏆" };
  if (percent >= 75) return { title: "Scholar", emoji: "🎓" };
  if (percent >= 60) return { title: "Sharp mind", emoji: "⚡" };
  if (percent >= 45) return { title: "Getting there", emoji: "📈" };
  return { title: "Keep going", emoji: "🌱" };
}

/** 100 points per correct answer (50 if 50/50 was used), a growing streak bonus, and a speed bonus for time left over. */
export function scoreSession(s: Session): Result {
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let points = 0;
  let streak = 0;
  let best = 0;
  const topics = new Map<string, { correct: number; total: number }>();
  s.questions.forEach((q, i) => {
    const a = s.answers[i];
    const t = topics.get(q.topic) ?? { correct: 0, total: 0 };
    t.total++;
    if (a === null) {
      skipped++;
      streak = 0;
    } else if (a === q.answer) {
      correct++;
      t.correct++;
      streak++;
      best = Math.max(best, streak);
      points += (s.removed[i].length ? 50 : 100) + Math.min(streak - 1, 10) * 10;
    } else {
      wrong++;
      streak = 0;
    }
    topics.set(q.topic, t);
  });
  const total = s.questions.length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const timeUsedMs = Math.max(0, (s.finishedAt ?? Date.now()) - s.startedAt);
  const leftover = Math.max(0, s.timeLeftAtFinishMs) / Math.max(1, s.totalMs);
  points += Math.round(correct * 20 * Math.min(1, leftover * 2));
  return {
    correct,
    wrong,
    skipped,
    total,
    percent,
    points,
    bestStreak: best,
    timeUsedMs,
    byTopic: [...topics.entries()].map(([topic, v]) => ({ topic, ...v })).sort((a, b) => a.correct / a.total - b.correct / b.total),
    grade: gradeFor(percent),
  };
}

/** A new session made from only the questions that were missed or skipped. */
export function retryMissed(s: Session, minutes: number): Session | null {
  const missed = s.questions.filter((q, i) => s.answers[i] !== q.answer);
  if (missed.length === 0) return null;
  return { ...newSession({ title: s.title, kind: s.kind, questions: missed.map(({ id: _id, ...q }) => q) }, minutes, s.instant) };
}

// ---- Remembered on this phone only ----
export type Stats = { xp: number; sessions: number; bestPoints: number; bestPercent: number; answered: number; correct: number; lastDay: string; dayStreak: number };
const EMPTY: Stats = { xp: 0, sessions: 0, bestPoints: 0, bestPercent: 0, answered: 0, correct: 0, lastDay: "", dayStreak: 0 };
const key = (userId: number, name: string) => `smith:study:${name}:${userId}`;

function read<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(k: string, value: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(value));
  } catch {
    // storage full or blocked: the game still works
  }
}

export const loadSession = (userId: number) => read<Session | null>(key(userId, "session"), null);
export const saveSession = (userId: number, s: Session | null) => (s ? write(key(userId, "session"), s) : localStorage.removeItem(key(userId, "session")));
export const loadStats = (userId: number): Stats => ({ ...EMPTY, ...read<Partial<Stats>>(key(userId, "stats"), {}) });
export const loadLastSet = (userId: number) => read<{ title: string; kind: "notes" | "past"; questions: StudyQuestion[] } | null>(key(userId, "lastset"), null);
export const saveLastSet = (userId: number, set: { title: string; kind: "notes" | "past"; questions: StudyQuestion[] }) => write(key(userId, "lastset"), set);

/** Level from total points: each level needs a little more than the last. */
export function levelInfo(xp: number): { level: number; into: number; need: number; title: string } {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  let need = 600;
  while (left >= need && level < 99) {
    left -= need;
    level += 1;
    need = 600 + (level - 1) * 250;
  }
  const titles = ["Newcomer", "Reader", "Student", "Scholar", "Sharp mind", "Top of class", "Professor", "Genius"];
  return { level, into: left, need, title: titles[Math.min(titles.length - 1, Math.floor((level - 1) / 2))] };
}

// ---- Saved sets: the last few sets stay on the phone so they can be replayed or turned into flashcards ----
export type SavedSet = { shareCode?: string; id: string; title: string; kind: "notes" | "past"; questions: StudyQuestion[]; createdAt: number; plays: number; bestPercent: number };
const MAX_SAVED = 8;
export const loadLibrary = (userId: number): SavedSet[] => {
  const lib = read<SavedSet[]>(key(userId, "library"), []);
  if (lib.length === 0) {
    const old = loadLastSet(userId);
    if (old) return [{ id: "old", title: old.title, kind: old.kind, questions: old.questions, createdAt: 0, plays: 0, bestPercent: 0 }];
  }
  return Array.isArray(lib) ? lib : [];
};
export function saveToLibrary(userId: number, set: { title: string; kind: "notes" | "past"; questions: StudyQuestion[] }, now = Date.now()): { lib: SavedSet[]; id: string } {
  const id = `s${now.toString(36)}`;
  const lib = [{ id, title: set.title, kind: set.kind, questions: set.questions, createdAt: now, plays: 0, bestPercent: 0 }, ...loadLibrary(userId).filter((x) => x.id !== "old")].slice(0, MAX_SAVED);
  write(key(userId, "library"), lib);
  return { lib, id };
}
export function noteLibraryResult(userId: number, id: string | undefined, percent: number): SavedSet[] {
  const lib = loadLibrary(userId).map((x) => (x.id === id ? { ...x, plays: x.plays + 1, bestPercent: Math.max(x.bestPercent, percent) } : x));
  write(key(userId, "library"), lib);
  return lib;
}
export function setShareCode(userId: number, id: string, code: string | undefined): SavedSet[] {
  const lib = loadLibrary(userId).map((x) => (x.id === id ? { ...x, shareCode: code } : x));
  write(key(userId, "library"), lib);
  return lib;
}
export function removeFromLibrary(userId: number, id: string): SavedSet[] {
  const lib = loadLibrary(userId).filter((x) => x.id !== id);
  write(key(userId, "library"), lib);
  return lib;
}

// ---- Revision pile: questions you got wrong, skipped or flagged keep coming back until you answer them right ----
const MAX_PILE = 60;
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 100);
export const loadPile = (userId: number): StudyQuestion[] => {
  const p = read<StudyQuestion[]>(key(userId, "pile"), []);
  return Array.isArray(p) ? p : [];
};
export function updatePile(userId: number, s: Session): StudyQuestion[] {
  let pile = loadPile(userId);
  for (let i = 0; i < s.questions.length; i++) {
    const { id: _id, ...q } = s.questions[i];
    const a = s.answers[i];
    const k = norm(q.q);
    pile = pile.filter((x) => norm(x.q) !== k);
    if (a !== q.answer || s.flags[i]) pile.push(q);
  }
  pile = pile.slice(-MAX_PILE);
  write(key(userId, "pile"), pile);
  return pile;
}
export const clearPile = (userId: number) => write(key(userId, "pile"), []);

// ---- Smart review (spaced repetition): a question you answered comes back after 1, 3, 7, 14 and then 30 days, and
// goes back to the start whenever you get it wrong. Every game feeds it automatically. ----
const BOX_DAYS = [0, 1, 3, 7, 14, 30];
export type ReviewItem = { q: StudyQuestion; box: number; due: string };
const MAX_REVIEW_ITEMS = 400;
const addDays = (d: Date, n: number) => localDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
export const loadReviews = (userId: number): ReviewItem[] => {
  const r = read<ReviewItem[]>(key(userId, "reviews"), []);
  return Array.isArray(r) ? r : [];
};
export function updateReviews(userId: number, s: Session, now = new Date()): ReviewItem[] {
  const items = new Map(loadReviews(userId).map((x) => [norm(x.q.q), x]));
  for (let i = 0; i < s.questions.length; i++) {
    const a = s.answers[i];
    if (a === null || a === undefined) continue;
    const { id: _id, ...q } = s.questions[i];
    const k = norm(q.q);
    const old = items.get(k);
    const right = a === q.answer;
    if (right && old && old.box >= BOX_DAYS.length - 1) {
      items.delete(k); // answered right at the last step: learned for good
      continue;
    }
    const box = right ? Math.min(BOX_DAYS.length - 1, (old?.box ?? 1) + 1) : 1;
    items.set(k, { q, box, due: addDays(now, BOX_DAYS[box]) });
  }
  const out = [...items.values()].sort((a, b) => a.due.localeCompare(b.due)).slice(0, MAX_REVIEW_ITEMS);
  write(key(userId, "reviews"), out);
  return out;
}
export function reviewSummary(items: ReviewItem[], now = new Date()): { due: number; total: number; nextIn: number | null } {
  const today = localDay(now);
  const due = items.filter((x) => x.due <= today).length;
  const later = items.filter((x) => x.due > today).map((x) => x.due).sort()[0];
  return { due, total: items.length, nextIn: later ? daysUntil(later, now) : null };
}
export const dueQuestions = (items: ReviewItem[], limit = 15, now = new Date()): StudyQuestion[] => {
  const today = localDay(now);
  return items.filter((x) => x.due <= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, limit).map((x) => x.q);
};

// ---- Topic accuracy over every game, to point at the weak spots ----
type TopicMap = Record<string, { correct: number; total: number }>;
export function recordTopics(userId: number, byTopic: Result["byTopic"]): void {
  const m = read<TopicMap>(key(userId, "topics"), {});
  for (const t of byTopic) {
    const name = t.topic.trim().slice(0, 40);
    if (!name) continue;
    const cur = m[name] ?? { correct: 0, total: 0 };
    m[name] = { correct: cur.correct + t.correct, total: cur.total + t.total };
  }
  const keep = Object.entries(m).sort((a, b) => b[1].total - a[1].total).slice(0, 40);
  write(key(userId, "topics"), Object.fromEntries(keep));
}
export function weakTopics(userId: number): { topic: string; percent: number; total: number }[] {
  const m = read<TopicMap>(key(userId, "topics"), {});
  return Object.entries(m)
    .filter(([, v]) => v.total >= 3 && v.correct / v.total < 0.7)
    .map(([topic, v]) => ({ topic, percent: Math.round((v.correct / v.total) * 100), total: v.total }))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 3);
}

// ---- Exam countdown ----
export type Exam = { name: string; date: string };
export const loadExam = (userId: number): Exam | null => read<Exam | null>(key(userId, "exam"), null);
export const saveExam = (userId: number, e: Exam | null) => (e ? write(key(userId, "exam"), e) : localStorage.removeItem(key(userId, "exam")));
export function daysUntil(date: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

// ---- Daily challenge: 10 questions picked from the saved sets, the same for the whole day ----
export const DAILY_COUNT = 10;
export const DAILY_MINUTES = 10;
export type Daily = { lastDay: string; lastPercent: number; streak: number; best: number };
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayKey = (now = new Date()) => localDay(now);
export const loadDaily = (userId: number): Daily => ({ lastDay: "", lastPercent: 0, streak: 0, best: 0, ...read<Partial<Daily>>(key(userId, "daily"), {}) });

function seeded(seed: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353) << 13 | h >>> 19;
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today's challenge, or null when the saved sets hold too few questions. */
export function buildDaily(lib: SavedSet[], now = new Date()): { title: string; kind: "notes"; questions: StudyQuestion[] } | null {
  const pool = lib.flatMap((x) => x.questions);
  if (pool.length < 5) return null;
  const rnd = seeded(`daily:${localDay(now)}:${pool.length}`);
  return { title: "Daily challenge", kind: "notes", questions: shuffle(pool, rnd).slice(0, DAILY_COUNT) };
}

export function recordDaily(userId: number, percent: number, now = new Date()): Daily {
  const d = loadDaily(userId);
  const today = localDay(now);
  if (d.lastDay === today) return d;
  const yesterday = localDay(new Date(now.getTime() - 86_400_000));
  const next: Daily = { lastDay: today, lastPercent: percent, streak: d.lastDay === yesterday ? d.streak + 1 : 1, best: Math.max(d.best, percent) };
  write(key(userId, "daily"), next);
  return next;
}

const dayOf = (d: Date) => localDay(d);

export function recordResult(userId: number, r: Result, now = new Date()): Stats {
  const st = loadStats(userId);
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000));
  const next: Stats = {
    xp: st.xp + Math.max(0, r.points),
    sessions: st.sessions + 1,
    bestPoints: Math.max(st.bestPoints, r.points),
    bestPercent: Math.max(st.bestPercent, r.percent),
    answered: st.answered + r.correct + r.wrong,
    correct: st.correct + r.correct,
    lastDay: today,
    dayStreak: st.lastDay === today ? st.dayStreak : st.lastDay === yesterday ? st.dayStreak + 1 : 1,
  };
  write(key(userId, "stats"), next);
  return next;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** The whole review as markdown, for the PDF download. */
export function reviewMarkdown(s: Session, r: Result): string {
  const L = ["ABCD"];
  const lines: string[] = [`Score: ${r.correct} of ${r.total} (${r.percent}%), ${r.points} points`, ""];
  s.questions.forEach((q, i) => {
    const a = s.answers[i];
    lines.push(`## Question ${i + 1} (${q.topic})`, "", q.q, "");
    q.options.forEach((o, k) => lines.push(`- ${L[0][k]}. ${o}`));
    lines.push("", `Your answer: ${a === null ? "not answered" : `${L[0][a]}. ${q.options[a]}`}`, `Correct answer: ${L[0][q.answer]}. ${q.options[q.answer]}`, "", `How it is solved: ${q.explanation}`, "");
  });
  return lines.join("\n");
}
