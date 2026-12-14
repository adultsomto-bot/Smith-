import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { getAppSettings } from "../helpers/appSettings";
import { makeStudySet, StudyError } from "../helpers/studyGen";
import { QUESTION_COUNT, schema } from "./study_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const DEFAULT_DAILY = 8;
let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists study_sessions (
    id serial primary key, user_id integer not null references users(id) on delete cascade, created_at timestamptz not null default now()
  )`.execute(db);
  await sql`create index if not exists study_sessions_user_day on study_sessions (user_id, created_at)`.execute(db);
  ready = true;
}

/** Study mode: reads the dropped PDFs and writes the question set. Each person gets a few sets a day (the owner can change it). */
export async function handle(request: Request) {
  let user;
  try {
    ({ user } = await getServerUserSession(request));
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    return json({ message: "Please sign in to use Study mode." }, 401);
  }
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success) return json({ message: "That upload could not be read. Try smaller PDFs." }, 400);
  const input = parsed.data;

  const settings = await getAppSettings();
  if (user.role !== "admin" && settings.maintenanceMode) return json({ message: settings.maintenanceMessage }, 503);
  if (user.role !== "admin" && !settings.studyModeEnabled) return json({ message: "Study mode is switched off right now." }, 403);

  await ensure();
  if (user.role !== "admin") {
    const cap = await sql<{ value: string }>`select value from app_settings where key = 'study.daily'`.execute(db);
    const limit = Number(cap.rows[0]?.value) || DEFAULT_DAILY;
    const used = await sql<{ n: number }>`
      select count(*)::int as n from study_sessions
      where user_id = ${user.id} and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')`.execute(db);
    if ((used.rows[0]?.n ?? 0) >= limit) return json({ message: `You have made ${limit} study sets today. Come back tomorrow, or practise the ones you already have.` }, 429);
  }

  try {
    const set = await makeStudySet(input.files, input.notes, input.focus, QUESTION_COUNT);
    await sql`insert into study_sessions (user_id) values (${user.id})`.execute(db);
    return json(set);
  } catch (err) {
    if (err instanceof StudyError) return json({ message: err.message }, 503);
    console.error("study endpoint error", err);
    return json({ message: "Something went wrong while making the questions. Please try again." }, 500);
  }
}
