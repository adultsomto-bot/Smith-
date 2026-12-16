import superjson from "superjson";
import { getAppSettings } from "../helpers/appSettings";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { RoomError, answer, createRoom, joinRoom, roomState, startRoom } from "../helpers/liveRooms";
import { schema } from "./live_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// Live quiz rooms: create, join, start, poll the state, answer. Everything needs a signed-in person.
export async function handle(request: Request) {
  let userId: number;
  let name: string;
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") {
      const st = await getAppSettings();
      if (st.maintenanceMode) return json({ message: st.maintenanceMessage }, 503);
    }
    userId = user.id;
    name = user.displayName || "Player";
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "That request wasn't valid." }, 400);
    const i = parsed.data;
    switch (i.op) {
      case "create": {
        const code = await createRoom(userId, name, i.title, i.questions, i.qsec);
        return json({ code });
      }
      case "join":
        await joinRoom(userId, name, i.code);
        return json(await roomState(userId, i.code));
      case "start":
        await startRoom(userId, i.code);
        return json(await roomState(userId, i.code));
      case "answer":
        await answer(userId, i.code, i.idx, i.choice);
        return json(await roomState(userId, i.code));
      default:
        return json(await roomState(userId, i.code));
    }
  } catch (err) {
    if (err instanceof RoomError) return json({ message: err.message }, 400);
    console.error("live room failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
