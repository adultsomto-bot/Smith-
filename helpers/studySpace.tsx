// Study Space: exam countdowns, a focus timer and achievement badges. Everything stays on this device.
import { useEffect, useSyncExternalStore } from "react";
import { toast } from "./toast";

export type Exam = { id: string; title: string; date: string };
export type Habit = { id: string; title: string; days: string[] };
export type Goal = { id: string; title: string; done: boolean };
export type FocusTimer = { mode: "focus" | "break"; minutes: number; endsAt: number };
type State = {
  exams: Exam[];
  /** Minutes of finished focus sessions, per day (YYYY-MM-DD). */
  focus: Record<string, number>;
  timer: FocusTimer | null;
  flags: Record<string, number>;
  unlocked: string[];
  habits: Habit[];
  goals: Goal[];
};

const KEY = "smith:study:v1";
const EMPTY: State = { exams: [], focus: {}, timer: null, flags: {}, unlocked: [], habits: [], goals: [] };

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) };
  } catch {
    // storage blocked
  }
  return EMPTY;
}

let state: State = typeof window === "undefined" ? EMPTY : load();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
  ensureTicker();
}

export const useStudy = (): State => useSyncExternalStore(subscribe, () => state, () => EMPTY);

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const id = () => Math.random().toString(36).slice(2, 10);

/** Whole days from today until the date (0 is today, negative is past). */
export function daysUntil(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / 86_400_000);
}

export const nextExam = (exams: Exam[]): Exam | null =>
  [...exams].filter((e) => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;

function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 660 + i * 110;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.25);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    // no audio available
  }
}

let ticker: ReturnType<typeof setInterval> | null = null;
function ensureTicker() {
  if (state.timer && !ticker) ticker = setInterval(check, 1000);
  if (!state.timer && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}
function check() {
  const t = state.timer;
  if (!t || Date.now() < t.endsAt) {
    listeners.forEach((l) => l());
    return;
  }
  const focus = t.mode === "focus" ? { ...state.focus, [dayKey()]: (state.focus[dayKey()] ?? 0) + t.minutes } : state.focus;
  commit({ ...state, timer: null, focus });
  beep();
  try {
    navigator.vibrate?.([200, 120, 200]);
  } catch {
    // ignore
  }
  const msg = t.mode === "focus" ? "Focus session done. Take a short break!" : "Break over. Ready for the next round?";
  toast.success(msg);
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification("Smith", { body: msg });
  } catch {
    // ignore
  }
}
if (typeof window !== "undefined") ensureTicker();

export const study = {
  addExam(title: string, date: string) {
    if (!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    commit({ ...state, exams: [...state.exams, { id: id(), title: title.trim().slice(0, 60), date }].slice(0, 12) });
  },
  removeExam(examId: string) {
    commit({ ...state, exams: state.exams.filter((e) => e.id !== examId) });
  },
  startTimer(mode: "focus" | "break", minutes: number) {
    commit({ ...state, timer: { mode, minutes, endsAt: Date.now() + minutes * 60_000 } });
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    } catch {
      // ignore
    }
  },
  stopTimer() {
    commit({ ...state, timer: null });
  },
  addHabit(title: string) {
    if (!title.trim()) return;
    commit({ ...state, habits: [...state.habits, { id: id(), title: title.trim().slice(0, 50), days: [] }].slice(0, 10) });
  },
  toggleHabit(habitId: string) {
    const today = dayKey();
    commit({
      ...state,
      habits: state.habits.map((h) => (h.id !== habitId ? h : { ...h, days: h.days.includes(today) ? h.days.filter((d) => d !== today) : [...h.days, today].slice(-400) })),
    });
  },
  removeHabit(habitId: string) {
    commit({ ...state, habits: state.habits.filter((h) => h.id !== habitId) });
  },
  addGoal(title: string) {
    if (!title.trim()) return;
    commit({ ...state, goals: [...state.goals, { id: id(), title: title.trim().slice(0, 80), done: false }].slice(0, 20) });
  },
  toggleGoal(goalId: string) {
    commit({ ...state, goals: state.goals.map((g) => (g.id === goalId ? { ...g, done: !g.done } : g)) });
  },
  removeGoal(goalId: string) {
    commit({ ...state, goals: state.goals.filter((g) => g.id !== goalId) });
  },
  mark(flag: string) {
    if (state.flags[flag]) return;
    commit({ ...state, flags: { ...state.flags, [flag]: 1 } });
  },
};

