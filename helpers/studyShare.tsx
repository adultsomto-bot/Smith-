// Study challenges: a quiz set shared by link so friends play the same questions and compare scores.
import { sql } from "kysely";
import { db } from "./db";
import type { BoardRow, SharedSet, WeeklyBoard } from "../endpoints/study/share_POST.schema";

let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists study_shares (
    code text primary key, owner_id integer not null references users(id) on delete cascade,
    title text not null, kind text not null default 'notes', questions jsonb not null,
    plays integer not null default 0, created_at timestamptz not null default now()
  )`.execute(db);
  await sql`create index if not exists study_shares_owner_idx on study_shares (owner_id)`.execute(db);
  await sql`create table if not exists study_share_scores (
    code text not null references study_shares(code) on delete cascade,
    user_id integer not null references users(id) on delete cascade,
    name text not null, correct integer not null, total integer not null, points integer not null, seconds integer not null,
    created_at timestamptz not null default now(), primary key (code, user_id)
  )`.execute(db);
  await sql`alter table study_share_scores add column if not exists played_at timestamptz not null default now()`.execute(db);
  ready = true;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
}
export const cleanCode = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16);
const firstName = (n: string) => (n.trim().split(/\s+/)[0] || "Student").slice(0, 20);

const MAX_SHARES_PER_USER = 20;

export async function createShare(userId: number, input: { title: string; kind: "notes" | "past"; questions: unknown[] }): Promise<{ code: string }> {
  await ensure();
  const count = await sql<{ n: number }>`select count(*)::int as n from study_shares where owner_id = ${userId}`.execute(db);
  if ((count.rows[0]?.n ?? 0) >= MAX_SHARES_PER_USER) throw new ShareError("You can share up to 20 sets. Stop sharing an old one first.");
  const json = JSON.stringify(input.questions);
  if (json.length > 250_000) throw new ShareError("That set is too big to share.");
  for (let i = 0; i < 4; i++) {
    const code = newCode();
    const r = await sql`insert into study_shares (code, owner_id, title, kind, questions) values (${code}, ${userId}, ${input.title.slice(0, 120)}, ${input.kind}, ${json}::jsonb) on conflict do nothing returning code`.execute(db);
    if (r.rows.length) return { code };
  }
  throw new ShareError("Couldn't make a link. Try again.");
}

export class ShareError extends Error {}

async function board(code: string, userId: number): Promise<BoardRow[]> {
  const r = await sql<{ name: string; user_id: number; correct: number; total: number; points: number; seconds: number }>`
    select name, user_id, correct, total, points, seconds from study_share_scores where code = ${code}
    order by points desc, seconds asc, created_at asc limit 25`.execute(db);
  return r.rows.map((x) => ({ name: x.name, percent: Math.round((x.correct / Math.max(1, x.total)) * 100), points: x.points, seconds: x.seconds, me: x.user_id === userId }));
}

export async function getShare(userId: number, code: string): Promise<SharedSet | null> {
  await ensure();
  const c = cleanCode(code);
  const r = await sql<{ code: string; owner_id: number; title: string; kind: "notes" | "past"; questions: SharedSet["questions"]; plays: number; owner: string | null }>`
    select s.code, s.owner_id, s.title, s.kind, s.questions, s.plays, u.display_name as owner
    from study_shares s left join users u on u.id = s.owner_id where s.code = ${c}`.execute(db);
  const s = r.rows[0];
  if (!s) return null;
  return { code: s.code, title: s.title, kind: s.kind, by: firstName(s.owner ?? ""), mine: s.owner_id === userId, plays: s.plays, questions: s.questions, board: await board(s.code, userId) };
}

export async function submitScore(userId: number, displayName: string, code: string, v: { correct: number; total: number; points: number; seconds: number }): Promise<SharedSet | null> {
  await ensure();
  const c = cleanCode(code);
  const s = await sql<{ n: number }>`select jsonb_array_length(questions)::int as n from study_shares where code = ${c}`.execute(db);
  const n = s.rows[0]?.n;
  if (!n) return null;
  // The score has to fit the set: right number of questions, no more correct than questions, points within what is possible.
  if (v.total !== n || v.correct > n || v.points > n * 400) throw new ShareError("That score doesn't fit this set.");
  const prev = await sql`select 1 from study_share_scores where code = ${c} and user_id = ${userId}`.execute(db);
  await sql`insert into study_share_scores (code, user_id, name, correct, total, points, seconds)
    values (${c}, ${userId}, ${firstName(displayName)}, ${v.correct}, ${v.total}, ${v.points}, ${v.seconds})
    on conflict (code, user_id) do update set
      correct = case when excluded.points > study_share_scores.points then excluded.correct else study_share_scores.correct end,
      seconds = case when excluded.points > study_share_scores.points then excluded.seconds else study_share_scores.seconds end,
      name = excluded.name,
      points = greatest(study_share_scores.points, excluded.points),
      played_at = now()`.execute(db);
  if (prev.rows.length === 0) await sql`update study_shares set plays = plays + 1 where code = ${c}`.execute(db);
  return getShare(userId, c);
}

/** Best scores added up across every challenge played this week (Monday to Sunday, Lagos time). */
export async function weeklyBoard(userId: number): Promise<WeeklyBoard> {
  await ensure();
  const start = sql`(date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')`;
  const top = await sql<{ user_id: number; name: string; points: number; games: number }>`
    select user_id, max(name) as name, sum(points)::int as points, count(*)::int as games
    from study_share_scores where played_at >= ${start} group by user_id order by points desc, games desc, min(played_at) asc limit 10`.execute(db);
  const mine = await sql<{ points: number; games: number; rank: number }>`
    with t as (select user_id, sum(points)::int as points, count(*)::int as games from study_share_scores where played_at >= ${start} group by user_id)
    select points, games, (select count(*)::int + 1 from t t2 where t2.points > t.points) as rank from t where user_id = ${userId}`.execute(db);
  const reset = await sql<{ at: Date }>`select ((date_trunc('week', now() at time zone 'Africa/Lagos') + interval '7 days') at time zone 'Africa/Lagos') as at`.execute(db);
  const m = mine.rows[0];
  return {
    board: top.rows.map((r) => ({ name: firstName(r.name), points: r.points, games: r.games, me: r.user_id === userId })),
    me: m ? { rank: m.rank, points: m.points, games: m.games } : null,
    resetsAt: new Date(reset.rows[0].at).getTime(),
  };
}

export async function removeShare(userId: number, code: string): Promise<void> {
  await ensure();
  await sql`delete from study_shares where code = ${cleanCode(code)} and owner_id = ${userId}`.execute(db);
}
