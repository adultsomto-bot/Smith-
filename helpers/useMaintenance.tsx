import { useQuery } from "@tanstack/react-query";
import superjson from "superjson";

/** Whether the owner has paused Smith. Open tabs check about every 90 seconds and whenever you come back to the app. */
export function useMaintenance() {
  const q = useQuery({
    queryKey: ["app", "status"],
    queryFn: async () => {
      const res = await fetch("/_api/app/status", { cache: "no-store" });
      if (!res.ok) throw new Error("status");
      return superjson.parse<{ on: boolean; message: string }>(await res.text());
    },
    refetchInterval: 90_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 20_000,
    retry: 0,
  });
  return q.data ?? null;
}
