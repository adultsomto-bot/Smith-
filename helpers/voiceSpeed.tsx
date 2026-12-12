export const VOICE_SPEEDS = [
  { value: 0.8, label: "Slow" },
  { value: 0.9, label: "A bit slower" },
  { value: 1, label: "Normal" },
  { value: 1.15, label: "A bit faster" },
  { value: 1.3, label: "Fast" },
] as const;
const SPEED_KEY = "smith:voiceSpeed:v1";

/** How fast Smith talks in calls (1 is normal). */
export function getSpeedPref(): number {
  try {
    const n = Number(localStorage.getItem(SPEED_KEY));
    if (n >= 0.6 && n <= 1.6) return n;
  } catch {
    // storage blocked
  }
  return 1;
}

export function setSpeedPref(speed: number): void {
  try {
    localStorage.setItem(SPEED_KEY, String(Math.min(1.6, Math.max(0.6, speed))));
  } catch {
    // ignore
  }
}
