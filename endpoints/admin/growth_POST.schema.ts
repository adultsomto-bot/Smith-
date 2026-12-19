import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({});
export type GrowthInfo = {
  total: number;
  newWeek: number;
  newPrevWeek: number;
  signups: { day: string; n: number }[];
  active: { today: number; week: number; month: number };
  retention: { d1: number | null; d7: number | null; d1Of: number; d7Of: number };
  neverChatted: number;
  dormant: number;
  funnel: { signedUp: number; sentMessage: number; used5: number; usedTool: number };
};

export const adminGrowth = async (): Promise<GrowthInfo> => {
  const res = await fetch("/_api/admin/growth", { method: "POST", body: superjson.stringify({}), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  if (!res.ok) {
    let m = "Something went wrong.";
    try { m = superjson.parse<{ message?: string }>(text).message ?? m; } catch { /* keep default */ }
    throw new Error(m);
  }
  return superjson.parse<GrowthInfo>(text);
};
