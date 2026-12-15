import superjson from "superjson";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getTimetable, saveTimetable } from "../helpers/classReminders";
import { schema, type TimetableState } from "./timetable_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A signed-in person's timetable copy, used only for the morning class reminder. */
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
    if (parsed.data.op === "save") await saveTimetable(userId, parsed.data.entries, parsed.data.remind);
    const t = await getTimetable(userId);
    const out: TimetableState = { entries: t?.entries ?? [], remind: t?.remind ?? false, known: !!t };
    return json(out);
  } catch (err) {
    console.error("timetable failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
