import { logAudit } from "../../helpers/adminAudit";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../../helpers/getServerUserSession";
import { backupIfDue, listBackups, makeBackup } from "../../helpers/backup";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../helpers/totp";
import { tooManyFromIp } from "../../helpers/security";
import { schema } from "./security_POST.schema";
import { findDuplicates } from "../../helpers/accountGuard";
import { getEnv } from "../../helpers/env";

const json = (body: unknown, status = 200) =>
  new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function getSetting(key: string): Promise<string | null> {
  const r = await db.selectFrom("appSettings").select("value").where("key", "=", key).executeTakeFirst();
  return r?.value ?? null;
}
async function setSetting(key: string, value: string) {
  await db.insertInto("appSettings").values({ key, value }).onConflict((oc) => oc.column("key").doUpdateSet({ value })).execute();
}

// Owner-only: two-step sign-in for the admin account and database backups.
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
    const input = schema.parse(superjson.parse(await request.text()));
    const secretKey = `totp:${user.id}`;

    if (input.op === "status") {
      await backupIfDue().catch(() => undefined);
      return json({ totpEnabled: !!(await getSetting(secretKey)), backups: await listBackups(), alerts: true });
    }
    if (input.op === "review") {
      const admins = await sql<{ n: number; withtotp: number }>`
        select count(*)::int as n,
          (select count(*)::int from app_settings where key like 'totp:%') as withtotp from users where role = 'admin'`.execute(db);
      const a = admins.rows[0] ?? { n: 0, withtotp: 0 };
      const jwt = (getEnv("JWT_SECRET") ?? "").length;
      const checks = [
        { ok: !!(await getSetting(secretKey)), title: "Two-step sign-in is on for your admin account", fix: "Turn it on in the card above. It stops anyone who learns your password." },
        { ok: jwt >= 32, title: "JWT_SECRET is long and random (32+ characters)", fix: "In Cloudflare, set JWT_SECRET to a long random string. Everyone will have to sign in again." },
        { ok: !(getEnv("SETUP_TOKEN") ?? "").trim(), title: "The one-time SETUP_TOKEN has been deleted", fix: "Delete the SETUP_TOKEN secret in Cloudflare. Setup is finished, so it is not needed." },
        { ok: a.n <= 3, title: `Only a few admin accounts (${a.n})`, fix: "Every admin can see everyone's accounts. Keep only people you fully trust." },
        { ok: a.n === 0 || a.withtotp >= a.n, title: "Every admin uses two-step sign-in", fix: "Ask each admin to turn on two-step sign-in." },
      ];
      return json({ checks, duplicates: await findDuplicates() });
    }
    if (input.op === "totpStart") {
      const secret = newTotpSecret();
      await setSetting(`totp.pending:${user.id}`, secret);
      return json({ secret, uri: otpauthUrl(user.email, secret) });
    }
    if (input.op === "totpConfirm" || input.op === "totpDisable") {
      if (tooManyFromIp(request, "totp", 10, 10 * 60_000)) return json({ message: "Too many tries. Wait a few minutes." }, 429);
      const secret = input.op === "totpConfirm" ? await getSetting(`totp.pending:${user.id}`) : await getSetting(secretKey);
      if (!secret) return json({ message: input.op === "totpConfirm" ? "Start the setup first." : "Two-step sign-in is not on." }, 400);
      if (!(await verifyTotp(secret, input.code))) return json({ message: "That code is not right. Check the code in your authenticator app and try again." }, 400);
      if (input.op === "totpConfirm") {
        await setSetting(secretKey, secret);
        await logAudit(user, "Two-step sign-in turned on", user.email);
        await sql`delete from app_settings where key = ${`totp.pending:${user.id}`}`.execute(db);
      } else {
        await sql`delete from app_settings where key = ${secretKey}`.execute(db);
        await logAudit(user, "Two-step sign-in turned off", user.email);
      }
      return json({ ok: true });
    }
    if (input.op === "backupNow") {
      const r = await makeBackup("manual");
      await logAudit(user, "Manual backup", `#${r.id}`);
      return json({ id: r.id, offsite: r.offsite });
    }
    if (input.op === "backupDownload") {
      await logAudit(user, "Downloaded backup", `#${input.id}`);
      const r = await sql<{ data: unknown }>`select data from db_backups where id = ${input.id}`.execute(db);
      if (!r.rows[0]) return json({ message: "That backup no longer exists." }, 404);
      return new Response(JSON.stringify(r.rows[0].data), {
        headers: { "Content-Type": "application/json", "Content-Disposition": "attachment; filename=smith-backup.json", "Cache-Control": "no-store" },
      });
    }
    return json({ message: "Unknown request." }, 400);
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    const message = err instanceof Error ? err.message : "";
    if (/sign in|session|auth|unauthor/i.test(message)) return json({ message: "Please sign in again." }, 401);
    console.error("admin security failed", err);
    return json({ message: "That didn't work. Please try again." }, 400);
  }
}
