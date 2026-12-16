import { isHelper } from "../helpers/helperAccess";
import { logAudit } from "../helpers/adminAudit";
import { weakPasswordReason } from "../helpers/accountGuard";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { ensureSchema } from "../helpers/ensureSchema";
import { startOfDayUtc } from "../helpers/usageTracking";
import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { generatePasswordHash } from "../helpers/generatePasswordHash";
import { getAppSettings, saveAppSettings } from "../helpers/appSettings";
import {
  schema,
  type AdminActivity,
  type AdminDay,
  type AdminFeedback,
  type AdminInboxResult,
  type AdminStats,
  type AdminUserRow,
  type AdminUsersResult,
} from "./admin_POST.schema";

const PAGE_SIZE = 20;
const DAY_MS = 86_400_000;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Start (as an instant) of the admin's local day, `back` days ago. */
function makeDayStart(offsetMinutes: number) {
  const localMidnight = Math.floor((Date.now() + offsetMinutes * 60_000) / DAY_MS) * DAY_MS - offsetMinutes * 60_000;
  return (back: number) => new Date(localMidnight - back * DAY_MS);
}

function ymd(date: Date, offsetMinutes: number): string {
  return new Date(date.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

async function stats(offset: number): Promise<AdminStats> {
  const dayStart = makeDayStart(offset);
  const today = dayStart(0);
  const d7 = dayStart(6);
  const d14 = dayStart(13);
  const d30 = dayStart(29);

  const [userRow, eventRow, dailyRows, hourRows, modeRows, topRows, visitRows, signupRows, featureRow, actionRows, fbRow, inboxRow] = await Promise.all([
    sql<{
      users: number; admins: number; suspended: number; newtoday: number; new7: number; new30: number;
    }>`select count(*)::int as users,
         count(*) filter (where role = 'admin')::int as admins,
         count(*) filter (where suspended_at is not null)::int as suspended,
         count(*) filter (where created_at >= ${today})::int as newtoday,
         count(*) filter (where created_at >= ${d7})::int as new7,
         count(*) filter (where created_at >= ${d30})::int as new30
       from users`.execute(db),
    sql<{
      opens: number; openstoday: number; visitors: number; visitorstoday: number; messages: number;
      messagestoday: number; messages7: number; dau: number; wau: number; mau: number; loginstoday: number;
    }>`select
         count(*) filter (where kind = 'open')::int as opens,
         count(*) filter (where kind = 'open' and created_at >= ${today})::int as openstoday,
         count(distinct device_id) filter (where kind = 'open')::int as visitors,
         count(distinct device_id) filter (where kind = 'open' and created_at >= ${today})::int as visitorstoday,
         count(*) filter (where kind = 'message')::int as messages,
         count(*) filter (where kind = 'message' and created_at >= ${today})::int as messagestoday,
         count(*) filter (where kind = 'message' and created_at >= ${d7})::int as messages7,
         count(distinct user_id) filter (where user_id is not null and created_at >= ${today})::int as dau,
         count(distinct user_id) filter (where user_id is not null and created_at >= ${d7})::int as wau,
         count(distinct user_id) filter (where user_id is not null and created_at >= ${d30})::int as mau,
         count(*) filter (where kind = 'login' and created_at >= ${today})::int as loginstoday
       from app_events`.execute(db),
    sql<{ day: string; opens: number; visitors: number; signups: number; messages: number; active: number }>`
       select to_char((created_at at time zone 'UTC') + make_interval(mins => ${offset}::int), 'YYYY-MM-DD') as day,
         count(*) filter (where kind = 'open')::int as opens,
         count(distinct device_id) filter (where kind = 'open')::int as visitors,
         count(*) filter (where kind = 'signup')::int as signups,
         count(*) filter (where kind = 'message')::int as messages,
         count(distinct user_id) filter (where user_id is not null)::int as active
       from app_events where created_at >= ${d14} group by 1 order by 1`.execute(db),
    sql<{ hour: number; n: number }>`
       select extract(hour from ((created_at at time zone 'UTC') + make_interval(mins => ${offset}::int)))::int as hour,
         count(*)::int as n
       from app_events where kind = 'open' and created_at >= ${d30} group by 1`.execute(db),
    sql<{ mode: string; n: number }>`
       select coalesce(mode, 'unknown') as mode, count(*)::int as n
       from app_events where kind = 'message' group by 1 order by n desc`.execute(db),
    sql<{ id: number; name: string; email: string; messages: number; lastseen: Date | null }>`
       select id, display_name as name, email, message_count as messages, last_seen_at as lastseen
       from users where message_count > 0 order by message_count desc, id limit 6`.execute(db),
    sql<{ at: Date; userid: number | null; name: string | null; email: string | null }>`
       select e.created_at as at, e.user_id as userid, u.display_name as name, u.email as email
       from app_events e left join users u on u.id = e.user_id
       where e.kind = 'open' order by e.created_at desc limit 30`.execute(db),
    sql<{ id: number; name: string; email: string; createdat: Date }>`
       select id, display_name as name, email, created_at as createdat
       from users order by created_at desc, id desc limit 6`.execute(db),
    sql<{ messages30: number; images30: number; search30: number }>`
       select count(*)::int as messages30,
         count(*) filter (where images > 0)::int as images30,
         count(*) filter (where searched)::int as search30
       from app_events where kind = 'message' and created_at >= ${d30}`.execute(db),
    sql<{ action: string; n: number }>`
       select action, count(*)::int as n from app_events
       where kind = 'message' and action is not null and created_at >= ${d30}
       group by 1 order by n desc`.execute(db),
    sql<{ up: number; down: number }>`
       select count(*) filter (where rating = 1)::int as up,
         count(*) filter (where rating = -1)::int as down
       from reply_feedback where created_at >= ${d30}`.execute(db),
    sql<{ n: number }>`select count(*)::int as n from support_messages where status = 'new'`.execute(db),
  ]);

  const u = userRow.rows[0];
  const e = eventRow.rows[0];

  const byDay = new Map(dailyRows.rows.map((r) => [r.day, r]));
  const daily: AdminDay[] = [];
  for (let back = 13; back >= 0; back--) {
    const key = ymd(dayStart(back), offset);
    const r = byDay.get(key);
    daily.push({
      day: key,
      opens: r?.opens ?? 0,
      visitors: r?.visitors ?? 0,
      signups: r?.signups ?? 0,
      messages: r?.messages ?? 0,
      active: r?.active ?? 0,
    });
  }

  const hours = new Array<number>(24).fill(0);
  for (const r of hourRows.rows) if (r.hour >= 0 && r.hour < 24) hours[r.hour] = r.n;

  return {
    totals: {
      users: u.users,
      admins: u.admins,
      suspended: u.suspended,
      newToday: u.newtoday,
      new7: u.new7,
      new30: u.new30,
      opens: e.opens,
      opensToday: e.openstoday,
      visitors: e.visitors,
      visitorsToday: e.visitorstoday,
      messages: e.messages,
      messagesToday: e.messagestoday,
      messages7: e.messages7,
      dau: e.dau,
      wau: e.wau,
      mau: e.mau,
      loginsToday: e.loginstoday,
    },
    daily,
    hours,
    modes: modeRows.rows.map((r) => ({ mode: r.mode, count: r.n })),
    topUsers: topRows.rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      messages: r.messages,
      lastSeenAt: r.lastseen,
    })),
    recentVisits: visitRows.rows.map((r) => ({ at: r.at, userId: r.userid, name: r.name, email: r.email })),
    recentSignups: signupRows.rows.map((r) => ({ id: r.id, name: r.name, email: r.email, createdAt: r.createdat })),
    features: {
      messages30: featureRow.rows[0]?.messages30 ?? 0,
      imageMessages30: featureRow.rows[0]?.images30 ?? 0,
      searchMessages30: featureRow.rows[0]?.search30 ?? 0,
      actions30: actionRows.rows.map((r) => ({ action: r.action, count: r.n })),
      up30: fbRow.rows[0]?.up ?? 0,
      down30: fbRow.rows[0]?.down ?? 0,
    },
    inboxNew: inboxRow.rows[0]?.n ?? 0,
    generatedAt: new Date(),
  };
}

