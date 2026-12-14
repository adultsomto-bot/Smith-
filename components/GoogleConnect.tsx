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

  const go = (kind: "calendar" | "gmail") => { window.location.href = `/_api/google/connect?kind=${kind}`; };
  const disconnect = () => {
    setBusy(true);
    disconnectGoogleRequest().then(setSt).catch(() => setFailed(true)).finally(() => setBusy(false));
  };

  return (
    <div className={className}>
      <p className={noteClassName}>
        {st.connected
          ? `Connected${st.email ? ` as ${st.email}` : ""}. Calendar: ${st.calendar ? "on" : "off"}. Gmail: ${st.gmail ? "on" : "off"}. Smith never sends an email without showing it to you and getting your yes first.`
          : "Let Smith see your Google Calendar and add events. Gmail is a separate, optional step. You can disconnect any time."}
      </p>
      {!st.connected && (
        <p className={noteClassName}>
          Heads up: Google shows a notice saying Smith isn't verified yet, because Smith is still in testing. It is normal. Tap <b>Advanced</b>, then <b>Go to Smith</b>, then <b>Continue</b>. Smith only asks for what you tick, and you can remove access any time at myaccount.google.com/permissions.
        </p>
      )}
      {(!st.connected || !st.calendar) && <Button onClick={() => go("calendar")}>{st.connected ? "Add Calendar" : "Connect Calendar"}</Button>}
      {(!st.connected || !st.gmail) && (
        <Button variant="outline" onClick={() => go("gmail")}>{st.connected ? "Add Gmail" : "Connect Gmail instead"}</Button>
      )}
      {st.connected && (
        <Button variant="outline" disabled={busy} onClick={disconnect}>
          Disconnect Google
        </Button>
      )}
    </div>
  );
};
