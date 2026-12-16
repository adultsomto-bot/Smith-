import superjson from "superjson";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { addHelper, isHelper, listHelpers, removeHelper } from "../../helpers/helperAccess";
import { logAudit } from "../../helpers/adminAudit";
import { schema } from "./helpers_POST.schema";

const json = (body: unknown, status = 200) =>
  new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const input = schema.parse(superjson.parse(await request.text()));
    if (input.op === "me") return json({ helper: user.role !== "admin" && (await isHelper(user.email)) });
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
    if (input.op === "list") return json(await listHelpers());
    if (input.op === "add") {
      const r = await addHelper(input.email);
      await logAudit({ id: user.id, email: user.email }, "Helper added", input.email.toLowerCase(), null).catch(() => {});
      return json(r);
    }
    const r = await removeHelper(input.email);
    await logAudit({ id: user.id, email: user.email }, "Helper removed", input.email.toLowerCase(), null).catch(() => {});
    return json(r);
  } catch (err) {
    return json({ message: err instanceof Error ? err.message : "Please sign in." }, 400);
  }
}