async function feedback(offset: number): Promise<AdminFeedback> {
  const dayStart = makeDayStart(offset);
  const d14 = dayStart(13);
  const d90 = new Date(Date.now() - 90 * DAY_MS);

  const [totalRow, reasonRows, modeRows, dailyRows, recentRows, modelRows] = await Promise.all([
    sql<{ up: number; down: number }>`
      select count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
      from reply_feedback where created_at >= ${d90}`.execute(db),
    sql<{ reason: string; n: number }>`
      select coalesce(reason, 'none') as reason, count(*)::int as n from reply_feedback
      where rating = -1 and created_at >= ${d90} group by 1 order by n desc`.execute(db),
    sql<{ mode: string; up: number; down: number }>`
      select coalesce(mode, 'unknown') as mode,
        count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
      from reply_feedback where created_at >= ${d90} group by 1 order by count(*) desc`.execute(db),
    sql<{ day: string; up: number; down: number }>`
      select to_char((created_at at time zone 'UTC') + make_interval(mins => ${offset}::int), 'YYYY-MM-DD') as day,
        count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
      from reply_feedback where created_at >= ${d14} group by 1 order by 1`.execute(db),
    sql<{ at: Date; rating: number; reason: string | null; mode: string | null; name: string | null; email: string | null }>`
      select f.created_at as at, f.rating as rating, f.reason as reason, f.mode as mode,
        u.display_name as name, u.email as email
      from reply_feedback f left join users u on u.id = f.user_id
      order by f.created_at desc, f.id desc limit 30`.execute(db),
    sql<{ provider: string; model: string; up: number; down: number }>`
      select provider, model,
        count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
      from reply_feedback where created_at >= ${d90} and provider is not null
      group by 1, 2 order by count(*) desc limit 20`.execute(db).catch(() => ({ rows: [] as { provider: string; model: string; up: number; down: number }[] })),
  ]);

  const up = totalRow.rows[0]?.up ?? 0;
  const down = totalRow.rows[0]?.down ?? 0;
  const byDay = new Map(dailyRows.rows.map((r) => [r.day, r]));
  const daily: AdminFeedback["daily"] = [];
  for (let back = 13; back >= 0; back--) {
    const key = ymd(dayStart(back), offset);
    daily.push({ day: key, up: byDay.get(key)?.up ?? 0, down: byDay.get(key)?.down ?? 0 });
  }

  return {
    up,
    down,
    satisfaction: up + down > 0 ? Math.round((up / (up + down)) * 100) : null,
    byReason: reasonRows.rows.map((r) => ({ reason: r.reason, count: r.n })),
    byMode: modeRows.rows.map((r) => ({ mode: r.mode, up: r.up, down: r.down })),
    byModel: modelRows.rows.map((r) => ({ provider: r.provider, model: r.model, up: r.up, down: r.down })),
    daily,
    recent: recentRows.rows.map((r) => ({
      at: r.at,
      rating: r.rating === 1 ? 1 : -1,
      reason: r.reason,
      mode: r.mode,
      name: r.name,
      email: r.email,
    })),
  };
}

