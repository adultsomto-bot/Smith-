// Cloudflare Worker entry for Smith.
//   /_api/*  -> the endpoint modules in endpoints/ (same code that ran on Floot)
//   /setup   -> one-time setup page (creates the database tables, imports the old data)
//   others   -> the built app in dist/ (single page app)
// Cron Triggers send the daily notifications and drain the notification queue.
import { setEnv } from "../helpers/env";
import { runRequestWithDatabase, runWithDatabase } from "../helpers/db";
import { db } from "../helpers/db";
import { processPushQueue } from "../helpers/pushQueue";
import { tooManyFromIp } from "../helpers/security";
import { routes } from "./routes";
import { handleSetupInit, setupPage } from "./setup";

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DATABASE_URL?: string;
  [key: string]: unknown;
}

const HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "X-Permitted-Cross-Domain-Policies": "none",
};
function withSecurity(res: Response): Response {
  try {
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
    return out;
  } catch {
    return res;
  }
}
const MAX_BODY = 12 * 1024 * 1024;
const AUTH_PATHS = ["/_api/auth/login_with_password", "/_api/auth/register_with_password", "/_api/auth/request_password_reset", "/_api/auth/reset_password"];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function runEndpoint(request: Request, key: string): Promise<Response> {
  const load = routes[key];
  if (!load) return json({ message: "Not found" }, 404);
  try {
    const mod = await load();
    return await mod.handle(request);
  } catch (err) {
    console.error("endpoint failed", key, err);
    return json({ message: "Something went wrong on the server. Please try again." }, 500);
  }
}

