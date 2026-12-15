// A tiny notification queue kept in the app_settings table.
//
// Cloudflare's free plan lets one request make only ~50 outgoing calls, so a
// notification to many phones is sent in small batches by a cron trigger (see
// worker/index.ts) instead of in one go. Each job remembers where it stopped.
import { audienceCondition, type Audience } from "./audiences";
import { sql } from "kysely";
import { db } from "./db";
import { sendPushNotifications } from "./webPush";

const KEY = "pushJobs";
// Small on purpose: every phone costs real processing time (encryption), and the free plan allows very little per request.
export const PUSH_BATCH = 5;

export type PushJob = {
  id: string;
  devices: "all" | "standalone" | "browser";
  /** Only people in this group (campaigns). */
  audience?: Audience;
  /** The campaign row to update when this job finishes. */
  campaignId?: number;
  payload: Record<string, unknown>;
  cursor: number;
  sent: number;
  failed: number;
  removed: number;
  run?: { day: string; slot: number; index: number | null };
};

async function loadJobs(): Promise<PushJob[]> {
  const row = await db.selectFrom("appSettings").select("value").where("key", "=", KEY).executeTakeFirst();
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? (parsed as PushJob[]) : [];
  } catch {
    return [];
  }
}

async function saveJobs(jobs: PushJob[]) {
  const value = JSON.stringify(jobs);
  await db
    .insertInto("appSettings")
    .values({ key: KEY, value })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value, updatedAt: sql`now()` as never }))
    .execute();
}

export async function enqueuePushJob(job: Omit<PushJob, "cursor" | "sent" | "failed" | "removed">) {
  const jobs = await loadJobs();
  jobs.push({ ...job, cursor: 0, sent: 0, failed: 0, removed: 0 });
  await saveJobs(jobs);
}

/** How many phones a job for this audience would reach right now. */
export async function countDevices(devices: PushJob["devices"], audience?: Audience): Promise<number> {
  let q = db
    .selectFrom("pushSubscriptions as p")
    .leftJoin("users as u", "u.id", "p.userId")
    .select(db.fn.countAll<number>().as("n"))
    .where("u.suspendedAt", "is", null);
  if (devices === "standalone") q = q.where("p.displayMode", "=", "standalone");
  if (devices === "browser") q = q.where("p.displayMode", "<>", "standalone");
  if (audience && audience !== "all") q = q.where(sql<boolean>`p.user_id in (select u2.id from users u2 where ${await audienceCondition(audience, "u2")})`);
  const row = await q.executeTakeFirst();
  return Number(row?.n ?? 0);
}

/** Sends the next batch of the oldest unfinished job. Returns true when a batch was processed. */
export type QueueStep = { processed: boolean; sent: number; failed: number; removed: number; pending: boolean };

export async function processPushQueue(): Promise<QueueStep> {
  const jobs = await loadJobs();
  const job = jobs[0];
  if (!job) return { processed: false, sent: 0, failed: 0, removed: 0, pending: false };
  let stepSent = 0;
  let stepFailed = 0;

  let q = db
    .selectFrom("pushSubscriptions as p")
    .leftJoin("users as u", "u.id", "p.userId")
    .select(["p.id", "p.subscription"])
    .where("p.id", ">", job.cursor)
    .where("u.suspendedAt", "is", null)
    .orderBy("p.id")
    .limit(PUSH_BATCH);
  if (job.devices === "standalone") q = q.where("p.displayMode", "=", "standalone");
  if (job.devices === "browser") q = q.where("p.displayMode", "<>", "standalone");
  if (job.audience && job.audience !== "all") q = q.where(sql<boolean>`p.user_id in (select u2.id from users u2 where ${await audienceCondition(job.audience, "u2")})`);
  const batch = await q.execute();

  const gone: number[] = [];
  const ok: number[] = [];
  if (batch.length > 0) {
    const results = await sendPushNotifications(
      batch.map((b) => b.subscription),
      job.payload,
    );
    results.forEach((r, i) => {
      if (r.success) {
        stepSent++;
        job.sent++;
        ok.push(batch[i].id);
      } else {
        stepFailed++;
        job.failed++;
        if (r.gone) gone.push(batch[i].id);
      }
    });
    job.removed += gone.length;
    job.cursor = batch[batch.length - 1].id;
    if (gone.length > 0) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
    if (ok.length > 0) await db.updateTable("pushSubscriptions").set({ lastSentAt: sql`now()` as never }).where("id", "in", ok).execute();
  }

  if (batch.length < PUSH_BATCH) {
    if (job.campaignId) {
      await sql`update push_campaigns set status = 'done', sent = ${job.sent}, failed = ${job.failed}, removed = ${job.removed}, finished_at = now() where id = ${job.campaignId}`
        .execute(db)
        .catch((err) => console.error("campaign record failed", err));
    }
    // Finished: add this job's numbers to the day's record.
    if (job.run) {
      await db
        .updateTable("pushRuns")
        .set({
          sent: sql<number>`sent + ${job.sent}`,
          failed: sql<number>`failed + ${job.failed}`,
          removed: sql<number>`removed + ${job.removed}`,
          messageIndex: job.run.index,
          ranAt: sql`now()` as never,
        })
        .where("day", "=", sql<Date>`${job.run.day}::date`)
        .where("slot", "=", job.run.slot)
        .execute();
    }
    jobs.shift();
  }
  await saveJobs(jobs);
  return { processed: true, sent: stepSent, failed: stepFailed, removed: gone.length, pending: jobs.length > 0 };
}