async function inbox(filter: "all" | "new" | "resolved", page: number): Promise<AdminInboxResult> {
  const where =
    filter === "new" ? sql`where m.status = 'new'` : filter === "resolved" ? sql`where m.status = 'resolved'` : sql``;
  const [countRow, rows] = await Promise.all([
    sql<{ total: number; fresh: number; resolved: number }>`
      select count(*)::int as total,
        count(*) filter (where status = 'new')::int as fresh,
        count(*) filter (where status = 'resolved')::int as resolved
      from support_messages`.execute(db),
    sql<{
      id: number; userid: number; name: string | null; email: string | null; category: string; body: string;
      status: string; createdat: Date; adminreply: string | null; repliedat: Date | null;
    }>`select m.id as id, m.user_id as userid, u.display_name as name, u.email as email, m.category as category,
         m.body as body, m.status as status, m.created_at as createdat, m.admin_reply as adminreply, m.replied_at as repliedat
       from support_messages m left join users u on u.id = m.user_id
       ${where}
       order by (m.status = 'new') desc, m.created_at desc, m.id desc
       limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`.execute(db),
  ]);
  const c = countRow.rows[0] ?? { total: 0, fresh: 0, resolved: 0 };
  return {
    items: rows.rows.map((r) => ({
      id: r.id,
      userId: r.userid,
      name: r.name ?? "Deleted user",
      email: r.email ?? "",
      category: r.category,
      body: r.body,
      status: r.status,
      createdAt: r.createdat,
      adminReply: r.adminreply,
      repliedAt: r.repliedat,
    })),
    total: filter === "new" ? c.fresh : filter === "resolved" ? c.resolved : c.total,
    page,
    pageSize: PAGE_SIZE,
    counts: { all: c.total, new: c.fresh, resolved: c.resolved },
  };
}

