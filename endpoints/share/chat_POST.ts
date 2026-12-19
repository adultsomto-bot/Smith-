import superjson from "superjson";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { createChatShare, getChatShare, listMyShares, removeChatShare } from "../../helpers/sharedChats";
import { schema } from "./chat_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// Reading a shared chat is public (that is the point of the link); making or removing one needs a signed-in person.
export async function handle(request: Request) {
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const input = parsed.data;
    if (input.op === "get") {
      const chat = await getChatShare(input.code.toLowerCase());
      return chat ? json(chat) : json({ message: "This link doesn't exist any more." }, 404);
    }
    let userId: number;
    try {
      userId = (await getServerUserSession(request)).user.id;
    } catch {
      return json({ message: "Please sign in first." }, 401);
    }
    if (input.op === "mine") return json({ items: await listMyShares(userId) });
    if (input.op === "create") return json({ code: await createChatShare(userId, input.title, input.messages) });
    return json({ ok: await removeChatShare(userId, input.code.toLowerCase()) });
  } catch (err) {
    console.error("chat share failed", err);
    // Only Smith's own plain messages are shown; anything else (like a database error) stays in the logs.
    const known = err instanceof Error && /^(This chat |You already have |Couldn't make )/.test(err.message);
    return json({ message: known ? (err as Error).message.slice(0, 160) : "Something went wrong." }, 500);
  }
}
