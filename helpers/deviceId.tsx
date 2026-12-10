// A random label for this phone or computer, so the owner's dashboard can count how many
// different devices opened Smith. It is not linked to a name until the person signs in.
const KEY = "smith:device:v1";
let memoryId: string | null = null;

function makeId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().replace(/-/g, "");
  } catch {
    // fall through
  }
  return Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
}

export function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
    const fresh = makeId();
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    // storage blocked: keep one id for this page load
    if (!memoryId) memoryId = makeId();
    return memoryId;
  }
}

/** True on a device that used Smith before accounts existed (or signed in before). */
export function isReturningDevice(): boolean {
  try {
    return (
      localStorage.getItem("smith:sidebar:v1") !== null ||
      localStorage.getItem("smith:theme:v2") !== null ||
      localStorage.getItem("smith:hasAccount") !== null
    );
  } catch {
    return false;
  }
}

export function rememberAccountOnDevice() {
  try {
    localStorage.setItem("smith:hasAccount", "1");
  } catch {
    // ignore
  }
}

export function hasAccountOnDevice(): boolean {
  try {
    return localStorage.getItem("smith:hasAccount") !== null;
  } catch {
    return false;
  }
}

