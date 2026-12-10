import { useCallback, useEffect, useState } from "react";

const KEY = "smith:contactTip:v1";
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

type Saved = { firstSeen: number; done?: boolean };

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Saved;
    return typeof parsed.firstSeen === "number" ? parsed : null;
  } catch {
    return null;
  }
}

function write(value: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage can be blocked; the banner then simply shows for this visit.
  }
}

/**
 * Tells people where "Message the developer" lives. The banner stays for two days from the first time
 * a person sees it, and goes away early once they have opened the message window. No timers run.
 */
export function useContactTip(enabled: boolean) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setActive(false);
      return;
    }
    let saved = read();
    if (!saved) {
      saved = { firstSeen: Date.now() };
      write(saved);
    }
    setActive(!saved.done && Date.now() - saved.firstSeen < TWO_DAYS);
  }, [enabled]);

  /** Call when the person has found the feature (opened the message window). */
  const markFound = useCallback(() => {
    const saved = read() ?? { firstSeen: Date.now() };
    write({ ...saved, done: true });
    setActive(false);
  }, []);

  return { active, markFound };
}

