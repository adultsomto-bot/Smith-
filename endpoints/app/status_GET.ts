import superjson from "superjson";
import { getAppSettings } from "../../helpers/appSettings";

// A tiny public check that open tabs poll, so turning maintenance on (or off) shows up within about a minute.
export async function handle(_request: Request) {
  const s = await getAppSettings();
  return new Response(superjson.stringify({ on: s.maintenanceMode, message: s.maintenanceMessage }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
