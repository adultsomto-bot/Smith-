import superjson from "superjson";

export interface ReliabilityInfo {
  day: { attempts: number; failed: number; noAnswer: number; p50Ms: number | null; p95Ms: number | null };
  week: { attempts: number; failed: number; noAnswer: number; p50Ms: number | null; p95Ms: number | null };
  /** The last 24 hours, oldest first. */
  hours: { hour: string; attempts: number; failed: number; avgMs: number | null }[];
  errorKinds: { kind: string; count: number }[];
  slowest: { provider: string; model: string; task: string; ms: number; at: string }[];
  recentFailures: { provider: string; model: string; status: number | null; kind: string | null; at: string }[];
  checkedAt: number;
}

export const adminReliability = async (): Promise<ReliabilityInfo> => {
  const result = await fetch(`/_api/admin/reliability`, {
    method: "POST",
    body: superjson.stringify({}),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "Couldn't load the reliability report.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  return superjson.parse<ReliabilityInfo>(await result.text());
};
