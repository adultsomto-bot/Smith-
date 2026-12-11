-- Smith database layout for Neon (Postgres). Safe to run more than once.
create extension if not exists pgcrypto;

do $$ begin create type user_role as enum ('user','admin'); exception when duplicate_object then null; end $$;
do $$ begin create type event_kind as enum ('open','message','signup','login'); exception when duplicate_object then null; end $$;

create table if not exists users (
  id serial primary key,
  email text not null unique,
  display_name text not null,
  avatar_url text,
  role user_role not null default 'user',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_seen_at timestamptz,
  last_login_at timestamptz,
  suspended_at timestamptz,
  open_count integer not null default 0,
  message_count integer not null default 0
);
create unique index if not exists users_email_lower_key on users (lower(email));
create index if not exists idx_users_email on users (email);

create table if not exists user_passwords (
  id serial primary key,
  user_id integer not null unique references users(id) on delete cascade,
  password_hash text not null,
  created_at timestamptz default now()
);

create table if not exists sessions (
  id text primary key,
  user_id integer not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  last_accessed timestamptz default now(),
  expires_at timestamptz not null
);
create index if not exists idx_sessions_user_id on sessions (user_id);
create index if not exists idx_sessions_expires_at on sessions (expires_at);

create table if not exists login_attempts (
  id serial primary key,
  email varchar(255) not null,
  attempted_at timestamp default current_timestamp,
  success boolean default false
);
create index if not exists login_attempts_email_fail_idx on login_attempts (lower(email::text), attempted_at desc) where (success = false);
create index if not exists login_attempts_cleanup_idx on login_attempts (attempted_at) where (attempted_at is not null);

create table if not exists password_reset_codes (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_codes_user_idx on password_reset_codes (user_id, created_at desc);

create table if not exists app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists chat_sync (
  user_id integer primary key references users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists app_events (
  id serial primary key,
  kind event_kind not null,
  user_id integer references users(id) on delete set null,
  device_id text,
  mode text,
  created_at timestamptz not null default now(),
  images smallint not null default 0,
  searched boolean not null default false,
  action text
);
create index if not exists app_events_created_idx on app_events (created_at);
create index if not exists app_events_kind_created_idx on app_events (kind, created_at);
create index if not exists app_events_device_kind_created_idx on app_events (device_id, kind, created_at);
create index if not exists app_events_user_kind_created_idx on app_events (user_id, kind, created_at);

create table if not exists ai_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  user_id integer references users(id) on delete set null,
  provider text not null,
  model text not null,
  task text not null,
  routing text not null default 'auto',
  ok boolean not null,
  status integer,
  error_kind text,
  latency_ms integer,
  fallback boolean not null default false
);
create index if not exists ai_events_created_idx on ai_events (created_at desc);
create index if not exists ai_events_provider_idx on ai_events (provider, created_at desc);
create index if not exists ai_events_usage_idx on ai_events (created_at, provider) where ((routing <> 'test') and (status is not null));

create table if not exists push_subscriptions (
  id serial primary key,
  identity text not null unique,
  subscription jsonb not null,
  user_id integer references users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  display_mode text not null default 'browser'
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

create table if not exists push_runs (
  day date not null,
  sent integer not null default 0,
  failed integer not null default 0,
  removed integer not null default 0,
  message_index integer,
  ran_at timestamptz not null default now(),
  slot integer not null default 0,
  primary key (day, slot)
);

create table if not exists reply_feedback (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  rating smallint not null check (rating = any (array[-1, 1])),
  reason text,
  mode text,
  created_at timestamptz not null default now()
);
create index if not exists reply_feedback_user_idx on reply_feedback (user_id, created_at);
create index if not exists reply_feedback_created_idx on reply_feedback (created_at);

create table if not exists support_messages (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  category text not null default 'idea',
  body text not null,
  status text not null default 'new',
  admin_reply text,
  replied_at timestamptz,
  reply_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists support_messages_status_idx on support_messages (status, created_at);
create index if not exists support_messages_user_idx on support_messages (user_id, created_at);

-- Added later (also created on demand by helpers/ensureSchema.tsx)
create table if not exists user_memories (
  user_id integer primary key references users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  removed jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists page_watches (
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
);
create index if not exists page_watches_user_idx on page_watches (user_id);
create table if not exists login_devices (
  user_id integer not null references users(id) on delete cascade,
  device_hash text not null,
  user_agent text,
  first_seen_at timestamptz not null default now(),
  primary key (user_id, device_hash)
);

alter table users add column if not exists daily_limit_override integer;
