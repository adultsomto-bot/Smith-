// Smith now runs on Cloudflare Workers + Neon. Nothing here is needed by the app;
// the Web Push public key is served by GET /_api/push/key (see helpers/vapid.tsx).
export const databaseProvider = "neon_postgres";
