// Cloudflare Workers + Neon version of the database helper.
//
// A Worker may not reuse a network connection opened by an earlier request, so
// each request gets its own small Kysely/Neon pool (created lazily the first time
// the request touches the database, closed when the request ends). `db` below is
// a thin proxy that always forwards to the pool of the request that is running.
import { Kysely, CamelCasePlugin, PostgresDialect } from "kysely";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { AsyncLocalStorage } from "node:async_hooks";
import { DB, kyselyIdentifierOverrides } from "./schema";

// kysely's CamelCasePlugin can't recover a snake_case name that has an
// underscore directly before a digit. The generated schema exports the exact
// spelling for such identifiers; everything else uses the default mapping.
class SmithCamelCasePlugin extends CamelCasePlugin {
  protected override snakeCase(str: string): string {
    return kyselyIdentifierOverrides[str] ?? super.snakeCase(str);
  }
}

type Scope = { url: string; db?: Kysely<DB>; pool?: Pool };

const scopeStore = new AsyncLocalStorage<Scope>();

// Neon's driver talks over WebSockets, which Workers provide natively.
neonConfig.poolQueryViaFetch = false;

async function closeScope(scope: Scope) {
  // Closing the pool is best effort; the platform drops the socket anyway.
  try {
    await scope.db?.destroy();
  } catch {
    /* ignore */
  }
}

/** Runs `fn` with a database scope for one cron run. The pool is closed when `fn` finishes. */
export async function runWithDatabase<T>(databaseUrl: string, fn: () => Promise<T>): Promise<T> {
  const scope: Scope = { url: databaseUrl };
  try {
    return await scopeStore.run(scope, fn);
  } finally {
    await closeScope(scope);
  }
}

/**
 * Runs a request handler with a database scope. A streamed reply keeps running after `handle`
 * returns, so the pool is closed only when the response body has been fully sent (or dropped).
 * `keepAlive` should be ctx.waitUntil so the close can finish after the response.
 */
export async function runRequestWithDatabase(
  databaseUrl: string,
  keepAlive: (p: Promise<unknown>) => void,
  fn: () => Promise<Response>,
): Promise<Response> {
  const scope: Scope = { url: databaseUrl };
  let res: Response;
  try {
    res = await scopeStore.run(scope, fn);
  } catch (err) {
    keepAlive(closeScope(scope));
    throw err;
  }
  if (!res.body) {
    keepAlive(closeScope(scope));
    return res;
  }
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const done = res.body.pipeTo(writable).then(
    () => closeScope(scope),
    () => closeScope(scope),
  );
  keepAlive(done);
  return new Response(readable, { status: res.status, statusText: res.statusText, headers: res.headers });
}

function current(): Kysely<DB> {
  const scope = scopeStore.getStore();
  if (!scope) throw new Error("Database used outside a request (runWithDatabase missing)");
  if (!scope.db) {
    scope.pool = new Pool({ connectionString: scope.url, max: 3 });
    scope.db = new Kysely<DB>({
      plugins: [new SmithCamelCasePlugin()],
      dialect: new PostgresDialect({ pool: scope.pool as never }),
    });
  }
  return scope.db;
}

export const db: Kysely<DB> = new Proxy({} as Kysely<DB>, {
  get(_target, prop) {
    const real = current() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    // `fn` is a function that also carries helpers (fn.countAll, fn.sum ...); binding it would strip them.
    if (prop === "fn") return value;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});
