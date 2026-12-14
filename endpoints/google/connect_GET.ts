import { authUrl, googleConfigured } from "../../helpers/google";
import { getServerUserSession } from "../../helpers/getServerUserSession";

const go = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });

// Sends a signed-in person to Google's permission screen.
export async function handle(request: Request) {
  const origin = new URL(request.url).origin;
  let userId: number;
  try {
    userId = (await getServerUserSession(request)).user.id;
  } catch {
    return go(`${origin}/`);
  }
  if (!googleConfigured()) return go(`${origin}/?google=notconfigured`);
  const kind = new URL(request.url).searchParams.get("kind") === "gmail" ? "gmail" : "calendar";
  return go(await authUrl(userId, origin, kind));
}
