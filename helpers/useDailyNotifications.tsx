import { useCallback, useEffect, useState } from "react";
import { disablePush, enablePush, getPushIdentity, onPushEnabledChange } from "./pushClient";
import { toast } from "./toast";
import { postPush } from "../endpoints/push_POST.schema";

const DISMISS_KEY = "smith:pushPrompt:v1";
const DISMISS_DAYS = 7;

type CapacitorLike = { isNativePlatform?: () => boolean };

function isSupported(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (globalThis as unknown as { Capacitor?: CapacitorLike }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function isBlocked(): boolean {
  try {
    return "Notification" in window && Notification.permission === "denied";
  } catch {
    return false;
  }
}

function recentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Morning notifications on this phone: whether they can be turned on, whether they are on, and the switches. */
export function useDailyNotifications(signedIn: boolean) {
  const [supported] = useState(isSupported);
  const [enabled, setEnabled] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(recentlyDismissed);

  useEffect(() => {
    if (!supported || !signedIn) return;
    let cancelled = false;
    void getPushIdentity()
      .then(async (identity) => {
        if (!cancelled) setEnabled(Boolean(identity) && !isBlocked());
        if (identity) {
          // Lets the server send "install Smith" reminders only to phones still using the browser.
          const standalone =
            window.matchMedia?.("(display-mode: standalone)").matches ||
            (navigator as Navigator & { standalone?: boolean }).standalone === true;
          await postPush({ op: "mode", identity, mode: standalone ? "standalone" : "browser" }).catch(() => undefined);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setChecked(true);
      });
    const stop = onPushEnabledChange((value) => setEnabled(value));
    return () => {
      cancelled = true;
      stop();
    };
  }, [supported, signedIn]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      await enablePush();
      const identity = await getPushIdentity();
      if (identity) {
        setEnabled(true);
        toast.success("Daily notifications are on. Smith will check in 5 times a day.");
      } else if (isBlocked()) {
        toast.error("Notifications are blocked for Smith. Allow them in your phone or browser settings, then try again.");
      } else {
        toast.error("Couldn't turn notifications on. Please try again.");
      }
    } catch {
      toast.error("Couldn't turn notifications on. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      await disablePush();
      setEnabled(false);
      toast.success("Daily notifications are off.");
    } catch {
      toast.error("Couldn't turn notifications off. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Storage can be blocked; the prompt then returns next visit.
    }
    setDismissed(true);
  }, []);

  return {
    supported,
    enabled,
    busy,
    enable,
    disable,
    dismiss,
    /** True when the "turn on morning notifications" prompt should show. */
    canPrompt: supported && signedIn && checked && !enabled && !dismissed && !isBlocked(),
  };
}

