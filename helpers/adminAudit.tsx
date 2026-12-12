// A record of everything admins do, so the owner can see who changed what and when.
import { sql } from "kysely";
import { db } from "./db";

let ready = false;
export async function ensureAuditTable() {
  if (ready) return;
  await sql`create table if not exists admin_audit (
    id bigserial primary key,
    created_at timestamptz not null default now(),
    admin_id integer,
    admin_email text not null,
    action text not null,
    target text,
    detail text
  )`.execute(db);
  await sql`create index if not exists admin_audit_created_idx on admin_audit (created_at desc)`.execute(db);
  ready = true;
}

/** Never throws: a failed log must not block the admin action itself. */
export async function logAudit(admin: { id: number; email: string }, action: string, target?: string | null, detail?: string | null) {
  try {
    await ensureAuditTable();
    await sql`insert into admin_audit (admin_id, admin_email, action, target, detail)
      values (${admin.id}, ${admin.email}, ${action}, ${target ?? null}, ${detail ? detail.slice(0, 500) : null})`.execute(db);
    await sql`delete from admin_audit where created_at < now() - interval '180 days'`.execute(db);
  } catch (err) {
    console.error("audit log failed", err);
  }
}
