// Off-site copy of the database backup, kept in a private Supabase Storage bucket ("smith-backups"), so a problem with the
// main database does not take the only copy with it. Needs the Worker secret SUPABASE_SERVICE_KEY (server side only, never shown).
import { getEnv } from "./env";

const BUCKET = "smith-backups";
const KEEP = 10; // newest files kept
const DEFAULT_URL = "https://zntcwjwijbcjsautfpfv.supabase.co";

export type OffsiteResult = { ok: boolean; message: string };

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function uploadOffsite(text: string, kind: string): Promise<OffsiteResult> {
  const key = (getEnv("SUPABASE_SERVICE_KEY") ?? "").trim();
  if (!key) return { ok: false, message: "Off-site copy is off: add the SUPABASE_SERVICE_KEY secret in Cloudflare." };
  const base = ((getEnv("SUPABASE_URL") ?? "").trim() || DEFAULT_URL).replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${key}`, apikey: key };
  try {
    const body = await gzip(text);
    const name = `smith-${new Date().toISOString().replace(/[:.]/g, "-")}-${kind}.json.gz`;
    const up = await fetch(`${base}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/gzip", "x-upsert": "true" },
      body,
      signal: AbortSignal.timeout(25_000),
    });
    if (!up.ok) return { ok: false, message: `Off-site upload failed (${up.status}).` };
    // Keep only the newest files.
    try {
      const ls = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: "", limit: 100, sortBy: { column: "name", order: "desc" } }),
        signal: AbortSignal.timeout(10_000),
      });
      const files: { name: string }[] = ls.ok ? await ls.json() : [];
      const old = files.map((f) => f.name).filter((n) => n.startsWith("smith-")).slice(KEEP);
      if (old.length) {
        await fetch(`${base}/storage/v1/object/${BUCKET}`, {
          method: "DELETE",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: old }),
          signal: AbortSignal.timeout(10_000),
        });
      }
    } catch (err) {
      console.error("off-site cleanup failed", err);
    }
    return { ok: true, message: `Saved an off-site copy to Supabase (${Math.round(body.length / 1024)} KB).` };
  } catch (err) {
    console.error("off-site backup failed", err);
    return { ok: false, message: "Off-site upload failed (network)." };
  }
}
