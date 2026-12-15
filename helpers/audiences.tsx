// Who a notification campaign goes to. Each audience is a fixed condition on the users table.
import { sql } from "kysely";
import { ensureStudyTables } from "./studyReminders";

export type Audience = "all" | "new7" | "active7" | "inactive14" | "study" | "nostudy";

export const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: "all", label: "Everyone", hint: "Every phone with notifications on" },
  { id: "new7", label: "New this week", hint: "Joined in the last 7 days" },
  { id: "active7", label: "Active this week", hint: "Used Smith in the last 7 days" },
  { id: "inactive14", label: "Gone quiet", hint: "Not seen for 14 days or more" },
  { id: "study", label: "Study mode players", hint: "Have played at least one Study game" },
  { id: "nostudy", label: "Never tried Study mode", hint: "Haven't played Study mode yet" },
];
export const isAudience = (v: string): v is Audience => AUDIENCES.some((a) => a.id === v);

/** A condition on users, written with the given table alias (only fixed values like "u2" are ever passed). */
export async function audienceCondition(a: Audience, alias: string) {
  const u = sql.raw(alias);
  switch (a) {
    case "new7":
      return sql<boolean>`${u}.created_at >= now() - interval '7 days'`;
    case "active7":
      return sql<boolean>`${u}.last_seen_at >= now() - interval '7 days'`;
    case "inactive14":
      return sql<boolean>`(${u}.last_seen_at is null or ${u}.last_seen_at < now() - interval '14 days')`;
    case "study":
      await ensureStudyTables();
      return sql<boolean>`exists (select 1 from study_progress sp where sp.user_id = ${u}.id)`;
    case "nostudy":
      await ensureStudyTables();
      return sql<boolean>`not exists (select 1 from study_progress sp where sp.user_id = ${u}.id)`;
    default:
      return sql<boolean>`true`;
  }
}