async function handleFetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
  setEnv(env);
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;

  if (path === "/setup") return setupPage();

  if (path.startsWith("/_api/")) {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) return json({ message: "Smith is not connected to its database yet." }, 503);
    const method = request.method === "HEAD" ? "GET" : request.method;

    // The daily-notification job is started only by the scheduler, never from the internet.
    if (path === "/_api/push/daily") return json({ message: "Not found" }, 404);

    if (method !== "GET" && method !== "OPTIONS") {
      // Only Smith's own pages may send changes (blocks other websites from acting for a signed-in person).
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) return json({ message: "That request was blocked." }, 403);
      if (request.headers.get("sec-fetch-site") === "cross-site") return json({ message: "That request was blocked." }, 403);
      const len = Number(request.headers.get("content-length") ?? 0);
      if (len > MAX_BODY) return json({ message: "That is too large to send." }, 413);
      if (AUTH_PATHS.includes(path) && tooManyFromIp(request, "auth", 30, 10 * 60_000)) {
        return json({ message: "Too many tries from this connection. Please wait a few minutes." }, 429);
      }
    }
    if (method === "OPTIONS") return new Response(null, { status: 204 });

    return runRequestWithDatabase(databaseUrl, (p) => ctx.waitUntil(p), () =>
      path === "/_api/setup/init" ? handleSetupInit(request) : runEndpoint(request, `${method} ${path}`),
    );
  }

  // The dashboard is its own installable app: serve the same page with the admin manifest, name and icons in the head,
  // so "Install" on /admin adds "Smith Admin" to the home screen instead of Smith.
  if (path === "/admin" || path.startsWith("/admin/")) {
    const res = await env.ASSETS.fetch(request);
    if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;
    const out = new HTMLRewriter()
      .on("title", { element(e) { e.setInnerContent("Smith Admin"); } })
      .on('link[rel="manifest"]', { element(e) { e.setAttribute("href", "/admin-manifest.json"); } })
      .on('link[rel="apple-touch-icon"]', { element(e) { e.setAttribute("href", "/icons/smith-admin-icon-maskable-512.png"); } })
      .on('link[rel="icon"]', { element(e) { e.setAttribute("href", "/icons/smith-admin-icon-192.png"); } })
      .on('meta[name="theme-color"]', { element(e) { e.setAttribute("content", "#0f2a47"); } })
      .on("head", { element(e) { e.append('<meta name="apple-mobile-web-app-title" content="Smith Admin"><meta name="apple-mobile-web-app-capable" content="yes">', { html: true }); } })
      .transform(res);
    const h = new Headers(out.headers);
    h.set("Cache-Control", "no-cache");
    return new Response(out.body, { status: out.status, headers: h });
  }

  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    return withSecurity(await handleFetch(request, env, ctx));
  },

  // Cron Triggers (see wrangler.jsonc):
  //   "30 4,9,12,16,19 * * *"   the five daily notification slots (Lagos 5:30, 10:30, 13:30, 17:30, 20:30)
  //   "0 * * * *"                hourly: delivers reminders that are due
  //   "31-55 4,9,12,16,19 * * *" sends the queued notifications in small batches
  async scheduled(event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    setEnv(env);
    if (!env.DATABASE_URL) return;
    ctx.waitUntil(
      runWithDatabase(env.DATABASE_URL, async () => {
        try {
          await db
            .insertInto("appSettings")
            .values({ key: "cron.last", value: JSON.stringify({ at: Date.now(), cron: event.cron }) })
            .onConflict((oc) => oc.column("key").doUpdateSet({ value: JSON.stringify({ at: Date.now(), cron: event.cron }) }))
            .execute();
          if (event.cron.startsWith("30 ")) {
            const row = await db.selectFrom("appSettings").select("value").where("key", "=", "pushCronKey").executeTakeFirst();
            if (row) {
              const mod = await routes["GET /_api/push/daily"]();
              const res = await mod.handle(new Request(`https://smith.invalid/_api/push/daily?key=${encodeURIComponent(row.value)}`));
              console.log("daily push", res.status, await res.text());
            } else {
              console.error("pushCronKey is missing from app_settings; daily notifications are skipped");
            }
          }
          try {
            const { releaseDueCampaigns } = await import("../helpers/campaigns");
            const n = await releaseDueCampaigns();
            if (n) console.log("campaigns released", n);
          } catch (err) {
            console.error("campaign release failed", err);
          }
          await processPushQueue();
          if (event.cron.startsWith("30 ")) {
            // Model health: a full check each morning (Lagos 5:30), and a recheck of failed models at the other slots.
            try {
              const { testAllModels } = await import("../helpers/aiRouter");
              const rows = await testAllModels({ onlyBroken: new Date().getUTCHours() !== 4 });
              if (rows.length) console.log("model checks", rows.filter((r) => !r.ok).map((r) => `${r.label} ${r.status}`).join("; ") || "all ok");
            } catch (err) {
              console.error("model checks failed", err);
            }
          }
          if (event.cron.startsWith("30 ") && new Date().getUTCHours() === 4) {
            // Class reminders: Lagos 05:30, one message listing today's classes.
            try {
              const { sendClassReminders } = await import("../helpers/classReminders");
              console.log("class reminders", await sendClassReminders());
            } catch (err) {
              console.error("class reminders failed", err);
            }
          }
          if (event.cron.startsWith("30 ")) {
            // Study streak reminders (separate from the daily notifications): Lagos 17:30 and 20:30.
            try {
              const h = new Date().getUTCHours();
              if (h === 16 || h === 19) {
                const { sendStudyReminders } = await import("../helpers/studyReminders");
                console.log("study reminders", await sendStudyReminders(h === 16 ? 1 : 2));
              }
            } catch (err) {
              console.error("study reminders failed", err);
            }
          }
          try {
            const { deliverDueReminders } = await import("../helpers/reminders");
            await deliverDueReminders();
          } catch (err) {
            console.error("reminders failed", err);
          }
          if (event.cron.startsWith("30 ")) {
            const { checkWatches } = await import("../helpers/pageWatch");
            await checkWatches();
            try {
              const { backupIfDue } = await import("../helpers/backup");
              await backupIfDue();
              const { checkAdminAlerts, sendDailyReport } = await import("../helpers/adminAlerts");
              await checkAdminAlerts();
              if (new Date().getUTCHours() >= 4) await sendDailyReport();
            } catch (err) {
              console.error("backup or alerts failed", err);
            }
          }
        } catch (err) {
          console.error("cron failed", err);
        }
      }),
    );
  },
};
