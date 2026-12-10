import { useCallback, useEffect, useState } from "react";

// Lets visitors install Smith on their phone or computer straight from the browser.
// Chrome, Edge and Samsung Internet fire `beforeinstallprompt`; iPhone and iPad
// Safari have no such event, so we show "Add to Home Screen" instructions there.

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: InstallPromptEvent | null = null;
let installedThisSession = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Registered at module load so an early event is never missed.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedThisSession = true;
    notify();
  });
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export type InstallPlatform = "ios" | "android" | "desktop";

function detectPlatform(): InstallPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const iPadOs = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOs) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

export function useInstallApp() {
  const [, force] = useState(0);

  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const installed = installedThisSession || isStandalone();
  const canPrompt = deferredPrompt !== null;

  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const event = deferredPrompt;
    if (!event) return "unavailable";
    try {
      await event.prompt();
      const choice = await event.userChoice;
      // A prompt can only be used once.
      deferredPrompt = null;
      notify();
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  }, []);

  return { installed, canPrompt, platform: detectPlatform(), promptInstall };
}

