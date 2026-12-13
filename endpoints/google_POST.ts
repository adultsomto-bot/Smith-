import superjson from "superjson";
import { disconnectGoogle, googleStatus } from "../helpers/google";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { schema } from "./google_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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
    if (parsed.data.op === "disconnect") await disconnectGoogle(userId);
    return json(await googleStatus(userId));
  } catch (err) {
    console.error("google settings failed", err);
    return json({ message: "Something went wrong." }, 500);
  }
}
