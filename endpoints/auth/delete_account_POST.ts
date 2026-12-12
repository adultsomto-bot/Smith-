import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { clearServerSession } from "../../helpers/getSetServerSession";
import { verifyPassword } from "../../helpers/verifyPassword";
import { tooManyFromIp } from "../../helpers/security";
import { schema } from "./delete_account_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Permanently deletes the signed-in person's account and everything stored for it on the server.
export async function handle(request: Request) {
  let user;
  try {
    ({ user } = await getServerUserSession(request));
  } catch {
    return json({ message: "Please sign in again." }, 401);
  }
  if (tooManyFromIp(request, "delete", 8, 10 * 60_000)) return json({ message: "Too many tries. Wait a few minutes." }, 429);
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success) return json({ message: "Enter your password to confirm." }, 400);

  const row = await db.selectFrom("userPasswords").select("passwordHash").where("userId", "=", user.id).executeTakeFirst();
  if (!row || !(await verifyPassword(parsed.data.password, row.passwordHash))) return json({ message: "That password is not right." }, 403);

  if (user.role === "admin") {
    const admins = await sql<{ n: number }>`select count(*)::int as n from users where role = 'admin'`.execute(db);
    if ((admins.rows[0]?.n ?? 0) <= 1) return json({ message: "You are the only admin. Make another admin first, or contact the owner." }, 400);
  }

  await sql`delete from push_subscriptions where user_id = ${user.id}`.execute(db);
  await sql`delete from users where id = ${user.id}`.execute(db);
  const res = json({ ok: true });
  clearServerSession(res);
  return res;
}
