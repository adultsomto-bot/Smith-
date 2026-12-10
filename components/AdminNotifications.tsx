import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Send, Smartphone, Globe } from "lucide-react";
import { adminBroadcast, adminPushStats } from "../endpoints/admin/push_POST.schema";
import { DAILY_SLOTS } from "../helpers/dailyMessages";
import { nf } from "../helpers/adminFormat";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminNotifications.module.css";

export const AdminNotifications = () => {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [confirming, setConfirming] = useState(false);

  const stats = useQuery({
    queryKey: ["admin", "push"],
    queryFn: adminPushStats,
    staleTime: 30_000,
  });

  const send = useMutation({
    mutationFn: () => adminBroadcast(title.trim(), body.trim()),
    onSuccess: (r) => {
      toast.success(`Sent to ${nf.format(r.sent)} ${r.sent === 1 ? "phone" : "phones"}`);
      setTitle("");
      setBody("");
      setConfirming(false);
      void qc.invalidateQueries({ queryKey: ["admin", "push"] });
    },
    onError: (err) => {
      setConfirming(false);
      toast.error(err instanceof Error ? err.message : "Couldn't send. Please try again.");
    },
  });

  const s = stats.data;
  const ready = title.trim().length > 0 && body.trim().length > 0;

  return (
    <div className={styles.stack}>
      {stats.isError && !s && <ErrorNote message="Couldn't load notification numbers." onRetry={() => void stats.refetch()} />}
      {!s && !stats.isError && <LoadingBlock label="Loading notifications…" />}

      {s && (
        <div className={styles.tiles}>
          <StatTile accent icon={<BellRing size={17} />} label="Phones with notifications" value={nf.format(s.phones)} hint="Turned them on in Smith" />
          <StatTile icon={<Smartphone size={17} />} label="Installed the app" value={nf.format(s.installed)} hint="Open Smith from the home screen" />
          <StatTile icon={<Globe size={17} />} label="Still in the browser" value={nf.format(s.browser)} hint="Get the install reminder twice a day" />
        </div>
      )}

      <AdminCard title="Send a notification now" subtitle="Goes to every phone that turned notifications on. One a minute at most.">
        <div className={styles.form}>
          <Input
            value={title}
            maxLength={60}
            onChange={(e) => {
              setTitle(e.target.value);
              setConfirming(false);
            }}
            placeholder="Title, for example: New in Smith"
            aria-label="Notification title"
          />
          <Textarea
            value={body}
            maxLength={180}
            rows={3}
            onChange={(e) => {
              setBody(e.target.value);
              setConfirming(false);
            }}
            placeholder="Message people will see on their phone"
            aria-label="Notification message"
          />
          <div className={styles.row}>
            <span className={styles.count}>{body.length}/180</span>
            {confirming ? (
              <Button shape="pill" size="sm" disabled={send.isPending || !ready} onClick={() => send.mutate()}>
                <Send size={14} /> {send.isPending ? "Sending…" : `Yes, send to ${nf.format(s?.phones ?? 0)}`}
              </Button>
            ) : (
              <Button shape="pill" size="sm" disabled={!ready || (s?.phones ?? 0) === 0} onClick={() => setConfirming(true)}>
                <Send size={14} /> Send to everyone
              </Button>
            )}
          </div>
        </div>
      </AdminCard>

      <AdminCard title="Latest scheduled sends" subtitle="The five daily notifications">
        {!s || s.recent.length === 0 ? (
          <EmptyNote>Nothing sent yet. It starts once your cron job is running.</EmptyNote>
        ) : (
          <ul className={styles.list}>
            {s.recent.map((r) => (
              <li key={`${r.day}-${r.slot}`} className={styles.item}>
                <strong>
                  {r.day} · {DAILY_SLOTS[r.slot]?.label ?? `Slot ${r.slot}`}
                </strong>
                <span>
                  {nf.format(r.sent)} sent
                  {r.failed > 0 ? ` · ${nf.format(r.failed)} failed` : ""}
                  {r.removed > 0 ? ` · ${nf.format(r.removed)} removed` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  );
};

