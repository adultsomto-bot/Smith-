import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { postAppOpen, type OutputType } from "../endpoints/app/open_POST.schema";
import { useAuth } from "./useAuth";
import { getDeviceId } from "./deviceId";

/**
 * The owner's live settings (announcement, maintenance, limits, switches). Reading them is also
 * how a visit is counted for the admin dashboard: once per person per visit, never on a timer.
 * The same answer carries two small numbers for the signed-in person: unread developer replies
 * and how many messages they have sent today.
 */
function useAppOpen() {
  const { authState } = useAuth();
  const userId = authState.type === "authenticated" ? authState.user.id : null;

  const query = useQuery({
    queryKey: ["app", "config", userId],
    queryFn: () => postAppOpen({ deviceId: getDeviceId() }),
    // Wait until we know who is visiting, so a signed-in visit is not counted as a guest one.
    enabled: authState.type !== "loading",
    // Kept long on purpose: every refresh touches the database, and chat itself enforces the owner's rules.
    staleTime: 15 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  return { data: query.data ?? null, userId };
}

export function useAppConfig() {
  return useAppOpen().data?.settings ?? null;
}

/** Counters that change while Smith is open, plus a way to update them without asking the server again. */
export function useAppExtras() {
  const { data, userId } = useAppOpen();
  const queryClient = useQueryClient();

  const patch = useCallback(
    (change: (current: OutputType) => Partial<OutputType>) => {
      queryClient.setQueryData<OutputType>(["app", "config", userId], (current) =>
        current ? { ...current, ...change(current) } : current,
      );
    },
    [queryClient, userId],
  );

  return {
    unreadReplies: data?.unreadReplies ?? 0,
    messagesToday: data?.messagesToday ?? 0,
    dailyLimit: data?.settings.dailyMessageLimit ?? 0,
    countOneMessage: useCallback(() => patch((c) => ({ messagesToday: c.messagesToday + 1 })), [patch]),
    clearUnreadReplies: useCallback(() => patch(() => ({ unreadReplies: 0 })), [patch]),
  };
}

