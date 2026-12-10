import { z } from "zod";

export const schema = z.object({});

export type InputType = z.infer<typeof schema>;
export type OutputType = {
  status: "sent" | "already_sent" | "dry_run";
  day: string;
  slot: number;
  slotLabel: string;
  devices: number;
  sent?: number;
  failed?: number;
  removed?: number;
  title?: string;
  body?: string;
};

