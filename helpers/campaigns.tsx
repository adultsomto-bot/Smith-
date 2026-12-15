// Admin notification campaigns: a message aimed at one group of people, sent now or at a later cron slot.
import { sql } from "kysely";
import { db } from "./db";
import { AUDIENCES, audienceCondition, type Audience } from "./audiences";
import { countDevices, enqueuePushJob } from "./pushQueue";

export type CampaignRow = {
  id: number;
  title: string;
  body: string;
  url: string;
  audience: Audience;
  status: "scheduled" | "sending" | "done" | "cancelled";
  scheduledFor: string | null;
  total: number;
  sent: number;
  failed: number;
  removed: number;
  createdAt: string;
};

export type AudienceCount = { id: Audience; label: string; hint: string; phones: number; people: number };
export type Slot = { at: string; label: string };

let ready: Promise<void> | null = null;
export function ensureCampaigns() {
  ready ??= (async () => {
    await sql`create table if not exists push_campaigns (
      id serial primary key,
      title text not null,
      body text not null,
      url text not null default '/',
      audience text not null default 'all',
      status text not null default 'scheduled',
      scheduled_for timestamptz,
      total integer not null default 0,
      sent integer not null default 0,
      failed integer not null default 0,
      removed integer not null default 0,
      created_by text,
      created_at timestamptz not null default now(),
      finished_at timestamptz
    )`.execute(db);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export const LINKS = [
  { url: "/", label: "Smith home" },
  { url: "/study", label: "Study mode" },
];

export async function audienceCounts(): Promise<AudienceCount[]> {
  const out: AudienceCount[] = [];
  for (const a of AUDIENCES) {
    const phones = await countDevices("all", a.id);
    const cond = await audienceCondition(a.id, "u");
    const r = await sql<{ n: string }>`select count(*)::text as n from users u where ${cond} and exists (select 1 from push_subscriptions p where p.user_id = u.id)`.execute(db);
    out.push({ ...a, phones, people: Number(r.rows[0]?.n ?? 0) });
  }
  return out;
}

/** The next daily cron moments (Lagos 05:30, 10:30, 13:30, 17:30, 20:30), up to three days ahead. */
export function upcomingSlots(now = new Date()): Slot[] {
  const utcHours = [4, 9, 12, 16, 19];
  const slots: Slot[] = [];
  for (let d = 0; d < 4 && slots.length < 8; d++) {
    for (const h of utcHours) {
      const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d, h, 30));
      if (t.getTime() - now.getTime() < 10 * 60_000) continue;
      const lagos = new Date(t.getTime() + 3600_000);
      const day = lagos.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
      const hh = String(lagos.getUTCHours()).padStart(2, "0");
      slots.push({ at: t.toISOString(), label: `${day}, ${hh}:30 (Nigeria time)` });
      if (slots.length >= 8) break;
    }
  }
  return slots;
}

async function launch(id: number, c: { title: string; body: string; url: string; audience: Audience }) {
  const total = await countDevices("all", c.audience);
  await sql`update push_campaigns set status = 'sending', total = ${total} where id = ${id}`.execute(db);
  if (total === 0) {
    await sql`update push_campaigns set status = 'done', finished_at = now() where id = ${id}`.execute(db);
    return total;
  }
  await enqueuePushJob({
    id: `campaign-${id}`,
    devices: "all",
    audience: c.audience,
    campaignId: id,
    payload: { title: c.title, body: c.body, url: c.url, icon: "/icons/smith-icon-512.png", tag: `campaign-${id}`, ttl: 24 * 3600, urgency: "normal" },
  });
  return total;
}

export async function createCampaign(input: { title: string; body: string; url: string; audience: Audience; at: string | null }, by: string) {
  await ensureCampaigns();
  const r = await sql<{ id: number }>`insert into push_campaigns (title, body, url, audience, status, scheduled_for, created_by)
    values (${input.title}, ${input.body}, ${input.url}, ${input.audience}, 'scheduled', ${input.at}, ${by}) returning id`.execute(db);
  const id = r.rows[0].id;
  if (!input.at) await launch(id, input);
  return id;
}

/** Called by the cron trigger: starts every campaign whose time has come. */
export async function releaseDueCampaigns() {
  await ensureCampaigns();
  const due = await sql<{ id: number; title: string; body: string; url: string; audience: Audience }>`
    update push_campaigns set status = 'sending'
    where status = 'scheduled' and scheduled_for is not null and scheduled_for <= now() + interval '3 minutes'
    returning id, title, body, url, audience`.execute(db);
  for (const c of due.rows) await launch(c.id, c);
  return due.rows.length;
}

export async function cancelCampaign(id: number) {
  await ensureCampaigns();
  const r = await sql`update push_campaigns set status = 'cancelled', finished_at = now() where id = ${id} and status = 'scheduled'`.execute(db);
  return Number(r.numAffectedRows ?? 0) > 0;
}

export async function listCampaigns(): Promise<CampaignRow[]> {
  await ensureCampaigns();
  const r = await sql<Record<string, unknown>>`select id, title, body, url, audience, status, scheduled_for, total, sent, failed, removed, created_at
    from push_campaigns order by id desc limit 15`.execute(db);
  return r.rows.map((x) => ({
    id: Number(x.id),
    title: String(x.title),
    body: String(x.body),
    url: String(x.url),
    audience: x.audience as Audience,
    status: x.status as CampaignRow["status"],
    scheduledFor: x.scheduled_for ? new Date(x.scheduled_for as string).toISOString() : null,
    total: Number(x.total),
    sent: Number(x.sent),
    failed: Number(x.failed),
    removed: Number(x.removed),
    createdAt: new Date(x.created_at as string).toISOString(),
  }));
}
