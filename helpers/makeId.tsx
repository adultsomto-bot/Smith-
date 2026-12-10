export function makeId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    // randomUUID needs a secure context; fall through
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
