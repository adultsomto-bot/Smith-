import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({ password: z.string().min(1).max(200) });

export async function postDeleteAccount(body: z.infer<typeof schema>): Promise<void> {
  const res = await fetch("/_api/auth/delete_account", { method: "POST", body: superjson.stringify(schema.parse(body)), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) {
    let message = "Could not delete the account.";
    try {
      message = superjson.parse<{ message?: string }>(await res.text()).message || message;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
}
