import { useCallback, useEffect, useState } from "react";
import { disconnectGoogleRequest, getGoogleStatus, type GoogleStatus } from "../endpoints/google_POST.schema";
import { Button } from "./Button";

/** Settings block to connect or disconnect the person's own Google account (Calendar and Gmail). */
export const GoogleConnect = ({ className, noteClassName }: { className?: string; noteClassName?: string }) => {
  const [st, setSt] = useState<GoogleStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    getGoogleStatus().then((s) => { setSt(s); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <p className={noteClassName}>Couldn't check your Google connection. Close and reopen settings to try again.</p>;
  if (!st) return <p className={noteClassName}>Checking…</p>;
  if (!st.configured) return <p className={noteClassName}>Google isn't set up on this Smith yet. The owner needs to add the Google keys first.</p>;

  return (
    <div className={className}>
      <p className={noteClassName}>
        {st.connected
          ? `Connected${st.email ? ` as ${st.email}` : ""}. Ask Smith things like "what's on my calendar this week?", "add a study session tomorrow at 4pm", or "find the email from my lecturer". Smith never sends an email without showing it to you and getting your yes first.`
          : "Let Smith read your Google Calendar and Gmail, add calendar events, and send emails you approve. You choose what to allow on Google's screen, and you can disconnect any time."}
      </p>
      {st.connected ? (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            disconnectGoogleRequest().then(setSt).catch(() => setFailed(true)).finally(() => setBusy(false));
          }}
        >
          Disconnect Google
        </Button>
      ) : (
        <Button onClick={() => { window.location.href = "/_api/google/connect"; }}>Connect Google</Button>
      )}
    </div>
  );
};
