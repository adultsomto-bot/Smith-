import { useCallback, useState } from "react";

const KEY = "smith:streak:v1";
export const STREAK_GOALS = [3, 5, 10] as const;

type StreakState = { streak: number; best: number; lastDay: string; today: number; goal: number };

const EMPTY: StreakState = { streak: 0, best: 0, lastDay: "", today: 0, goal: 3 };

function dayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function yesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

function load(): StreakState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<StreakState>) };
  } catch {
    // storage blocked
  }
  return EMPTY;
}

function save(state: StreakState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

/** A friendly daily habit: ask Smith a few things a day and keep your streak alive. Stored on this device only. */
export function useStreak(onGoalReached?: (streak: number) => void) {
  const [state, setState] = useState<StreakState>(load);

  const today = dayKey();
  const current = state.lastDay === today || state.lastDay === yesterdayKey() ? state.streak : 0;
  const todayCount = state.lastDay === today ? state.today : 0;

  /** Call once for every message the person sends. */
  const record = useCallback(() => {
    setState((prev) => {
      const t = dayKey();
      let next: StreakState;
      if (prev.lastDay === t) {
        next = { ...prev, today: prev.today + 1 };
      } else {
        const streak = prev.lastDay === yesterdayKey() ? prev.streak + 1 : 1;
        next = { ...prev, streak, today: 1, lastDay: t, best: Math.max(prev.best, streak) };
      }
      save(next);
      if (prev.lastDay === t && prev.today < prev.goal && next.today >= next.goal) {
        setTimeout(() => onGoalReached?.(next.streak), 0);
      } else if (prev.lastDay !== t && next.today >= next.goal) {
        setTimeout(() => onGoalReached?.(next.streak), 0);
      }
      return next;
    });
  }, [onGoalReached]);

  const setGoal = useCallback((goal: number) => {
    setState((prev) => {
      const next = { ...prev, goal };
      save(next);
      return next;
    });
  }, []);

  return { streak: current, best: state.best, today: todayCount, goal: state.goal, record, setGoal };
}

