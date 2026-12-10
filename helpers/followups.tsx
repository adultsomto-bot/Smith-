/** Smith ends some replies with a hidden line of suggested next questions: [[FOLLOWUPS: a | b | c]]. */

const TAG = "[[FOLLOWUPS";

/** The text to show while a reply is still streaming: hides the follow-up line, even half-typed. */
export function visibleText(raw: string): string {
  const at = raw.indexOf(TAG);
  if (at >= 0) return raw.slice(0, at).replace(/\s+$/, "");
  // A partial start of the tag at the very end ("[", "[[", "[[FOL") is held back until we know what it is.
  for (let len = Math.min(TAG.length - 1, raw.length); len > 0; len--) {
    if (raw.endsWith(TAG.slice(0, len))) return raw.slice(0, raw.length - len);
  }
  return raw;
}

/** Splits a finished reply into its text and its suggested follow-ups. */
export function extractFollowups(raw: string): { text: string; followups: string[] } {
  const at = raw.indexOf(TAG);
  if (at < 0) return { text: raw, followups: [] };
  const rest = raw.slice(at + TAG.length);
  const end = rest.indexOf("]]");
  const inner = (end >= 0 ? rest.slice(0, end) : rest).replace(/^\s*:\s*/, "");
  const followups = inner
    .split("|")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1 && s.length <= 120)
    .slice(0, 3);
  return { text: raw.slice(0, at).replace(/\s+$/, ""), followups };
}

