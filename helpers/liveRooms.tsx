// Live quiz rooms. The server clock decides which question is on, so everyone sees the same thing at the same time.
// Phones simply ask "what is happening now?" every second or so.
import { sql } from "kysely";
import { db } from "./db";

export class RoomError extends Error {}

export type LiveQuestion = { q: string; options: string[]; answer: number; explanation: string; topic: string };
export type LiveState = {
  code: string;
  title: string;
  host: boolean;
  status: "lobby" | "countdown" | "question" | "reveal" | "done";
  total: number;
  index: number;
  secondsLeft: number;
  qsec: number;
  question?: { q: string; options: string[] };
  myChoice: number | null;
  answered: number;
  players: { name: string; points: number; me: boolean }[];
  playerCount: number;
  reveal?: { answer: number; explanation: string; myPoints: number; counts: number[] };
  myRank: number | null;
  myPoints: number;
};

const REVEAL_MS = 5000;
const LEAD_MS = 4000;
const MAX_PLAYERS = 60;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (x) => ALPHABET[x % ALPHABET.length]).join("");

let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists live_rooms (
    code text primary key, host_id integer not null, title text not null, questions jsonb not null,
    qsec integer not null default 20, started_at timestamptz, created_at timestamptz not null default now())`.execute(db);
  await sql`create table if not exists live_players (
    code text not null references live_rooms(code) on delete cascade, user_id integer not null, name text not null,
    joined_at timestamptz not null default now(), primary key (code, user_id))`.execute(db);
  await sql`create table if not exists live_answers (
    code text not null references live_rooms(code) on delete cascade, user_id integer not null, idx integer not null,
    choice integer not null, points integer not null, primary key (code, user_id, idx))`.execute(db);
  ready = true;
}

const cleanName = (n: string) => n.trim().replace(/\s+/g, " ").slice(0, 24) || "Player";

export async function createRoom(userId: number, name: string, title: string, questions: LiveQuestion[], qsec: number): Promise<string> {
  await ensure();
  if (questions.length < 3 || questions.length > 20) throw new RoomError("Pick a set with 3 to 20 questions.");
  if (![15, 20, 30].includes(qsec)) qsec = 20;
  await sql`delete from live_rooms where created_at < now() - interval '6 hours'`.execute(db);
  const mine = await sql<{ n: string }>`select count(*)::text as n from live_rooms where host_id = ${userId}`.execute(db);
  if (Number(mine.rows[0]?.n ?? 0) >= 5) throw new RoomError("You already have 5 open rooms. Wait a few hours or use one of them.");
  const json = JSON.stringify(questions);
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const r = await sql`insert into live_rooms (code, host_id, title, questions, qsec) values (${code}, ${userId}, ${title.slice(0, 120)}, ${json}::jsonb, ${qsec}) on conflict do nothing returning code`.execute(db);
    if (r.rows.length) {
      await sql`insert into live_players (code, user_id, name) values (${code}, ${userId}, ${cleanName(name)}) on conflict do nothing`.execute(db);
      return code;
    }
  }
  throw new RoomError("Couldn't make a room. Try again.");
}

export type RoomRow = { host_id: number; title: string; questions: LiveQuestion[]; qsec: number; started: boolean; elapsed_ms: number | null };
async function getRoom(code: string): Promise<RoomRow> {
  const r = await sql<RoomRow>`select host_id, title, questions, qsec, started_at is not null as started,
    case when started_at is null then null else (extract(epoch from (now() - started_at)) * 1000)::float8 end as elapsed_ms
    from live_rooms where code = ${code}`.execute(db);
  if (!r.rows[0]) throw new RoomError("That room doesn't exist or has ended.");
  return r.rows[0];
}

/** Where the room is right now, from the server clock. */
export function clock(room: RoomRow) {
  const n = room.questions.length;
  if (!room.started || room.elapsed_ms == null) return { status: "lobby" as const, index: 0, left: 0 };
  const e = Number(room.elapsed_ms) - 0; // ms since the scheduled start (negative while counting down)
  if (e < 0) return { status: "countdown" as const, index: 0, left: Math.ceil(-e / 1000) };
  const slot = room.qsec * 1000 + REVEAL_MS;
  const index = Math.floor(e / slot);
  if (index >= n) return { status: "done" as const, index: n, left: 0 };
  const inSlot = e - index * slot;
  return inSlot < room.qsec * 1000
    ? { status: "question" as const, index, left: Math.ceil((room.qsec * 1000 - inSlot) / 1000) }
    : { status: "reveal" as const, index, left: Math.ceil((slot - inSlot) / 1000) };
}

export async function joinRoom(userId: number, name: string, code: string) {
  await ensure();
  const room = await getRoom(code);
  const c = clock(room);
  if (c.status !== "lobby" && c.status !== "countdown" && !(await isPlayer(code, userId))) throw new RoomError("That quiz has already started.");
  const n = await sql<{ n: string }>`select count(*)::text as n from live_players where code = ${code}`.execute(db);
  if (Number(n.rows[0].n) >= MAX_PLAYERS && !(await isPlayer(code, userId))) throw new RoomError("That room is full.");
  await sql`insert into live_players (code, user_id, name) values (${code}, ${userId}, ${cleanName(name)}) on conflict (code, user_id) do update set name = excluded.name`.execute(db);
}

async function isPlayer(code: string, userId: number) {
  const r = await sql`select 1 from live_players where code = ${code} and user_id = ${userId}`.execute(db);
  return r.rows.length > 0;
}

export async function startRoom(userId: number, code: string) {
  await ensure();
  const room = await getRoom(code);
  if (room.host_id !== userId) throw new RoomError("Only the host can start the quiz.");
  if (room.started) return;
  await sql`update live_rooms set started_at = now() + make_interval(secs => ${LEAD_MS / 1000}) where code = ${code} and started_at is null`.execute(db);
}

export async function answer(userId: number, code: string, idx: number, choice: number) {
  await ensure();
  const room = await getRoom(code);
  const c = clock(room);
  if (c.status !== "question" || c.index !== idx) throw new RoomError("Too late for that question.");
  if (!(await isPlayer(code, userId))) throw new RoomError("You're not in this room.");
  const correct = room.questions[idx].answer === choice;
  const points = correct ? 500 + Math.round((500 * c.left) / room.qsec) : 0;
  await sql`insert into live_answers (code, user_id, idx, choice, points) values (${code}, ${userId}, ${idx}, ${choice}, ${points}) on conflict do nothing`.execute(db);
}

export async function roomState(userId: number, code: string): Promise<LiveState> {
  await ensure();
  const room = await getRoom(code);
  const c = clock(room);
  if (!(await isPlayer(code, userId))) throw new RoomError("You're not in this room.");

  const rows = await sql<{ user_id: number; name: string; points: string }>`
    select p.user_id, p.name, coalesce(sum(a.points), 0)::text as points
    from live_players p left join live_answers a on a.code = p.code and a.user_id = p.user_id
    where p.code = ${code} group by p.user_id, p.name, p.joined_at order by coalesce(sum(a.points), 0) desc, p.joined_at asc`.execute(db);
  const ranked = rows.rows.map((r) => ({ id: r.user_id, name: r.name, points: Number(r.points) }));
  const myIdx = ranked.findIndex((r) => r.id === userId);

  const state: LiveState = {
    code,
    title: room.title,
    host: room.host_id === userId,
    status: c.status,
    total: room.questions.length,
    index: c.index,
    secondsLeft: c.left,
    qsec: room.qsec,
    myChoice: null,
    answered: 0,
    players: ranked.slice(0, c.status === "done" ? 20 : c.status === "lobby" ? 60 : 8).map((r) => ({ name: r.name, points: r.points, me: r.id === userId })),
    playerCount: ranked.length,
    myRank: myIdx >= 0 ? myIdx + 1 : null,
    myPoints: myIdx >= 0 ? ranked[myIdx].points : 0,
  };

  if (c.status === "question" || c.status === "reveal") {
    const q = room.questions[c.index];
    const ans = await sql<{ user_id: number; choice: number; points: number }>`select user_id, choice, points from live_answers where code = ${code} and idx = ${c.index}`.execute(db);
    state.answered = ans.rows.length;
    const mine = ans.rows.find((a) => a.user_id === userId);
    state.myChoice = mine ? mine.choice : null;
    state.question = { q: q.q, options: q.options };
    if (c.status === "reveal") {
      const counts = [0, 0, 0, 0];
      for (const a of ans.rows) counts[a.choice] = (counts[a.choice] ?? 0) + 1;
      state.reveal = { answer: q.answer, explanation: q.explanation, myPoints: mine?.points ?? 0, counts };
    }
  }
  return state;
}
