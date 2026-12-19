import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { schema, type ClassPost, type ClassRow, type ClassView } from "./class_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
class Plain extends Error {}
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => ALPHABET[x % ALPHABET.length]).join("");
let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists class_groups (code text primary key, name text not null, owner_id integer not null references users(id) on delete cascade, created_at timestamptz not null default now())`.execute(db);
  await sql`create table if not exists class_members (code text not null references class_groups(code) on delete cascade, user_id integer not null references users(id) on delete cascade, joined_at timestamptz not null default now(), primary key (code, user_id))`.execute(db);
  await sql`create table if not exists class_posts (id serial primary key, code text not null references class_groups(code) on delete cascade, user_id integer references users(id) on delete set null, kind text not null, body text not null, due text, created_at timestamptz not null default now())`.execute(db);
  await sql`create index if not exists class_posts_code_idx on class_posts (code, created_at desc)`.execute(db);
  ready = true;
}
const firstName = (n: string | null) => (n ?? "").trim().split(/\s+/)[0]?.slice(0, 20) || "Student";

// A class board: people join with a short code and share deadlines, notes and questions. Only first names are shown.
export async function handle(request: Request) {
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const input = parsed.data;
    let userId: number;
    try { userId = (await getServerUserSession(request)).user.id; } catch { return json({ message: "Please sign in first." }, 401); }
    await ensure();
    const isMember = async (code: string) => (await sql`select 1 from class_members where code = ${code} and user_id = ${userId}`.execute(db)).rows.length > 0;

    if (input.op === "mine") {
      const r = await sql<{ code: string; name: string; owner_id: number; members: number }>`
        select g.code, g.name, g.owner_id, (select count(*)::int from class_members m2 where m2.code = g.code) as members
        from class_groups g join class_members m on m.code = g.code where m.user_id = ${userId} order by g.created_at desc`.execute(db);
      return json({ items: r.rows.map((x): ClassRow => ({ code: x.code, name: x.name, mine: x.owner_id === userId, members: x.members })) });
    }
    if (input.op === "create") {
      const n = await sql<{ n: number }>`select count(*)::int as n from class_members where user_id = ${userId}`.execute(db);
      if ((n.rows[0]?.n ?? 0) >= 10) throw new Plain("You are already in 10 classes. Leave one first.");
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        const r = await sql`insert into class_groups (code, name, owner_id) values (${code}, ${input.name.trim()}, ${userId}) on conflict do nothing returning code`.execute(db);
        if (r.rows.length) {
          await sql`insert into class_members (code, user_id) values (${code}, ${userId})`.execute(db);
          return json({ code });
        }
      }
      throw new Plain("Couldn't make a class. Try again.");
    }
    const code = input.code.trim().toUpperCase();
    if (input.op === "join") {
      const g = await sql`select 1 from class_groups where code = ${code}`.execute(db);
      if (!g.rows.length) throw new Plain("No class has that code. Check it and try again.");
      const c = await sql<{ n: number }>`select count(*)::int as n from class_members where code = ${code}`.execute(db);
      if ((c.rows[0]?.n ?? 0) >= 150 && !(await isMember(code))) throw new Plain("That class is full (150 people).");
      const mine = await sql<{ n: number }>`select count(*)::int as n from class_members where user_id = ${userId}`.execute(db);
      if ((mine.rows[0]?.n ?? 0) >= 10 && !(await isMember(code))) throw new Plain("You are already in 10 classes. Leave one first.");
      await sql`insert into class_members (code, user_id) values (${code}, ${userId}) on conflict do nothing`.execute(db);
      return json({ code });
    }
    if (!(await isMember(code))) throw new Plain("You are not in this class.");
    if (input.op === "leave") {
      await sql`delete from class_members where code = ${code} and user_id = ${userId}`.execute(db);
      return json({ ok: true });
    }
    if (input.op === "post") {
      const recent = await sql<{ n: number }>`select count(*)::int as n from class_posts where user_id = ${userId} and created_at > now() - interval '1 hour'`.execute(db);
      if ((recent.rows[0]?.n ?? 0) >= 20) throw new Plain("Slow down a little. Try again in a few minutes.");
      const due = input.kind === "deadline" && input.due && /^\d{4}-\d{2}-\d{2}$/.test(input.due) ? input.due : null;
      await sql`insert into class_posts (code, user_id, kind, body, due) values (${code}, ${userId}, ${input.kind}, ${input.text.trim()}, ${due})`.execute(db);
      await sql`delete from class_posts where code = ${code} and id not in (select id from class_posts where code = ${code} order by created_at desc limit 200)`.execute(db);
      return json({ ok: true });
    }
    if (input.op === "unpost") {
      const g = await sql<{ owner_id: number }>`select owner_id from class_groups where code = ${code}`.execute(db);
      const owner = g.rows[0]?.owner_id === userId;
      await sql`delete from class_posts where id = ${input.id} and code = ${code} and (user_id = ${userId} or ${owner})`.execute(db);
      return json({ ok: true });
    }
    // open
    const g = await sql<{ name: string; owner_id: number }>`select name, owner_id from class_groups where code = ${code}`.execute(db);
    const mem = await sql<{ name: string | null }>`select u.display_name as name from class_members m join users u on u.id = m.user_id where m.code = ${code} order by m.joined_at limit 150`.execute(db);
    const posts = await sql<{ id: number; kind: ClassPost["kind"]; body: string; due: string | null; created_at: string; user_id: number | null; name: string | null }>`
      select p.id, p.kind, p.body, p.due, p.created_at, p.user_id, u.display_name as name from class_posts p left join users u on u.id = p.user_id
      where p.code = ${code} order by p.created_at desc limit 100`.execute(db);
    const view: ClassView = {
      code, name: g.rows[0]?.name ?? "Class", owner: g.rows[0]?.owner_id === userId,
      members: mem.rows.map((m) => firstName(m.name)),
      posts: posts.rows.map((p) => ({ id: p.id, kind: p.kind, text: p.body, due: p.due, by: firstName(p.name), mine: p.user_id === userId, at: new Date(p.created_at).toISOString() })),
    };
    return json(view);
  } catch (err) {
    if (err instanceof Plain) return json({ message: err.message }, 400);
    console.error("class failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
