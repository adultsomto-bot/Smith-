import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("status") }),
  z.object({ op: z.literal("totpStart") }),
  z.object({ op: z.literal("totpConfirm"), code: z.string().min(6).max(8) }),
  z.object({ op: z.literal("totpDisable"), code: z.string().min(6).max(8) }),
  z.object({ op: z.literal("backupNow") }),
  z.object({ op: z.literal("review") }),
  z.object({ op: z.literal("backupDownload"), id: z.number().int() }),
]);

export type SecurityStatus = {
  totpEnabled: boolean;
  backups: { id: number; createdAt: string; kind: string; bytes: number }[];
  alerts: boolean;
};
export type SecurityReview = {
  checks: { ok: boolean; title: string; fix: string }[];
  duplicates: { kind: "mailbox" | "device" | "connection"; key: string; users: { id: number; email: string; name: string; createdAt: string }[] }[];
};
export type SecurityInput = z.input<typeof schema>;

async function post<T>(body: SecurityInput): Promise<T> {
  const res = await fetch("/_api/admin/security", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = superjson.parse(text);
  } catch {
    // not JSON
  }
  if (!res.ok) throw new Error(parsed?.message || `The server did not answer properly (code ${res.status}).`);
  return parsed as T;
}

export const getSecurity = () => post<SecurityStatus>({ op: "status" });
export const totpStart = () => post<{ secret: string; uri: string }>({ op: "totpStart" });
export const totpConfirm = (code: string) => post<{ ok: true }>({ op: "totpConfirm", code });
export const totpDisable = (code: string) => post<{ ok: true }>({ op: "totpDisable", code });
export const getReview = () => post<SecurityReview>({ op: "review" });
export const backupNow = () => post<{ id: number; offsite?: string }>({ op: "backupNow" });

export async function downloadBackup(id: number): Promise<void> {
  const res = await fetch("/_api/admin/security", { method: "POST", body: superjson.stringify({ op: "backupDownload", id }), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) throw new Error("Could not download the backup.");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `smith-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
