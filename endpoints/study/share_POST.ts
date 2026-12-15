import superjson from "superjson";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { getAppSettings } from "../../helpers/appSettings";
import { createShare, getShare, removeShare, ShareError, submitScore, weeklyBoard } from "../../helpers/studyShare";
import { schema } from "./share_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Study challenges: share a set by link, play a friend's set, and the leaderboard. */
export async function handle(request: Request) {
  let user: { id: number; displayName: string };
  try {
    user = (await getServerUserSession(request)).user;
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    const settings = await getAppSettings();
    if (!settings.studyModeEnabled) return json({ message: "Study mode is switched off right now." }, 403);
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const d = parsed.data;
    if (d.op === "create") return json(await createShare(user.id, d));
    if (d.op === "get") {
      const s = await getShare(user.id, d.code);
      return s ? json(s) : json({ message: "That challenge link doesn't exist any more." }, 404);
    }
    if (d.op === "score") {
      const s = await submitScore(user.id, user.displayName, d.code, d);
      return s ? json(s) : json({ message: "That challenge link doesn't exist any more." }, 404);
    }
    if (d.op === "weekly") return json(await weeklyBoard(user.id));
    await removeShare(user.id, d.code);
    return json({ ok: true });
  } catch (err) {
    if (err instanceof ShareError) return json({ message: err.message }, 400);
    console.error("study share failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
