import { sql, type Kysely } from "kysely";
import { db } from "./db";

/**
 * Passwords are hashed by Postgres itself (pgcrypto, bcrypt with 10 rounds). The
 * hashes are the same $2a$/$2b$ bcrypt format Smith already uses, so every
 * existing password keeps working. Doing it in the database matters on
 * Cloudflare's free plan: a bcrypt run in JavaScript would exceed the 10 ms CPU limit.
 */
export async function generatePasswordHash(password: string, executor?: Kysely<any>) {
  const runner = executor ?? db;
  const result = await sql<{ hash: string }>`select crypt(${password}, gen_salt('bf', 10)) as hash`.execute(runner);
  return result.rows[0].hash;
}
