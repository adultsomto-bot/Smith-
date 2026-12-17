import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { getAppSettings } from "../helpers/appSettings";
import { ClassError, makeLesson, makeOutline } from "../helpers/masterclass";
import { schema } from "./masterclass_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const DAILY = 40; // lessons and outlines per person per day, to keep the free AI quota fair
let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists masterclass_calls (id serial primary key, user_id integer not null references users(id) on delete cascade, created_at timestamptz not null default now())`.execute(db);
  await sql`alter table masterclass_calls add column if not exists kind text not null default 'teach'`.execute(db);
  await sql`create index if not exists masterclass_calls_user_day on masterclass_calls (user_id, created_at)`.execute(db);
  ready = true;
}

export async function handle(request: Request) {
  let user;
  try {
    ({ user } = await getServerUserSession(request));
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    return json({ message: "Please sign in to use Teach Me." }, 401);
  }
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "That request wasn't valid." }, 400);
  const input = parsed.data;

  const settings = await getAppSettings();
  if (user.role !== "admin" && settings.maintenanceMode) return json({ message: settings.maintenanceMessage }, 503);

  await ensure();
  if (user.role !== "admin") {
    const used = await sql<{ n: number }>`
      select count(*)::int as n from masterclass_calls
      where user_id = ${user.id} and kind = 'teach' and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')`.execute(db);
    if ((used.rows[0]?.n ?? 0) >= DAILY) return json({ message: `You've used today's ${DAILY} Teach Me lessons. Re-read the ones you saved, or come back tomorrow.` }, 429);
  }

  try {
    const result = input.op === "outline"
      ? await makeOutline(input.topic, input.level, input.language, input.depth)
      : await makeLesson(input.topic, input.level, input.language, input.outline, Math.min(input.index, input.outline.length - 1));
    await sql`insert into masterclass_calls (user_id) values (${user.id})`.execute(db);
    return json(result);
  } catch (err) {
    if (err instanceof ClassError) return json({ message: err.message }, 503);
    console.error("masterclass error", err);
    return json({ message: "Something went wrong. Please try again." }, 500);
  }
}
