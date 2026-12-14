import superjson from "superjson";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { getProgress, setRemind, syncProgress } from "../../helpers/studyReminders";
import { schema } from "./progress_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Keeps the person's study streak and reminder choice on the server, for the study notifications. */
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
    const d = parsed.data;
    if (d.op === "sync") await syncProgress(userId, d.streak, d.lastDay);
    else if (d.op === "remind") await setRemind(userId, d.on);
    return json(await getProgress(userId));
  } catch (err) {
    console.error("study progress failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
