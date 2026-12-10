import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Smith's pages, components and helpers keep the same layout they had on Floot.
// Files in static/ are copied as-is to the site root (manifest, icons, push service worker).
export default defineConfig({
  plugins: [react()],
  publicDir: "static",
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1500 },
  server: { proxy: { "/_api": "http://127.0.0.1:8787" } },
});
