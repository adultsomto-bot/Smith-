// Emails a person when their account is signed in from a device Smith has not seen before, so a stolen password
// does not go unnoticed. The very first device (including everyone who moved over from the old site) gets no email.
import { sql } from "kysely";
import { db } from "./db";
import { ensureSchema } from "./ensureSchema";
import { sendEmail } from "./sendEmail";

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** "Chrome on Android", "Safari on iPhone" and so on, from the browser's own description. */
export function describeDevice(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "a browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iPhone or iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "an unknown device";
  return `${browser} on ${os}`;
}

export async function noteSignIn(userId: number, email: string, userAgent: string): Promise<void> {
  try {
    await ensureSchema();
    const ua = userAgent.slice(0, 300);
    const hash = await sha256(describeDevice(ua) + "|" + (ua.match(/\(([^)]*)\)/)?.[1] ?? ""));
    const known = await sql<{ n: number; same: number }>`
      select count(*)::int as n, count(*) filter (where device_hash = ${hash})::int as same
      from login_devices where user_id = ${userId}`.execute(db);
    const { n, same } = known.rows[0] ?? { n: 0, same: 0 };
    if (same > 0) return;
    await sql`insert into login_devices (user_id, device_hash, user_agent) values (${userId}, ${hash}, ${ua}) on conflict do nothing`.execute(db);
    if (n === 0) return; // the first device ever seen: nothing to compare with
    const when = new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
    const device = describeDevice(ua);
    await sendEmail({
      from: "Smith",
      to: email,
      subject: "New sign-in to your Smith account",
      text: `Your Smith account was just signed in from a new device.\n\nDevice: ${device}\nTime: ${when} (Nigeria time)\n\nIf this was you, there is nothing to do. If it was not, sign in to Smith, open Account and change your password right away.`,
      html: `<p>Your Smith account was just signed in from a new device.</p><p><b>Device:</b> ${device}<br><b>Time:</b> ${when} (Nigeria time)</p><p>If this was you, there is nothing to do. If it was not, sign in to Smith, open Account and change your password right away.</p>`,
    });
  } catch (err) {
    console.error("new-device alert failed", err);
  }
}