/** Quotes one CSV cell, and neutralises spreadsheet formulas (=, +, -, @) in text typed by users. */
function csvCell(value: unknown): string {
  let s = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function exportUsers(): Promise<{ csv: string; count: number }> {
  const rows = await db
    .selectFrom("users")
    .select(["id", "displayName", "email", "role", "createdAt", "lastSeenAt", "lastLoginAt", "suspendedAt", "openCount", "messageCount"])
    .orderBy("createdAt", "asc")
    .orderBy("id", "asc")
    .limit(10000)
    .execute();
  const header = ["Name", "Email", "Role", "Status", "Joined", "Last seen", "Last login", "App opens", "Messages"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.displayName,
        r.email,
        r.role,
        r.suspendedAt ? "Suspended" : "Active",
        r.createdAt,
        r.lastSeenAt,
        r.lastLoginAt,
        r.openCount,
        r.messageCount,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return { csv: lines.join("\r\n") + "\r\n", count: rows.length };
}

async function activity(offset: number, dayOffset: number): Promise<AdminActivity> {
  const dayStart = makeDayStart(offset);
  const start = dayStart(-dayOffset);
  const end = new Date(start.getTime() + DAY_MS);

  const { rows } = await sql<{
    userid: number | null; kind: string; at: Date; name: string | null; email: string | null;
  }>`select e.user_id as userid, e.kind as kind, e.created_at as at, u.display_name as name, u.email as email
     from app_events e left join users u on u.id = e.user_id
     where e.created_at >= ${start} and e.created_at < ${end} and e.kind in ('open', 'message', 'login')
     order by e.created_at asc limit 5000`.execute(db);

  const people = new Map<number, AdminActivity["rows"][number]>();
  const guestTimes: Date[] = [];
  let totalMessages = 0;
  let totalVisits = 0;

  for (const r of rows) {
    if (r.kind === "message") totalMessages++;
    if (r.kind === "open") totalVisits++;
    if (r.userid == null) {
      if (r.kind === "open") guestTimes.push(r.at);
      continue;
    }
    let p = people.get(r.userid);
    if (!p) {
      p = { userId: r.userid, name: r.name ?? "Deleted user", email: r.email ?? "", visits: [], messages: 0, lastAt: r.at };
      people.set(r.userid, p);
    }
    if (r.kind === "open") p.visits.push(r.at);
    if (r.kind === "message") p.messages++;
    p.lastAt = r.at;
  }

  const list = Array.from(people.values())
    .map((p) => ({ ...p, visits: p.visits.slice(-40) }))
    .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());

  return {
    dayStart: start,
    activeUsers: list.length,
    guestVisits: guestTimes.length,
    guestTimes: guestTimes.slice(-40),
    totalVisits,
    totalMessages,
    rows: list,
  };
}

async function listUsers(input: {
  search: string;
  filter: "all" | "admin" | "suspended" | "new";
  sort: "newest" | "active" | "messages" | "today" | "name";
  page: number;
}): Promise<AdminUsersResult> {
  const term = input.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const weekAgo = new Date(Date.now() - 7 * DAY_MS);

  const filtered = () => {
    let q = db.selectFrom("users");
    if (term) {
      q = q.where((eb) =>
        eb.or([eb("email", "ilike", `%${term}%`), eb("displayName", "ilike", `%${term}%`)])
      );
    }
    if (input.filter === "admin") q = q.where("role", "=", "admin");
    if (input.filter === "suspended") q = q.where("suspendedAt", "is not", null);
    if (input.filter === "new") q = q.where("createdAt", ">=", weekAgo);
    return q;
  };

  const countRow = await filtered().select(db.fn.countAll<number>().as("n")).executeTakeFirst();

  let rowsQuery = filtered().select([
    "id",
    "email",
    "displayName",
    "role",
    "createdAt",
    "lastSeenAt",
    "lastLoginAt",
    "suspendedAt",
    "openCount",
    "messageCount",
  ]);
  if (input.sort === "active") rowsQuery = rowsQuery.orderBy(sql`last_seen_at desc nulls last`).orderBy("id", "desc");
  else if (input.sort === "messages") rowsQuery = rowsQuery.orderBy("messageCount", "desc").orderBy("id", "desc");
  else if (input.sort === "today")
    rowsQuery = rowsQuery
      .orderBy(sql`(select count(*) from app_events e where e.user_id = users.id and e.kind = 'message' and e.created_at >= ${startOfDayUtc()})`, "desc")
      .orderBy("id", "desc");
  else if (input.sort === "name") rowsQuery = rowsQuery.orderBy(sql`lower(display_name)`).orderBy("id");
  else rowsQuery = rowsQuery.orderBy("createdAt", "desc").orderBy("id", "desc");

  const users = await rowsQuery
    .limit(PAGE_SIZE)
    .offset((input.page - 1) * PAGE_SIZE)
    .execute();

  // Usage this week and today, and any personal limit, for just the people on this page. If this extra
  // information cannot be read, the list of people still loads.
  const ids = users.map((u) => u.id);
  const usage = new Map<number, { today: number; week: number }>();
  const limits = new Map<number, number | null>();
  if (ids.length > 0) {
    try {
      const list = sql.join(ids);
      const u = await sql<{ userid: number; today: number; week: number }>`
        select user_id as userid,
          count(*) filter (where created_at >= ${startOfDayUtc()})::int as today,
          count(*)::int as week
        from app_events
        where kind = 'message' and created_at >= ${weekAgo} and user_id in (${list})
        group by user_id`.execute(db);
      for (const r of u.rows) usage.set(r.userid, { today: r.today, week: r.week });
    } catch (err) {
      console.error("user usage read failed", err);
    }
    try {
      await ensureSchema();
      const l = await sql<{ id: number; v: number | null }>`select id, daily_limit_override as v from users where id in (${sql.join(ids)})`.execute(db);
      for (const r of l.rows) limits.set(r.id, r.v);
    } catch (err) {
      console.error("user limits read failed", err);
    }
  }

  return {
    users: users.map<AdminUserRow>((r) => ({
      ...r,
      createdAt: r.createdAt ?? null,
      messagesToday: usage.get(r.id)?.today ?? 0,
      messages7: usage.get(r.id)?.week ?? 0,
      dailyLimit: limits.get(r.id) ?? null,
    })),
    total: Number(countRow?.n ?? 0),
    page: input.page,
    pageSize: PAGE_SIZE,
  };
}

export async function handle(request: Request) {
  // Only signed-in admins may use this endpoint.
  let me: { id: number; role: "admin" | "user"; email: string };
  try {
    const { user } = await getServerUserSession(request);
    me = { id: user.id, role: user.role, email: user.email };
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    return json({ message: "Please sign in." }, 401);
  }
  let helper = false;
  if (me.role !== "admin") {
    helper = await isHelper(me.email).catch(() => false);
    if (!helper) return json({ message: "Only the Smith admin can do this." }, 403);
  }

  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
    const input = parsed.data;
    if (helper) {
      const ok = input.op === "feedback" || input.op === "inbox" || (input.op === "inboxAction" && input.action !== "delete");
      if (!ok) return json({ message: "Your helper access covers feedback and the inbox only." }, 403);
    }

    switch (input.op) {
      case "stats":
        return json(await stats(input.tzOffsetMinutes));

      case "activity":
        return json(await activity(input.tzOffsetMinutes, input.dayOffset));

      case "users":
        return json(await listUsers(input));

      case "feedback":
        return json(await feedback(input.tzOffsetMinutes));

      case "inbox":
        return json(await inbox(input.filter, input.page));

      case "exportUsers":
        return json(await exportUsers());

      case "inboxAction": {
        const target = await db
          .selectFrom("supportMessages")
          .select(["id", "status"])
          .where("id", "=", input.id)
          .executeTakeFirst();
        if (!target) return json({ message: "That message no longer exists." }, 404);
        switch (input.action) {
          case "read":
            await db.updateTable("supportMessages").set({ status: "read" }).where("id", "=", target.id).where("status", "=", "new").execute();
            break;
          case "reply":
            if (!input.reply) return json({ message: "Write a reply first." }, 400);
            await db
              .updateTable("supportMessages")
              .set({ adminReply: input.reply, repliedAt: new Date(), status: "resolved" })
              .where("id", "=", target.id)
              .execute();
            break;
          case "resolve":
            await db.updateTable("supportMessages").set({ status: "resolved" }).where("id", "=", target.id).execute();
            break;
          case "reopen":
            await db.updateTable("supportMessages").set({ status: "read" }).where("id", "=", target.id).execute();
            break;
          case "delete":
            await db.deleteFrom("supportMessages").where("id", "=", target.id).execute();
            break;
        }
        return json({ ok: true });
      }

      case "settings": {
        if (input.patch) {
          const saved = await saveAppSettings(input.patch);
          await logAudit(me, "Changed settings", Object.keys(input.patch).join(", "), JSON.stringify(input.patch).slice(0, 300));
          return json(saved);
        }
        return json(await getAppSettings({ fresh: true }));
      }

      case "userAction": {
        const target = await db
          .selectFrom("users")
          .select(["id", "email"])
          .where("id", "=", input.userId)
          .executeTakeFirst();
        if (!target) return json({ message: "That user no longer exists." }, 404);

        const isSelf = target.id === me.id;
        if (isSelf && ["suspend", "delete", "remove_admin"].includes(input.action)) {
          return json({ message: "You cannot do that to your own admin account." }, 400);
        }

        switch (input.action) {
          case "suspend":
            await db.transaction().execute(async (trx) => {
              await trx.updateTable("users").set({ suspendedAt: new Date() }).where("id", "=", target.id).execute();
              await trx.deleteFrom("sessions").where("userId", "=", target.id).execute();
            });
            break;
          case "unsuspend":
            await db.updateTable("users").set({ suspendedAt: null }).where("id", "=", target.id).execute();
            break;
          case "set_limit": {
            await ensureSchema();
            const value = input.limit ?? null;
            await sql`update users set daily_limit_override = ${value} where id = ${target.id}`.execute(db);
            break;
          }
          case "make_admin":
            await db.updateTable("users").set({ role: "admin" }).where("id", "=", target.id).execute();
            break;
          case "remove_admin":
            await db.updateTable("users").set({ role: "user" }).where("id", "=", target.id).execute();
            break;
          case "set_password": {
            if (!input.password) return json({ message: "Enter a temporary password (at least 8 characters)." }, 400);
            const weak = weakPasswordReason(input.password, target.email);
            if (weak) return json({ message: weak }, 400);
            const passwordHash = await generatePasswordHash(input.password);
            await db.transaction().execute(async (trx) => {
              await trx
                .insertInto("userPasswords")
                .values({ userId: target.id, passwordHash })
                .onConflict((oc) => oc.column("userId").doUpdateSet({ passwordHash }))
                .execute();
              await trx.deleteFrom("sessions").where("userId", "=", target.id).execute();
              await trx.deleteFrom("loginAttempts").where(sql`LOWER(email)`, "=", target.email.toLowerCase()).execute();
            });
            break;
          }
          case "delete":
            await db.transaction().execute(async (trx) => {
              await trx.deleteFrom("sessions").where("userId", "=", target.id).execute();
              await trx.deleteFrom("passwordResetCodes").where("userId", "=", target.id).execute();
              await trx.deleteFrom("userPasswords").where("userId", "=", target.id).execute();
              await trx.deleteFrom("loginAttempts").where(sql`LOWER(email)`, "=", target.email.toLowerCase()).execute();
              await trx.deleteFrom("users").where("id", "=", target.id).execute();
            });
            break;
        }
        await logAudit(me, `User: ${input.action}`, target.email, input.action === "set_limit" ? `limit ${input.limit ?? "default"}` : null);
        return json({ ok: true });
      }
    }
  } catch (error) {
    console.error("admin endpoint error", error);
    // Only signed-in admins reach this point, so the real reason is safe to show.
    const why = error instanceof Error ? error.message.slice(0, 200) : "";
    return json({ message: why ? `Something went wrong: ${why}` : "Something went wrong. Please try again." }, 500);
  }
}

