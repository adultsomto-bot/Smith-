// One account per person. A person cannot open a second account by writing their email differently
// (dots or +tags in Gmail), by using a throwaway email service, or by signing up again and again from
// the same phone or the same connection. Weak and very common passwords are refused too.
import { createHash } from "crypto";
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";

/** The one real mailbox behind an address: lowercase, no +tag, Gmail dots removed, googlemail = gmail. */
export function canonicalEmail(raw: string): string {
  const e = raw.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at);
  let domain = e.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  local = local.split("+")[0];
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

const DISPOSABLE = new Set(
  (
    "mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org sharklasers.com grr.la 10minutemail.com 10minutemail.net " +
    "tempmail.com temp-mail.org temp-mail.io tempmail.net tempmailo.com throwawaymail.com yopmail.com yopmail.net yopmail.fr " +
    "trashmail.com trashmail.net trashmail.de getnada.com nada.email maildrop.cc dispostable.com fakeinbox.com mailnesia.com " +
    "mintemail.com mohmal.com emailondeck.com burnermail.io spamgourmet.com mytemp.email moakt.com tmpmail.org tmpmail.net " +
    "discard.email discardmail.com fakemail.net fakemailgenerator.com mailcatch.com spambox.us inboxkitten.com anonbox.net " +
    "33mail.com mailtemp.net tempinbox.com tempr.email emailfake.com crazymailing.com harakirimail.com jetable.org " +
    "mail.tm mail.gw dropmail.me 1secmail.com 1secmail.org 1secmail.net luxusmail.org gufum.com cuvox.de"
  ).split(" "),
);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith(`.${d}`));
}

const COMMON = new Set(
  (
    "password password1 password12 password123 passw0rd 12345678 123456789 1234567890 11111111 00000000 qwertyui qwerty123 qwertyuiop " +
    "iloveyou iloveyou1 abc12345 abcd1234 admin123 welcome1 welcome123 letmein1 letmein123 football1 monkey123 dragon123 master123 " +
    "sunshine1 princess1 whatever1 trustno1 000000000 987654321 asdfghjk asdfghjkl zxcvbnm1 smith123 smithai1 nigeria123 naija123 " +
    "changeme changeme1 p@ssw0rd p@ssword 1q2w3e4r 1qaz2wsx qazwsxedc"
  ).split(" "),
);

/** Returns a plain reason when the password is too easy to guess, or null when it is acceptable. */
export function weakPasswordReason(password: string, email?: string, name?: string): string | null {
  const p = password.toLowerCase();
  if (COMMON.has(p)) return "That password is very common. Pick something harder to guess.";
  if (/^(.)\1+$/.test(p)) return "Don't repeat the same character. Pick something harder to guess.";
  if (/^(0123456789|1234567890|abcdefghij|qwertyuiop)/.test(p) && p.length <= 12) return "That password follows an easy pattern. Pick something harder to guess.";
  if (email) {
    const local = email.trim().toLowerCase().split("@")[0];
    if (local.length >= 4 && p.includes(local)) return "Your password should not contain your email name.";
  }
  if (name) {
    const n = name.trim().toLowerCase().replace(/\s+/g, "");
    if (n.length >= 4 && p.includes(n)) return "Your password should not contain your name.";
  }
  if (new Set(p).size < 4) return "Use a mix of different characters.";
  return null;
}

const hashOf = (value: string, label: string) =>
  createHash("sha256").update(`${label}:${getEnv("JWT_SECRET") ?? ""}:${value}`).digest("hex").slice(0, 32);

export const hashIp = (request: Request) => hashOf(request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "unknown", "ip");
export const hashDevice = (id: string) => hashOf(id, "dev");

let ready = false;
/** Adds the columns this check needs. Safe to run again, and never stops sign-up if it cannot. */
export async function ensureGuardSchema(): Promise<void> {
  if (ready) return;
  try {
    const r = await sql<{ ok: boolean }>`select (
      select count(*) from information_schema.columns where table_name = 'users' and column_name in ('email_key','signup_ip','signup_device')
    ) = 3 as ok`.execute(db);
    if (r.rows[0]?.ok) {
      ready = true;
      return;
    }
  } catch {
    // fall through and try to create
  }
  try {
    await sql`alter table users add column if not exists email_key text`.execute(db);
    await sql`alter table users add column if not exists signup_ip text`.execute(db);
    await sql`alter table users add column if not exists signup_device text`.execute(db);
    await sql`create index if not exists users_email_key_idx on users (email_key)`.execute(db);
    await sql`create index if not exists users_signup_ip_idx on users (signup_ip, created_at)`.execute(db);
    await sql`create index if not exists users_signup_device_idx on users (signup_device)`.execute(db);
    ready = true;
  } catch (err) {
    console.error("account guard schema failed", err);
  }
}

