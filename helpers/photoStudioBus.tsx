import { useEffect } from "react";

const EVENT = "smith:photo-studio";

/** Opens the Photo studio, optionally with a picture (a data URL or a File) already loaded. */
export function openPhotoStudio(source?: string | File) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: source ?? null }));
}

export function usePhotoStudioRequests(onOpen: (source: string | File | null) => void) {
  useEffect(() => {
    const handler = (e: Event) => onOpen(((e as CustomEvent).detail as string | File | null) ?? null);
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, [onOpen]);
}
