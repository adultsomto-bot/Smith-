import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/** A slim notice at the top while the phone has no internet. Chats stay safe on the device. */
export const OfflineBar = () => {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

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

