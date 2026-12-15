import { useCallback, useEffect, useState } from "react";
import { Link2, Trash2 } from "lucide-react";
import { postChatShare } from "../endpoints/share/chat_POST.schema";
import type { MyShare } from "../helpers/sharedChats";
import { toast } from "../helpers/toast";
import { Button } from "./Button";

/** The person's own public chat links, so they can be copied or switched off from any phone. */
export const SharedLinksList = () => {
  const [items, setItems] = useState<MyShare[] | null>(null);
  const load = useCallback(() => {
    postChatShare<{ items: MyShare[] }>({ op: "mine" })
      .then((r) => setItems(r.items))
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  if (!items || items.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
      <strong style={{ fontSize: "0.9rem" }}>Chats you shared by link</strong>
      {items.map((s) => (
        <div key={s.code} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <Link2 size={15} />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {s.title} <small style={{ opacity: 0.65 }}>· {s.views} view{s.views === 1 ? "" : "s"}</small>
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/shared?c=${s.code}`).then(() => toast.success("Link copied."), () => toast.error("Couldn't copy."))}
          >
            Copy
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Stop sharing"
            onClick={async () => {
              try {
                await postChatShare({ op: "remove", code: s.code });
                toast.success("The link no longer works.");
                load();
              } catch {
                toast.error("Couldn't remove it.");
              }
            }}
          >
            <Trash2 size={15} />
          </Button>
        </div>
      ))}
    </div>
  );
};
