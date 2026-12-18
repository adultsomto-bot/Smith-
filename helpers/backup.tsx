// Database backups kept inside the database itself (last 4), plus a download for the owner.
import { sql } from "kysely";
import { db } from "./db";

const TABLES = ["users", "user_passwords", "app_settings", "chat_sync", "user_memories", "reply_feedback", "support_messages", "push_subscriptions", "page_watches", "login_devices", "app_events", "reminders", "study_progress", "timetables", "shared_chats", "user_data"];

export async function ensureBackupTable() {
  await sql`create table if not exists db_backups (
    id serial primary key,
    created_at timestamptz not null default now(),
    kind text not null default 'auto',
    bytes integer not null default 0,
    data jsonb not null
  )`.execute(db);
}

export async function makeBackup(kind: "auto" | "manual"): Promise<{ id: number; bytes: number; tables: Record<string, number>; offsite: string }> {
  await ensureBackupTable();
  const data: Record<string, unknown> = {};
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    try {
      const r = await sql<{ rows: unknown[] }>`select coalesce(jsonb_agg(t), '[]'::jsonb) as rows from ${sql.table(t)} t`.execute(db);
      const rows = (r.rows[0]?.rows ?? []) as unknown[];
      // Daily voice and rate counters are not worth keeping.
      data[t] = t === "app_settings" ? (rows as { key?: string }[]).filter((x) => !String(x.key ?? "").startsWith("tts:")) : rows;
      counts[t] = (data[t] as unknown[]).length;
    } catch (err) {
      console.error("backup table failed", t, err);
    }
  }
  const text = JSON.stringify({ app: "smith", at: new Date().toISOString(), tables: data });
  const ins = await sql<{ id: number }>`insert into db_backups (kind, bytes, data) values (${kind}, ${text.length}, ${text}::jsonb) returning id`.execute(db);
  await sql`delete from db_backups where id not in (select id from db_backups order by id desc limit 4)`.execute(db);
  let offsite = "";
  try {
    const { uploadOffsite } = await import("./offsiteBackup");
    const o = await uploadOffsite(text, kind);
    offsite = o.message;
    await sql`insert into app_settings (key, value) values ('offsite.last', ${JSON.stringify({ at: Date.now(), ...o })}) on conflict (key) do update set value = excluded.value`.execute(db);
  } catch (err) {
    console.error("off-site backup failed", err);
    offsite = "Off-site upload failed.";
  }
  return { id: ins.rows[0].id, bytes: text.length, tables: counts, offsite };
}

export async function listBackups(): Promise<{ id: number; createdAt: string; kind: string; bytes: number }[]> {
  await ensureBackupTable();
  const r = await sql<{ id: number; createdat: Date; kind: string; bytes: number }>`select id, created_at as createdat, kind, bytes from db_backups order by id desc`.execute(db);
  return r.rows.map((x) => ({ id: x.id, createdAt: new Date(x.createdat).toISOString(), kind: x.kind, bytes: x.bytes }));
}

/** Weekly (Sunday) automatic backup; harmless to call more often. */
export async function backupIfDue(): Promise<void> {
  await ensureBackupTable();
  const r = await sql<{ n: number }>`select count(*)::int as n from db_backups where created_at > now() - interval '6 days'`.execute(db);
  if ((r.rows[0]?.n ?? 0) === 0) await makeBackup("auto");
}
