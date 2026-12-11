// Cloudflare Worker entry for Smith.
//   /_api/*  -> the endpoint modules in endpoints/ (same code that ran on Floot)
//   /setup   -> one-time setup page (creates the database tables, imports the old data)
//   others   -> the built app in dist/ (single page app)
// Cron Triggers send the daily notifications and drain the notification queue.
import { setEnv } from "../helpers/env";
import { runRequestWithDatabase, runWithDatabase } from "../helpers/db";
import { db } from "../helpers/db";
import { processPushQueue } from "../helpers/pushQueue";
import { routes } from "./routes";
import { handleSetupInit, setupPage } from "./setup";

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DATABASE_URL?: string;
  [key: string]: unknown;
}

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

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    setEnv(env);
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;

    if (path === "/setup") return setupPage();

    if (path.startsWith("/_api/")) {
      const databaseUrl = env.DATABASE_URL;
      if (!databaseUrl) return json({ message: "Smith is not connected to its database yet." }, 503);
      const method = request.method === "HEAD" ? "GET" : request.method;
      return runRequestWithDatabase(databaseUrl, (p) => ctx.waitUntil(p), () =>
        path === "/_api/setup/init" ? handleSetupInit(request) : runEndpoint(request, `${method} ${path}`),
      );
    }

    return env.ASSETS.fetch(request);
  },

  // Cron Triggers (see wrangler.jsonc):
  //   "30 4,9,12,16,19 * * *"   the five daily notification slots (Lagos 5:30, 10:30, 13:30, 17:30, 20:30)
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
          await processPushQueue();
          if (event.cron.startsWith("30 ")) {
            const { checkWatches } = await import("../helpers/pageWatch");
            await checkWatches();
          }
        } catch (err) {
          console.error("cron failed", err);
        }
      }),
    );
  },
};
