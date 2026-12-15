import { useCallback, useEffect, useRef, useState } from "react";

/** State saved on this device under one key. Reads and writes never throw. */
export function useLocalState<T>(key: string, initial: T, clean?: (raw: unknown) => T): [T, (v: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) {
        const parsed = JSON.parse(raw);
        return clean ? clean(parsed) : (parsed as T);
      }
    } catch {
      /* ignore */
    }
    return initial;
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);
  const set = useCallback((v: T | ((p: T) => T)) => setValue(v), []);
  return [value, set];
}
