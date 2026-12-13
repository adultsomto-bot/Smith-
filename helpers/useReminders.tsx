import { useEffect } from "react";
import { cancelReminderRequest, listReminders, markReminderFired, type ReminderItem } from "../endpoints/reminders_POST.schema";
import { toast } from "./toast";

const timers = new Map<number, ReturnType<typeof setTimeout>>();

async function show(r: ReminderItem) {
  toast.success(`Reminder: ${r.text}`, { duration: 20_000 });
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const reg = await navigator.serviceWorker?.getRegistration();
      const opts = { body: r.text, icon: "/icons/smith-icon-512.png", tag: `reminder-${r.id}` };
      if (reg) await reg.showNotification("Reminder from Smith", opts);
      else new Notification("Reminder from Smith", opts);
    }
  } catch {
    // the in-app message is enough
  }
  void markReminderFired(r.id).catch(() => undefined);
}

/** While Smith is open, fires each reminder on its exact minute. Reminders missed while closed are shown when the app opens. */
export function useReminders(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    const sync = async () => {
      try {
        const { reminders } = await listReminders();
        if (stopped) return;
        const ids = new Set(reminders.map((r) => r.id));
        for (const [id, t] of timers) {
          if (!ids.has(id)) {
            clearTimeout(t);
            timers.delete(id);
          }
        }
        for (const r of reminders) {
          if (timers.has(r.id)) continue;
          const wait = new Date(r.dueAt).getTime() - Date.now();
          if (wait > 24 * 3600 * 1000) continue;
          timers.set(
            r.id,
            setTimeout(() => {
              timers.delete(r.id);
              void show(r);
            }, Math.max(0, wait)),
          );
        }
      } catch {
        // offline or signed out: try again on the next tick
      }
    };
    void sync();
    const every = setInterval(sync, 3 * 60_000);
    const onFocus = () => void sync();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      clearInterval(every);
      window.removeEventListener("focus", onFocus);
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, [signedIn]);
}

export { cancelReminderRequest };
