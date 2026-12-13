import { useEffect } from "react";

const EVENT = "smith:lecture-recorder";

/** Opens the Lecture recorder (record a class or meeting, get a transcript and notes). */
export function openLectureRecorder() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT));
}

export function useLectureRequests(onOpen: () => void) {
  useEffect(() => {
    window.addEventListener(EVENT, onOpen);
    return () => window.removeEventListener(EVENT, onOpen);
  }, [onOpen]);
}
