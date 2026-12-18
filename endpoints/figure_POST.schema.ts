import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({ term: z.string().trim().min(3).max(80), caption: z.string().max(160).default("") });
export type FigureResult = { figure: { url: string; page: string; credit: string; caption: string; term: string } | null; retry?: boolean };

export async function postFigure(body: z.input<typeof schema>): Promise<FigureResult> {
  const res = await fetch("/_api/figure", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) return { figure: null };
  return superjson.parse<FigureResult>(await res.text());
}
