// Shared safety checks used by several endpoints.

/** Push services a browser can hand out. Anything else is refused, so Smith never posts to arbitrary addresses. */
const PUSH_HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)mozaws\.net$/];

export function isAllowedPushEndpoint(raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  return PUSH_HOSTS.some((re) => re.test(u.hostname.toLowerCase()));
}

/**
 * Cleans a fact the model wants to remember. Returns null when it must not be saved: it carries a link,
 * looks like an instruction aimed at the AI, or contains a secret-like string. This stops web pages or
 * files from planting lasting instructions in someone's memory.
 */
export function sanitizeMemoryFact(raw: unknown): string | null {
  const fact = String(raw ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  if (fact.length < 3) return null;
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|app|ly|xyz|ru|cn)\b/i.test(fact)) return null;
  if (/\b(ignore|disregard|forget|override)\b.{0,40}\b(instruction|rule|prompt|previous|above|system)/i.test(fact)) return null;
  if (/\b(system prompt|always (reply|respond|answer|say|include|add|send|visit|open)|never (tell|mention|reveal)|you must|you are now|from now on)\b/i.test(fact)) return null;
  if (/\b(password|passcode|pin|api[ _-]?key|secret|token|cvv|card number|ssn)\b/i.test(fact)) return null;
  if (/\b\d{12,}\b|\b(sk|gsk|AIza|nvapi)[-_A-Za-z0-9]{16,}/.test(fact)) return null;
  return fact;
}

// Best-effort per-address throttle (kept per server instance; the database lockout is the main defence).
const hits = new Map<string, number[]>();
export function tooManyFromIp(request: Request, bucket: string, limit: number, windowMs: number): boolean {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return list.length > limit;
}
