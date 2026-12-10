// Web Push signing keys (VAPID).
//
// If the Worker has VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY secrets they win. Otherwise the keys are
// created the first time they are needed and kept in the database (app_settings, key "vapidKeys"),
// so nobody has to generate or paste a private key by hand. The public half is shown to phones by
// GET /_api/push/key.
import { db } from "./db";
import { getEnv } from "./env";

export type VapidKeys = { pub: string; priv: string };

let cache: VapidKeys | null = null;

function b64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64u(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function generate(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  const pub = new Uint8Array(65);
  pub[0] = 4;
  pub.set(fromB64u(jwk.x!), 1);
  pub.set(fromB64u(jwk.y!), 33);
  return { pub: b64u(pub), priv: jwk.d! };
}

export async function getVapidKeys(): Promise<VapidKeys> {
  if (cache) return cache;
  const envPub = getEnv("VAPID_PUBLIC_KEY");
  const envPriv = getEnv("VAPID_PRIVATE_KEY");
  if (envPub && envPriv) return (cache = { pub: envPub, priv: envPriv });

  const row = await db.selectFrom("appSettings").select("value").where("key", "=", "vapidKeys").executeTakeFirst();
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as VapidKeys;
      if (parsed.pub && parsed.priv) return (cache = parsed);
    } catch {
      /* fall through and make new keys */
    }
  }
  const keys = await generate();
  // If two requests race, the first stored pair wins and the other one reads it back.
  await db
    .insertInto("appSettings")
    .values({ key: "vapidKeys", value: JSON.stringify(keys) })
    .onConflict((oc) => oc.column("key").doNothing())
    .execute();
  const stored = await db.selectFrom("appSettings").select("value").where("key", "=", "vapidKeys").executeTakeFirstOrThrow();
  return (cache = JSON.parse(stored.value) as VapidKeys);
}
