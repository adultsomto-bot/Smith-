import { z } from "zod";
import superjson from "superjson";
import type { AudienceCount, CampaignRow, Slot } from "../../helpers/campaigns";

const audience = z.enum(["all", "new7", "active7", "inactive14", "study", "nostudy"]);

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("overview") }),
  z.object({
    op: z.literal("send"),
    title: z.string().trim().min(1, "Add a title").max(60, "Keep the title under 60 characters"),
    body: z.string().trim().min(1, "Add a message").max(180, "Keep the message under 180 characters"),
    url: z.enum(["/", "/study"]),
    audience,
    /** ISO time of one of the offered slots, or null to send right now. */
    at: z.string().nullable(),
  }),
  z.object({ op: z.literal("cancel"), id: z.number().int().positive() }),
]);

export type InputType = z.infer<typeof schema>;
export type CampaignOverview = { audiences: AudienceCount[]; slots: Slot[]; campaigns: CampaignRow[] };
export type SendResult = { id: number; pending: boolean };

export async function postCampaigns<T>(body: InputType): Promise<T> {
  const result = await fetch(`/_api/admin/campaigns`, {
    method: "POST",
    body: superjson.stringify(schema.parse(body)),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "That didn't work. Please try again.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      message = `The server did not answer properly (code ${result.status}).`;
    }
    throw new Error(message);
  }
  return superjson.parse<T>(await result.text());
}
