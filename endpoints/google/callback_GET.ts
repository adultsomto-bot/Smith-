import { finishConnect, GoogleError, verifyState } from "../../helpers/google";
import { getServerUserSession } from "../../helpers/getServerUserSession";

const go = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });

// Google sends the person back here after they allow (or refuse) access.
export async function handle(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  let userId: number;
  try {
    userId = (await getServerUserSession(request)).user.id;
  } catch {
    return go(`${origin}/`);
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  if (url.searchParams.get("error") || !code) return go(`${origin}/?google=denied`);
  if (!(await verifyState(state, userId))) return go(`${origin}/?google=failed&why=state`);
  try {
    await finishConnect(code, origin, userId);
    return go(`${origin}/?google=connected`);
  } catch (err) {
    if (!(err instanceof GoogleError)) console.error("google connect failed", err);
    const why = err instanceof GoogleError ? err.message.replace(/[^a-z_:0-9]/gi, "").slice(0, 40) : "server";
    return go(`${origin}/?google=failed&why=${encodeURIComponent(why || "server")}`);
  }
}
