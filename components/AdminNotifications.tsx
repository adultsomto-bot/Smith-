import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Send, Smartphone, Globe, FlaskConical } from "lucide-react";
import { adminBroadcast, adminContinue, adminPushStats, adminTestPush, type TestResult } from "../endpoints/admin/push_POST.schema";
import { enablePush } from "../helpers/pushClient";
import { DAILY_SLOTS } from "../helpers/dailyMessages";
import { nf } from "../helpers/adminFormat";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import { AdminCampaigns } from "./AdminCampaigns";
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

  const [progress, setProgress] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  // The first batches go out at once; this keeps asking for the rest until every phone has the notification.
  const send = useMutation({
    mutationFn: async () => {
      let r = await adminBroadcast(title.trim(), body.trim());
      let sent = r.sent;
      let failed = r.failed;
      setProgress(`Sent to ${nf.format(sent)} of ${nf.format(r.total)}…`);
      for (let i = 0; r.pending && i < 200; i++) {
        r = await adminContinue();
        sent += r.sent;
        failed += r.failed;
        setProgress(`Sent to ${nf.format(sent)} of ${nf.format(r.total)}…`);
      }
      return { sent, failed };
    },
    onSuccess: (r) => {
      toast.success(`Sent to ${nf.format(r.sent)} ${r.sent === 1 ? "phone" : "phones"}${r.failed ? ` · ${nf.format(r.failed)} could not be reached` : ""}`);
      setTitle("");
      setBody("");
      setConfirming(false);
      setProgress(null);
      void qc.invalidateQueries({ queryKey: ["admin", "push"] });
    },
    onError: (err) => {
      setConfirming(false);
      setProgress(null);
      toast.error(err instanceof Error ? err.message : "Couldn't send. Please try again.");
    },
  });

  const turnOn = useMutation({
    mutationFn: async () => {
      if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("This browser can't receive notifications. On iPhone, add Smith to the home screen first.");
      }
      await enablePush();
      if (Notification.permission !== "granted") throw new Error("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.");
    },
    onSuccess: () => {
      toast.success("Notifications are on for this device");
      void qc.invalidateQueries({ queryKey: ["admin", "push"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Couldn't turn notifications on."),
  });

  const test = useMutation({
    mutationFn: adminTestPush,
    onSuccess: (r) => setTestResult(r),
    onError: (err) => toast.error(err instanceof Error ? err.message : "The test failed."),
  });

  const s = stats.data;
  const ready = title.trim().length > 0 && body.trim().length > 0;

  return (
    <div className={styles.stack}>
      {stats.isError && !s && <ErrorNote message={stats.error instanceof Error && stats.error.message ? `Couldn't load notification numbers: ${stats.error.message}` : "Couldn't load notification numbers."} onRetry={() => void stats.refetch()} />}
      {!s && !stats.isError && <LoadingBlock label="Loading notifications…" />}

      {s && (
        <div className={styles.tiles}>
          <StatTile accent icon={<BellRing size={17} />} label="Phones with notifications" value={nf.format(s.phones)} hint="Turned them on in Smith" />
          <StatTile icon={<Smartphone size={17} />} label="Installed the app" value={nf.format(s.installed)} hint="Open Smith from the home screen" />
          <StatTile icon={<Globe size={17} />} label="Still in the browser" value={nf.format(s.browser)} hint="Get the install reminder twice a day" />
        </div>
      )}

      <AdminCard
        title="Your own phone first"
        subtitle="Notifications only reach devices that turned them on at this address. Do this on every phone or laptop you want to receive them."
      >
        <div className={styles.form}>
          <div className={styles.row}>
            <Button shape="pill" size="sm" disabled={turnOn.isPending} onClick={() => turnOn.mutate()}>
              <BellRing size={14} /> {turnOn.isPending ? "Turning on…" : "Turn on notifications on this device"}
            </Button>
            <Button variant="secondary" shape="pill" size="sm" disabled={test.isPending} onClick={() => test.mutate()}>
              <FlaskConical size={14} /> {test.isPending ? "Sending test…" : "Send a test to me"}
            </Button>
          </div>
          {testResult && (
            <ul className={styles.list}>
              {testResult.lines.map((l, i) => (
                <li key={i} className={styles.item}>
                  <span>{l}</span>
                </li>
              ))}
            </ul>
          )}
          {s && s.phones === 0 && (
            <p className={styles.count}>
              No phones have notifications on yet. Everyone who used Smith before the move must open Smith at this address and turn notifications on again, because the old subscriptions belonged to the old address.
            </p>
          )}
        </div>
      </AdminCard>

      <AdminCard title="Send a notification now" subtitle="Goes to every phone that turned notifications on. One every few seconds at most.">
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
                <Send size={14} /> {send.isPending ? progress ?? "Sending…" : `Yes, send to ${nf.format(s?.phones ?? 0)}`}
              </Button>
            ) : (
              <Button shape="pill" size="sm" disabled={!ready || (s?.phones ?? 0) === 0} onClick={() => setConfirming(true)}>
                <Send size={14} /> Send to everyone
              </Button>
            )}
          </div>
        </div>
      </AdminCard>

      <AdminCampaigns />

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

