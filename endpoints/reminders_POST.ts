import superjson from "superjson";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { cancelReminder, markReminderSent, pendingReminders } from "../helpers/reminders";
import { schema } from "./reminders_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Lists the signed-in person's pending reminders and lets the app mark one as shown or cancel it.
export async function handle(request: Request) {
  let userId: number;
  try {
    userId = (await getServerUserSession(request)).user.id;
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const input = parsed.data;
    if (input.op === "list") return json({ reminders: await pendingReminders(userId) });
    if (input.op === "fired") await markReminderSent(userId, input.id);
    else await cancelReminder(userId, input.id);
    return json({ ok: true });
  } catch (err) {
    console.error("reminders failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