/** Fills the mailbox key for accounts made before this check existed (a few at a time). */
export async function backfillEmailKeys(limit = 300): Promise<void> {
  await ensureGuardSchema();
  try {
    const rows = await sql<{ id: number; email: string }>`select id, email from users where email_key is null limit ${limit}`.execute(db);
    for (const r of rows.rows) await sql`update users set email_key = ${canonicalEmail(r.email)} where id = ${r.id}`.execute(db);
  } catch (err) {
    console.error("email key backfill failed", err);
  }
}

const MAX_PER_IP_DAY = 8;
const MAX_PER_DEVICE = 2;

export type SignupVerdict = { ok: true; emailKey: string; ipHash: string; deviceHash: string | null } | { ok: false; status: number; message: string };

/** Decides whether this sign-up may go ahead. Phones on shared networks get room (8 a day), a single phone gets 2 accounts. */
export async function checkSignup(request: Request, email: string, deviceId: string | null): Promise<SignupVerdict> {
  await ensureGuardSchema();
  const emailKey = canonicalEmail(email);
  const ipHash = hashIp(request);
  const deviceHash = deviceId && /^[A-Za-z0-9_-]{8,64}$/.test(deviceId) ? hashDevice(deviceId) : null;

  if (isDisposableEmail(email)) {
    return { ok: false, status: 400, message: "Please use your real email address. Temporary email services are not allowed." };
  }
  try {
    await backfillEmailKeys();
    const same = await sql<{ n: number }>`select count(*)::int as n from users where email_key = ${emailKey} or lower(email) = ${email.trim().toLowerCase()}`.execute(db);
    if ((same.rows[0]?.n ?? 0) > 0) return { ok: false, status: 409, message: "email already in use" };
    const byIp = await sql<{ n: number }>`select count(*)::int as n from users where signup_ip = ${ipHash} and created_at > now() - interval '24 hours'`.execute(db);
    if ((byIp.rows[0]?.n ?? 0) >= MAX_PER_IP_DAY) {
      return { ok: false, status: 429, message: "Too many accounts were created from this connection today. Please try again tomorrow or contact the Smith admin." };
    }
    if (deviceHash) {
      const byDev = await sql<{ n: number }>`select count(*)::int as n from users where signup_device = ${deviceHash}`.execute(db);
      if ((byDev.rows[0]?.n ?? 0) >= MAX_PER_DEVICE) {
        return { ok: false, status: 429, message: "This device already has an account. Please sign in to it, or contact the Smith admin if you need help." };
      }
    }
  } catch (err) {
    console.error("signup check failed", err);
    // The database check failed: do not lock honest people out, the unique email index is still the last line of defence.
  }
  return { ok: true, emailKey, ipHash, deviceHash };
}

export async function recordSignup(userId: number, v: { emailKey: string; ipHash: string; deviceHash: string | null }): Promise<void> {
  try {
    await sql`update users set email_key = ${v.emailKey}, signup_ip = ${v.ipHash}, signup_device = ${v.deviceHash} where id = ${userId}`.execute(db);
  } catch (err) {
    console.error("recording signup failed", err);
  }
}

export type DuplicateGroup = { kind: "mailbox" | "device" | "connection"; key: string; users: { id: number; email: string; name: string; createdAt: string }[] };

/** Accounts that look like the same person, for the owner to review. */
export async function findDuplicates(): Promise<DuplicateGroup[]> {
  await ensureGuardSchema();
  await backfillEmailKeys(1000);
  const out: DuplicateGroup[] = [];
  const run = async (kind: DuplicateGroup["kind"], col: "email_key" | "signup_device" | "signup_ip", min: number) => {
    const r = await sql<{ k: string; ids: number[] }>`
      select ${sql.ref(col)} as k, array_agg(id order by id) as ids from users
      where ${sql.ref(col)} is not null group by ${sql.ref(col)} having count(*) >= ${min} order by count(*) desc limit 30`.execute(db);
    for (const g of r.rows) {
      const u = await sql<{ id: number; email: string; displayname: string; createdat: Date }>`
        select id, email, display_name as displayname, created_at as createdat from users where id = any(${g.ids}::int[]) order by id`.execute(db);
      out.push({
        kind,
        key: kind === "mailbox" ? g.k : g.k.slice(0, 6),
        users: u.rows.map((x) => ({ id: x.id, email: x.email, name: x.displayname, createdAt: new Date(x.createdat).toISOString() })),
      });
    }
  };
  await run("mailbox", "email_key", 2);
  await run("device", "signup_device", 2);
  await run("connection", "signup_ip", 4);
  return out;
}
