// Adds tables introduced after the first setup, so the live database upgrades itself the first time a feature
// needs it (no manual migration step). Every statement is idempotent and a failure never stops the caller.
import { sql } from "kysely";
import { db } from "./db";

let ready = false;

const STATEMENTS = [
  `create table if not exists user_memories (
    user_id integer primary key references users(id) on delete cascade,
    items jsonb not null default '[]'::jsonb,
    removed jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists page_watches (
    id serial primary key,
    user_id integer not null references users(id) on delete cascade,
    url text not null,
    label text not null default '',
    watch_for text not null default '',
    last_hash text,
    last_summary text,
    last_checked_at timestamptz,
    last_changed_at timestamptz,
    fail_count integer not null default 0,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists page_watches_user_idx on page_watches (user_id)`,
  `create table if not exists login_devices (
    user_id integer not null references users(id) on delete cascade,
    device_hash text not null,
    user_agent text,
    first_seen_at timestamptz not null default now(),
    primary key (user_id, device_hash)
  )`,
  `create table if not exists reminders (
    id serial primary key,
    user_id integer not null references users(id) on delete cascade,
    text text not null,
    due_at timestamptz not null,
    sent_at timestamptz,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists reminders_due_idx on reminders (due_at) where sent_at is null`,
  `alter table users add column if not exists daily_limit_override integer`,
  `alter table reply_feedback add column if not exists provider text`,
  `alter table reply_feedback add column if not exists model text`,
];

/**
 * Never throws and is never shared between requests (a Worker request must not wait on another request's work).
 * Two requests may run it at once; every statement is safe to repeat, so a lost race is just logged.
 */
export async function ensureSchema(): Promise<void> {
  if (ready) return;
  // One cheap look first: once everything exists, no table is locked or altered on later requests.
  try {
    const r = await sql<{ ok: boolean }>`select (
      to_regclass('public.user_memories') is not null
      and to_regclass('public.page_watches') is not null
      and to_regclass('public.login_devices') is not null
      and to_regclass('public.reminders') is not null
      and exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'daily_limit_override')
      and exists (select 1 from information_schema.columns where table_name = 'reply_feedback' and column_name = 'model')
    ) as ok`.execute(db);
    if (r.rows[0]?.ok) {
      ready = true;
      return;
    }
  } catch (err) {
    console.error("schema check failed", err);
  }
  let allOk = true;
  for (const text of STATEMENTS) {
    try {
      await sql.raw(text).execute(db);
    } catch (err) {
      allOk = false;
      console.error("schema upgrade step failed", text.slice(0, 60), err);
    }
  }
  if (allOk) ready = true;
}
