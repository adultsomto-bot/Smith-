import { sql, type Kysely } from "kysely";
import { db } from "./db";

/** Checks a password against a stored bcrypt hash inside Postgres (pgcrypto). See generatePasswordHash. */
export async function verifyPassword(password: string, hash: string, executor?: Kysely<any>): Promise<boolean> {
  const runner = executor ?? db;
  // Hashes made by bcryptjs start with $2b$ (or $2y$). They are the same algorithm as $2a$ for any
  // normal password, but pgcrypto only understands $2a$, so the prefix is normalised first.
  const normalised = hash.replace(/^\$2[bxy]\$/, "$2a$");
  const result = await sql<{ ok: boolean }>`select (crypt(${password}, ${normalised}) = ${normalised}) as ok`.execute(runner);
  return result.rows[0]?.ok === true;
}
