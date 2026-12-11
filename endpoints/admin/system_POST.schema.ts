import superjson from "superjson";

export interface SecretCheck {
  name: string;
  what: string;
  state: "set" | "missing";
  /** true when Smith cannot work properly without it */
  required: boolean;
}

export interface SystemInfo {
  secrets: SecretCheck[];
  /** Names found on the Worker that Smith does not recognise, with a guess at what was meant. */
  unrecognised: { name: string; didYouMean: string | null }[];
  providerKeys: { provider: string; keys: number }[];
  database: { sizeMb: number; users: number; syncedChatUsers: number; savedMemoryUsers: number; watchedPages: number; pushDevices: number; events: number };
  cron: { lastRunAt: number | null; lastCron: string | null };
  email: { configured: boolean };
  browser: { configured: boolean; usedToday: number; dailyCap: number };
  pushKeysReady: boolean;
  checkedAt: number;
}

export const adminSystem = async (): Promise<SystemInfo> => {
  const result = await fetch(`/_api/admin/system`, {
    method: "POST",
    body: superjson.stringify({}),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "Couldn't load the system check.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      message = `The server did not answer properly (code ${result.status}). It may be busy; try again in a moment.`;
    }
    throw new Error(message);
  }
  return superjson.parse<SystemInfo>(await result.text());
};
