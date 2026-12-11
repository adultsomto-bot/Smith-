// Adds tables introduced after the first setup, so the live database upgrades itself the first time a feature
// needs it (no manual migration step). Every statement is idempotent and runs once per Worker instance.
import { sql } from "kysely";
import { db } from "./db";

let done: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!done) {
    done = (async () => {
      await sql`create table if not exists user_memories (
        user_id integer primary key references users(id) on delete cascade,
        items jsonb not null default '[]'::jsonb,
        removed jsonb not null default '[]'::jsonb,
        updated_at timestamptz not null default now()
      )`.execute(db);
      await sql`create table if not exists page_watches (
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
      )`.execute(db);
      await sql`alter table users add column if not exists daily_limit_override integer`.execute(db);
      await sql`create index if not exists page_watches_user_idx on page_watches (user_id)`.execute(db);
      await sql`create table if not exists login_devices (
        user_id integer not null references users(id) on delete cascade,
        device_hash text not null,
        user_agent text,
        first_seen_at timestamptz not null default now(),
        primary key (user_id, device_hash)
      )`.execute(db);
    })().catch((err) => {
      done = null;
      throw err;
    });
  }
  return done;
}
