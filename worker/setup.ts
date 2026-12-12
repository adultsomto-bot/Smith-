// One-time setup for a fresh Neon database.
//   GET  /setup             a small page with a form
//   POST /_api/setup/init   { token, dataUrl? }  creates the tables, creates the push keys and,
//                           if the database is still empty, imports Smith's old data from dataUrl
// Protected by the SETUP_TOKEN secret on the Worker. Importing only ever happens into an empty database.
import { Pool } from "@neondatabase/serverless";
import { tooManyFromIp } from "../helpers/security";
import { getEnv } from "../helpers/env";
import { db } from "../helpers/db";
import { getVapidKeys } from "../helpers/vapid";
import { schemaSql } from "./schemaSql";

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Set up Smith</title>
<style>
:root{color-scheme:light dark;--bg:#f3faff;--card:#fff;--fg:#10263a;--mut:#5d7a92;--acc:#3db2f0}
@media(prefers-color-scheme:dark){:root{--bg:#0b1a2b;--card:#14233a;--fg:#e8f1fb;--mut:#8fa9c2}}
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg);display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
main{width:min(460px,100%);background:var(--card);border-radius:24px;padding:26px;box-shadow:0 20px 60px rgba(8,36,64,.15)}
h1{margin:0 0 6px;font-size:1.4rem}p{margin:0 0 16px;color:var(--mut)}
label{display:block;font-weight:600;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid rgba(120,140,160,.4);background:transparent;color:inherit;font:inherit}
button{margin-top:20px;width:100%;padding:13px;border:0;border-radius:999px;background:var(--acc);color:#fff;font:inherit;font-weight:700;cursor:pointer}
button:disabled{opacity:.6}pre{white-space:pre-wrap;word-break:break-word;background:rgba(120,140,160,.12);padding:12px;border-radius:12px;margin:16px 0 0;font-size:.85rem}
small{color:var(--mut)}
</style></head><body><main>
<h1>Set up Smith</h1>
<p>One-time step. It creates Smith's database tables and brings over your accounts, chats and settings.</p>
<form id="f">
<label for="t">Setup token</label><input id="t" type="password" autocomplete="off" required>
<label for="u">Data link <small>(optional)</small></label><input id="u" type="url" placeholder="https://...">
<button id="b" type="submit">Set up Smith</button>
</form><pre id="o" hidden></pre>
<script>
f.onsubmit=async e=>{e.preventDefault();b.disabled=true;o.hidden=false;o.textContent="Working...";
try{const r=await fetch("/_api/setup/init",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:t.value,dataUrl:u.value||undefined})});
o.textContent=JSON.stringify(await r.json(),null,2)}catch(x){o.textContent="Failed: "+x}b.disabled=false};
</script></main></body></html>`;

export function setupPage(): Response {
  return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Tables in the order they can be inserted (parents first).
const IMPORT_ORDER = [
  "users",
  "user_passwords",
  "app_settings",
  "chat_sync",
  "app_events",
  "ai_events",
  "push_runs",
  "reply_feedback",
  "support_messages",
] as const;
const SERIAL_TABLES = ["users", "user_passwords", "app_events", "ai_events", "reply_feedback", "support_messages"];

export async function handleSetupInit(request: Request): Promise<Response> {
  const expected = getEnv("SETUP_TOKEN");
  if (!expected) return json({ ok: false, message: "SETUP_TOKEN is not set on the Worker yet." }, 503);

  if (tooManyFromIp(request, "setup", 10, 10 * 60_000)) return json({ ok: false, message: "Too many tries. Wait a few minutes." }, 429);

  let body: { token?: string; dataUrl?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, message: "Bad request." }, 400);
  }
  if (typeof body.token !== "string" || !safeEqual(body.token, expected)) {
    return json({ ok: false, message: "Wrong setup token." }, 401);
  }

  const report: string[] = [];
  const url = getEnv("DATABASE_URL")!;
  // Once Smith has accounts, setup is finished for good: the page refuses to run again.
  try {
    const probe = new Pool({ connectionString: url, max: 1 });
    const r = await probe.query("select to_regclass('public.users') is not null as ok");
    if (r.rows[0]?.ok) {
      const n = await probe.query("select count(*)::int as n from users");
      await probe.end();
      if (Number(n.rows[0].n) > 0) return json({ ok: false, message: "Setup is already finished. You can delete the SETUP_TOKEN secret." }, 410);
    } else await probe.end();
  } catch {
    // fall through: a fresh database has no tables yet
  }
  const pool = new Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  try {
    await client.query(schemaSql);
    report.push("Database tables are ready.");

    const existing = await client.query("select count(*)::int as n from users");
    const hasUsers = Number(existing.rows[0].n) > 0;

    if (body.dataUrl) {
      if (hasUsers) {
        report.push("Skipped the data import: this database already has accounts.");
      } else {
        const link = new URL(body.dataUrl);
        if (link.protocol !== "https:") throw new Error("The data link must start with https://");
        const res = await fetch(link.toString());
        if (!res.ok) throw new Error(`Could not download the data (HTTP ${res.status}). The link may have expired.`);
        const data = (await res.json()) as Record<string, unknown[]>;
        await client.query("begin");
        try {
          for (const table of IMPORT_ORDER) {
            const rows = data[table];
            if (!Array.isArray(rows) || rows.length === 0) {
              report.push(`${table}: 0 rows`);
              continue;
            }
            await client.query(
              `insert into ${table} select * from jsonb_populate_recordset(null::${table}, $1::jsonb) on conflict do nothing`,
              [JSON.stringify(rows)],
            );
            report.push(`${table}: ${rows.length} rows`);
          }
          for (const table of SERIAL_TABLES) {
            await client.query(
              `select setval(pg_get_serial_sequence('${table}','id'), greatest((select coalesce(max(id),0) from ${table}), 1), (select count(*) > 0 from ${table}))`,
            );
          }
          await client.query("commit");
        } catch (err) {
          await client.query("rollback");
          throw err;
        }
      }
    }
  } catch (err) {
    console.error("setup failed", err);
    return json({ ok: false, message: err instanceof Error ? err.message : "Setup failed.", report }, 500);
  } finally {
    client.release();
    await pool.end().catch(() => undefined);
  }

  // Push keys and the daily-notification key are created here, through the normal helpers.
  try {
    await getVapidKeys();
    report.push("Notification keys are ready.");
    const key = await db.selectFrom("appSettings").select("value").where("key", "=", "pushCronKey").executeTakeFirst();
    if (!key) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const value = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      await db.insertInto("appSettings").values({ key: "pushCronKey", value }).onConflict((oc) => oc.column("key").doNothing()).execute();
      report.push("Created the daily-notification key.");
    }
  } catch (err) {
    console.error("setup extras failed", err);
    report.push("Could not create the notification keys yet; they are created automatically on first use.");
  }
  return json({ ok: true, message: "Smith is set up. You can close this page and open Smith.", report });
}
