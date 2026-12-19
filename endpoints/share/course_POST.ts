import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { cleanCourses } from "../../helpers/courses";
import { schema } from "./course_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => ALPHABET[x % ALPHABET.length]).join("");
let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists shared_courses (
    code text primary key, owner_id integer not null references users(id) on delete cascade,
    title text not null, data jsonb not null, views integer not null default 0, created_at timestamptz not null default now())`.execute(db);
  ready = true;
}

// Sharing sends the lessons only. Scores, progress and the owner's name are never included.
export async function handle(request: Request) {
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const input = parsed.data;
    await ensure();
    if (input.op === "get") {
      const code = input.code.toLowerCase();
      if (!/^[a-z2-9]{10}$/.test(code)) return json({ message: "This link doesn't exist any more." }, 404);
      const r = await sql<{ data: unknown }>`update shared_courses set views = views + 1 where code = ${code} returning data`.execute(db);
      const course = cleanCourses([r.rows[0]?.data])[0];
      return course ? json({ code, course }) : json({ message: "This link doesn't exist any more." }, 404);
    }
    let userId: number;
    try { userId = (await getServerUserSession(request)).user.id; } catch { return json({ message: "Please sign in first." }, 401); }
    const c = cleanCourses([input.course])[0];
    if (!c) return json({ message: "That course has no lessons yet." }, 400);
    const clean = {
      ...c, examBest: undefined,
      // Pictures are left out on purpose: their web addresses could point anywhere, and the friend's Smith can fetch its own.
      lessons: c.lessons.map((l) => ({ ...l, figs: undefined, done: false, best: undefined, seen: undefined, missed: undefined })),
    };
    const data = JSON.stringify(clean);
    if (data.length > 600_000) return json({ message: "This course is too big to share as a link." }, 400);
    const n = await sql<{ n: string }>`select count(*)::text as n from shared_courses where owner_id = ${userId}`.execute(db);
    if (Number(n.rows[0]?.n ?? 0) >= 20) return json({ message: "You already have 20 shared courses." }, 400);
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      const r = await sql`insert into shared_courses (code, owner_id, title, data) values (${code}, ${userId}, ${clean.title.slice(0, 120)}, ${data}::jsonb) on conflict do nothing returning code`.execute(db);
      if (r.rows.length) return json({ code });
    }
    return json({ message: "Couldn't make a link. Try again." }, 500);
  } catch (err) {
    console.error("course share failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
