import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { getAppSettings } from "../helpers/appSettings";
import { ClassError } from "../helpers/masterclass";
import { coach } from "../helpers/writingCoach";
import { schema } from "./write_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const DAILY = 25;
let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists masterclass_calls (id serial primary key, user_id integer not null references users(id) on delete cascade, created_at timestamptz not null default now())`.execute(db);
  await sql`alter table masterclass_calls add column if not exists kind text not null default 'teach'`.execute(db);
  ready = true;
}

export async function handle(request: Request) {
  let user;
  try {
    ({ user } = await getServerUserSession(request));
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    return json({ message: "Please sign in to use the writing coach." }, 401);
  }
  let raw: unknown;
  try { raw = superjson.parse(await request.text()); } catch { return json({ message: "That request wasn't valid." }, 400); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "That request wasn't valid." }, 400);
  const settings = await getAppSettings();
  if (user.role !== "admin" && settings.maintenanceMode) return json({ message: settings.maintenanceMessage }, 503);
  await ensure();
  if (user.role !== "admin") {
    const used = await sql<{ n: number }>`
      select count(*)::int as n from masterclass_calls
      where user_id = ${user.id} and kind = 'write' and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')`.execute(db);
    if ((used.rows[0]?.n ?? 0) >= DAILY) return json({ message: `You've used today's ${DAILY} writing checks. Come back tomorrow.` }, 429);
  }
  try {
    const markdown = await coach(parsed.data.mode, parsed.data.text, parsed.data.brief, parsed.data.level);
    await sql`insert into masterclass_calls (user_id, kind) values (${user.id}, 'write')`.execute(db);
    return json({ markdown });
  } catch (err) {
    if (err instanceof ClassError) return json({ message: err.message }, 503);
    console.error("write error", err);
    return json({ message: "Something went wrong. Please try again." }, 500);
  }
}
