// Which parts of Smith people open, counted once per person per day. Only the feature name and the account id are stored.
import { sql } from "kysely";
import { db } from "./db";

let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists feature_use (
    day date not null, feature text not null, user_id integer not null references users(id) on delete cascade,
    primary key (day, feature, user_id))`.execute(db);
  ready = true;
}

export const FEATURE_RE = /^[a-z0-9-]{2,24}$/;

export async function recordFeature(userId: number, feature: string) {
  if (!FEATURE_RE.test(feature)) return;
  await ensure();
  // A person only has a few real features a day; this stops someone filling the table with made-up names.
  const n = await sql<{ n: string }>`select count(*)::text as n from feature_use where user_id = ${userId} and day = (now() at time zone 'Africa/Lagos')::date`.execute(db);
  if (Number(n.rows[0]?.n ?? 0) >= 40) return;
  await sql`insert into feature_use (day, feature, user_id) values ((now() at time zone 'Africa/Lagos')::date, ${feature}, ${userId}) on conflict do nothing`.execute(db);
}

export type FeatureRow = { feature: string; people: number; days: number };
export async function featureUsage(days = 7): Promise<FeatureRow[]> {
  await ensure();
  const r = await sql<{ feature: string; people: string; uses: string }>`
    select feature, count(distinct user_id)::text as people, count(*)::text as uses
    from feature_use where day >= (now() at time zone 'Africa/Lagos')::date - ${days - 1}::int
    group by feature order by count(*) desc limit 30`.execute(db);
  return r.rows.map((x) => ({ feature: x.feature, people: Number(x.people), days: Number(x.uses) }));
}
