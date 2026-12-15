import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/** A slim notice at the top while the phone has no internet. Chats stay safe on the device. */
export const OfflineBar = () => {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

  // Very slow connections (2G) get a soft heads-up so a slow reply is not mistaken for a broken app.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const c = (navigator as unknown as { connection?: { effectiveType?: string; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void } }).connection;
    if (!c) return;
    const check = () => setSlow(c.effectiveType === "slow-2g" || c.effectiveType === "2g");
    check();
    c.addEventListener?.("change", check);
    return () => c.removeEventListener?.("change", check);
  }, []);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  if (online && slow) {
    return (
      <div role="status" style={{ padding: "6px 14px", fontSize: "0.8rem", textAlign: "center", color: "#16405c", background: "#dff1fc" }}>
        Your connection is very slow, so replies may take a bit longer.
      </div>
    );
  }
  if (online) return null;
  return (
    <div
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: "7px 14px",
        fontSize: "0.85rem",
        fontWeight: 600,
        color: "#5b3a00",
        background: "#ffe3a3",
      }}
    >
      <WifiOff size={15} /> You're offline. Smith needs internet to reply, but your chats are safe.
    </div>
  );
};