/** Days in a row that a habit was ticked, counting back from today (or yesterday, so the streak is alive until the day ends). */
export function habitStreak(h: Habit): number {
  const set = new Set(h.days);
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
export const habitDoneToday = (h: Habit) => h.days.includes(dayKey());

export const focusMinutesTotal = (s: State) => Object.values(s.focus).reduce((a, b) => a + b, 0);
export const focusMinutesToday = (s: State) => s.focus[dayKey()] ?? 0;

export type Stats = { questions: number; bestStreak: number; notebookEntries: number; chats: number };
export type Badge = { id: string; emoji: string; title: string; hint: string; done: (s: Stats, st: State) => boolean };

export const BADGES: Badge[] = [
  { id: "first", emoji: "👋", title: "First question", hint: "Ask Smith anything", done: (s) => s.questions >= 1 },
  { id: "q50", emoji: "🔥", title: "Curious mind", hint: "Ask 50 questions", done: (s) => s.questions >= 50 },
  { id: "q250", emoji: "🎓", title: "Scholar", hint: "Ask 250 questions", done: (s) => s.questions >= 250 },
  { id: "s3", emoji: "📅", title: "3-day streak", hint: "Use Smith 3 days in a row", done: (s) => s.bestStreak >= 3 },
  { id: "s7", emoji: "⭐", title: "Week warrior", hint: "7 days in a row", done: (s) => s.bestStreak >= 7 },
  { id: "s30", emoji: "🏆", title: "Unstoppable", hint: "30 days in a row", done: (s) => s.bestStreak >= 30 },
  { id: "f25", emoji: "⏱️", title: "First focus", hint: "Finish a focus session", done: (_s, st) => focusMinutesTotal(st) >= 25 },
  { id: "f300", emoji: "🧠", title: "Deep worker", hint: "5 hours of focus in total", done: (_s, st) => focusMinutesTotal(st) >= 300 },
  { id: "exam", emoji: "🗓️", title: "Planner", hint: "Add an exam or deadline", done: (_s, st) => st.exams.length > 0 },
  { id: "notes", emoji: "📓", title: "Note taker", hint: "Save something to a notebook", done: (s) => s.notebookEntries >= 1 },
  { id: "voice", emoji: "🎙️", title: "Voice caller", hint: "Start a voice call", done: (_s, st) => !!st.flags.voice },
  { id: "habit7", emoji: "🌱", title: "Habit builder", hint: "Keep any habit going for 7 days", done: (_s, st) => st.habits.some((h) => habitStreak(h) >= 7) },
  { id: "goals3", emoji: "🎯", title: "Goal getter", hint: "Complete 3 goals", done: (_s, st) => st.goals.filter((g) => g.done).length >= 3 },
  { id: "quiz", emoji: "🃏", title: "Quiz time", hint: "Open a set of practice cards", done: (_s, st) => !!st.flags.quiz },
];

/** Shows a toast the first time each badge is earned. Call once near the top of the app. */
export function useBadgeToasts(stats: Stats, ready: boolean) {
  const st = useStudy();
  useEffect(() => {
    if (!ready) return;
    const fresh = BADGES.filter((b) => !st.unlocked.includes(b.id) && b.done(stats, st));
    if (fresh.length === 0) return;
    // The very first load only records what is already earned, so old users are not flooded.
    const firstRun = st.unlocked.length === 0 && !st.flags.seen;
    commit({ ...state, unlocked: [...state.unlocked, ...fresh.map((b) => b.id)], flags: { ...state.flags, seen: 1 } });
    if (!firstRun) for (const b of fresh.slice(0, 2)) toast.success(`Badge unlocked: ${b.emoji} ${b.title}`);
  }, [stats.questions, stats.bestStreak, stats.notebookEntries, st.exams.length, st.flags.voice, st.flags.quiz, st.focus, st.habits, st.goals, ready]); // eslint-disable-line react-hooks/exhaustive-deps
}
