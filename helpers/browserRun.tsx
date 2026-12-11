// A real, hosted browser for Smith (Cloudflare "Browser Run", formerly Browser Rendering). It is used to take
// screenshots and to read pages that only show their content after JavaScript runs.
// Needs two Worker secrets: CLOUDFLARE_ACCOUNT_ID and a CLOUDFLARE_API_TOKEN that includes the
// "Browser Run - Edit" (older name: "Browser Rendering - Edit") permission. The free plan gives about
// 10 browser minutes a day and one request every 10 seconds, so every use is counted and capped here.
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";

const PER_USER_PER_DAY = 6;
const ALL_USERS_PER_DAY = 60;

export class BrowserError extends Error {}

/** The screenshot token has its own secret, BROWSER_API_TOKEN. The shared Cloudflare token is the fallback. */
export function browserToken(): string | undefined {
  return getEnv("BROWSER_API_TOKEN") || getEnv("CLOUDFLARE_BROWSER_TOKEN") || getEnv("CLOUDFLARE_API_TOKEN");
}

export function browserConfigured(): boolean {
  return !!getEnv("CLOUDFLARE_ACCOUNT_ID") && !!browserToken();
}

/** Counts one browser use against today's allowance. Throws a friendly error when the allowance is gone. */
export async function takeBrowserBudget(userId: number | undefined): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const bump = async (key: string) => {
    const r = await sql<{ value: string }>`
      insert into app_settings (key, value, updated_at) values (${key}, '1', now())
      on conflict (key) do update set value = ((app_settings.value)::int + 1)::text, updated_at = now()
      returning value`.execute(db);
    return Number(r.rows[0]?.value ?? 1);
  };
  try {
    const all = await bump(`browser:${day}:all`);
    if (all > ALL_USERS_PER_DAY) throw new BrowserError("Smith has used up its free browser time for today. It resets at midnight UTC (1 am in Nigeria). Try again tomorrow.");
    if (userId) {
      const mine = await bump(`browser:${day}:${userId}`);
      if (mine > PER_USER_PER_DAY) throw new BrowserError(`You have used your ${PER_USER_PER_DAY} browser looks for today. It resets at midnight UTC (1 am in Nigeria).`);
    }
  } catch (err) {
    if (err instanceof BrowserError) throw err;
    console.error("browser budget check failed", err);
  }
}

async function call(path: string, body: unknown, timeoutMs: number): Promise<Response> {
  const account = getEnv("CLOUDFLARE_ACCOUNT_ID");
  const token = browserToken();
  if (!account || !token) {
    throw new BrowserError("Smith's browser is not connected yet. The owner needs to add CLOUDFLARE_ACCOUNT_ID and a BROWSER_API_TOKEN with the Browser Run permission.");
  }
  const run = async (product: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${product}/${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
  let res: Response;
  try {
    res = await run("browser-run");
    // The product was renamed; older accounts still answer on the previous path.
    if (res.status === 404) res = await run("browser-rendering");
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw new BrowserError("The page took too long to load in the browser.");
    throw new BrowserError("Smith could not reach its browser service.");
  }
  if (res.status === 401 || res.status === 403) {
    throw new BrowserError("Cloudflare refused the browser request. The owner must add the \"Browser Run - Edit\" permission to the BROWSER_API_TOKEN.");
  }
  if (res.status === 429) throw new BrowserError("Smith's browser is busy (it allows one look every 10 seconds on the free plan). Ask again in a few seconds.");
  if (!res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { errors?: { message?: string }[] };
      detail = j.errors?.[0]?.message ?? "";
    } catch {
      // not JSON
    }
    throw new BrowserError(`The browser could not open that page${detail ? `: ${detail.slice(0, 160)}` : ` (status ${res.status})`}.`);
  }
  return res;
}

export type ShotDevice = "desktop" | "phone" | "tablet";
const VIEWPORTS: Record<ShotDevice, { width: number; height: number; deviceScaleFactor: number; userAgent?: string }> = {
  desktop: { width: 1280, height: 800, deviceScaleFactor: 1 },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 1 },
  phone: {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  },
};

function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/** A screenshot as a data address a chat message can show. Kept small so it stays quick on a phone. */
export async function takeScreenshot(url: string, device: ShotDevice, fullPage: boolean): Promise<{ dataUrl: string; fullPage: boolean }> {
  const vp = VIEWPORTS[device];
  const attempt = async (full: boolean, quality: number) => {
    const res = await call(
      "screenshot",
      {
        url,
        viewport: { width: vp.width, height: vp.height, deviceScaleFactor: vp.deviceScaleFactor },
        ...(vp.userAgent ? { userAgent: vp.userAgent } : {}),
        gotoOptions: { waitUntil: "networkidle2", timeout: 25_000 },
        screenshotOptions: { type: "jpeg", quality, fullPage: full },
      },
      40_000,
    );
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("json")) {
      const j = (await res.json()) as { result?: string };
      if (!j.result) throw new BrowserError("The browser answered without a picture.");
      return j.result.replace(/^data:image\/\w+;base64,/, "");
    }
    return toBase64(new Uint8Array(await res.arrayBuffer()));
  };
  // Pictures above about 1 MB are slow to send and store, so a long page is squeezed or cut to the first screen.
  const LIMIT = 1_100_000;
  let b64 = await attempt(fullPage, fullPage ? 50 : 62);
  let usedFull = fullPage;
  if (b64.length > LIMIT && fullPage) {
    b64 = await attempt(false, 55);
    usedFull = false;
  }
  if (b64.length > LIMIT * 1.6) throw new BrowserError("That page's picture was too large to send.");
  return { dataUrl: `data:image/jpeg;base64,${b64}`, fullPage: usedFull };
}

/** The page's HTML after its scripts have run (for sites built with React, Vue and similar). */
export async function renderedHtml(url: string): Promise<string> {
  const res = await call("content", { url, gotoOptions: { waitUntil: "networkidle2", timeout: 25_000 } }, 40_000);
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("json")) {
    const j = (await res.json()) as { result?: string };
    return String(j.result ?? "").slice(0, 900_000);
  }
  return (await res.text()).slice(0, 900_000);
}
