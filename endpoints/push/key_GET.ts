import { getVapidKeys } from "../../helpers/vapid";

// The public half of the Web Push key. Phones need it to subscribe.
export async function handle(_request: Request) {
  try {
    const { pub } = await getVapidKeys();
    return new Response(JSON.stringify({ publicKey: pub }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
    });
  } catch {
    return new Response(JSON.stringify({ message: "Notifications are not ready yet." }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}
