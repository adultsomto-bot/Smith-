// Web Push for Cloudflare Workers (replaces Floot's `sendPushNotifications`).
// Implements RFC 8291 (aes128gcm payload encryption) and RFC 8292 (VAPID) with WebCrypto only.
// Secrets on the Worker: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (both base64url) and optionally VAPID_SUBJECT.
import { isAllowedPushEndpoint } from "./security";
import { getEnv } from "./env";
import { getVapidKeys } from "./vapid";

export type PushResult = { success: boolean; gone: boolean; status?: number };

const enc = new TextEncoder();

function b64uToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToB64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8);
  return new Uint8Array(bits);
}

let vapidKeyCache: { pub: string; priv: string; key: CryptoKey } | null = null;

async function vapidKey(pub: string, priv: string): Promise<CryptoKey> {
  if (vapidKeyCache && vapidKeyCache.pub === pub && vapidKeyCache.priv === priv) return vapidKeyCache.key;
  const point = b64uToBytes(pub); // 0x04 || X || Y
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: bytesToB64u(point.slice(1, 33)),
    y: bytesToB64u(point.slice(33, 65)),
    d: priv,
    ext: true,
  };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapidKeyCache = { pub, priv, key };
  return key;
}

const vapidHeaderCache = new Map<string, { value: string; exp: number }>();

async function vapidHeader(endpoint: string, pub: string, priv: string, subject: string): Promise<string> {
  const audience = new URL(endpoint).origin;
  const cached = vapidHeaderCache.get(`${audience}|${pub}|${subject}`);
  if (cached && cached.exp > Date.now() + 3600_000) return cached.value;
  const header = bytesToB64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = bytesToB64u(
    enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })),
  );
  const unsigned = `${header}.${claims}`;
  const key = await vapidKey(pub, priv);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned)));
  const value = `vapid t=${unsigned}.${bytesToB64u(sig)}, k=${pub}`;
  vapidHeaderCache.set(`${audience}|${pub}|${subject}`, { value, exp: Date.now() + 12 * 3600_000 });
  return value;
}

async function encryptPayload(p256dh: string, auth: string, payload: Uint8Array): Promise<Uint8Array> {
  const uaPublic = b64uToBytes(p256dh);
  const authSecret = b64uToBytes(auth);

  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, pair.privateKey, 256));

  const prk = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, prk, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, prk, enc.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concat(payload, new Uint8Array([2])); // 0x02 = last record delimiter
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, padded));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

type StoredSubscription = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/**
 * Sends one notification to each subscription. `payload` keys that are
 * transport options (ttl, urgency, topic) are removed from the message itself.
 */
export async function sendPushNotifications(
  subscriptions: unknown[],
  payload: Record<string, unknown>,
): Promise<PushResult[]> {
  let pub: string;
  let priv: string;
  try {
    ({ pub, priv } = await getVapidKeys());
  } catch (err) {
    console.error("VAPID keys unavailable: notifications cannot be sent", err);
    return subscriptions.map(() => ({ success: false, gone: false }));
  }
  const subject = getEnv("VAPID_SUBJECT") ?? `mailto:${getEnv("EMAIL_FROM_ADDRESS") ?? "admin@smith.app"}`;

  const { ttl, urgency, ...message } = payload as { ttl?: number; urgency?: string } & Record<string, unknown>;
  const body = enc.encode(JSON.stringify(message));

  const results: PushResult[] = [];
  for (const raw of subscriptions) {
    const sub = raw as StoredSubscription;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
      // A native token or a broken record: nothing the web push service can deliver to.
      results.push({ success: false, gone: false });
      continue;
    }
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      results.push({ success: false, gone: true });
      continue;
    }
    try {
      const encrypted = await encryptPayload(sub.keys.p256dh, sub.keys.auth, body);
      const res = await fetch(sub.endpoint, {
        method: "POST",
        headers: {
          Authorization: await vapidHeader(sub.endpoint, pub, priv, subject),
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          TTL: String(Math.max(0, Math.floor(ttl ?? 3600))),
          Urgency: urgency ?? "normal",
        },
        body: encrypted,
      });
      const gone = res.status === 404 || res.status === 410;
      results.push({ success: res.status >= 200 && res.status < 300, gone, status: res.status });
      // Drain the body so the connection can be reused.
      await res.arrayBuffer().catch(() => undefined);
    } catch (err) {
      console.error("push send failed", err);
      results.push({ success: false, gone: false });
    }
  }
  return results;
}
