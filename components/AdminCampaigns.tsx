import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { adminContinue } from "../endpoints/admin/push_POST.schema";
import { postCampaigns, type CampaignOverview, type SendResult } from "../endpoints/admin/campaigns_POST.schema";
import { nf } from "../helpers/adminFormat";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock } from "./AdminUi";
import styles from "./AdminCampaigns.module.css";

type Audience = CampaignOverview["audiences"][number]["id"];

const STATUS: Record<string, string> = { scheduled: "Scheduled", sending: "Sending", done: "Sent", cancelled: "Cancelled" };

export const AdminCampaigns = () => {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState<"/" | "/study">("/");
  const [audience, setAudience] = useState<Audience>("all");
  const [at, setAt] = useState("");
  const [confirming, setConfirming] = useState(false);

  const q = useQuery({ queryKey: ["admin", "campaigns"], queryFn: () => postCampaigns<CampaignOverview>({ op: "overview" }), staleTime: 15_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "campaigns"] });

  const send = useMutation({
    mutationFn: async () => {
      const r = await postCampaigns<SendResult>({ op: "send", title: title.trim(), body: body.trim(), url, audience, at: at || null });
      // A notification sent now goes out in small batches; keep asking until every phone has it.
      let pending = r.pending;
      for (let i = 0; pending && i < 200; i++) pending = (await adminContinue()).pending;
      return r;
    },
    onSuccess: () => {
      toast.success(at ? "Scheduled. It will go out at that time." : "Sent.");
      setTitle("");
      setBody("");
      setAt("");
      setConfirming(false);
      refresh();
      qc.invalidateQueries({ queryKey: ["admin", "push"] });
    },
    onError: (e: Error) => {
      setConfirming(false);
      toast.error(e.message);
      refresh();
    },
  });

  const cancel = useMutation({
    mutationFn: (id: number) => postCampaigns({ op: "cancel", id }),
    onSuccess: () => {
      toast.success("Cancelled.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const data = q.data;
  const chosen = data?.audiences.find((a) => a.id === audience);
  const ready = title.trim().length > 0 && body.trim().length > 0;

  return (
    <AdminCard title="Campaigns" subtitle="Aim a notification at one group, now or at a set time">
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error || !data ? (
        <ErrorNote message={(q.error as Error)?.message ?? "Couldn't load campaigns."} onRetry={refresh} />
      ) : (
        <div className={styles.wrap}>
          <label className={styles.field}>
            <span>Who gets it</span>
            <select className={styles.select} value={audience} onChange={(e) => { setAudience(e.target.value as Audience); setConfirming(false); }}>
              {data.audiences.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({nf.format(a.phones)} phones)
                </option>
              ))}
            </select>
            {chosen && (
              <small>
                {chosen.hint} · {nf.format(chosen.people)} people, {nf.format(chosen.phones)} phones
              </small>
            )}
          </label>
          <Input placeholder="Title" value={title} maxLength={60} onChange={(e) => { setTitle(e.target.value); setConfirming(false); }} />
          <Textarea placeholder="Message" value={body} maxLength={180} rows={3} onChange={(e) => { setBody(e.target.value); setConfirming(false); }} />
          <div className={styles.two}>
            <label className={styles.field}>
              <span>Opens</span>
              <select className={styles.select} value={url} onChange={(e) => setUrl(e.target.value as "/" | "/study")}>
                <option value="/">Smith home</option>
                <option value="/study">Study mode</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>Send</span>
              <select className={styles.select} value={at} onChange={(e) => { setAt(e.target.value); setConfirming(false); }}>
                <option value="">Right now</option>
                {data.slots.map((s) => (
                  <option key={s.at} value={s.at}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!confirming ? (
            <Button disabled={!ready || send.isPending} onClick={() => setConfirming(true)}>
              <Megaphone size={16} /> {at ? "Schedule" : "Send"}…
            </Button>
          ) : (
            <div className={styles.confirm}>
              <span>
                {at ? "Schedule" : "Send"} to {chosen ? `${nf.format(chosen.phones)} phones (${chosen.label})` : "this group"}?
              </span>
              <Button disabled={send.isPending} onClick={() => send.mutate()}>
                {send.isPending ? "Working…" : "Yes, go"}
              </Button>
              <Button variant="ghost" disabled={send.isPending} onClick={() => setConfirming(false)}>
                Back
              </Button>
            </div>
          )}

          <h4 className={styles.h}>Recent campaigns</h4>
          {data.campaigns.length === 0 ? (
            <EmptyNote>None yet.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {data.campaigns.map((c) => (
                <li key={c.id} className={styles.item}>
                  <div>
                    <strong>{c.title}</strong>
                    <span>
                      {data.audiences.find((a) => a.id === c.audience)?.label ?? c.audience} · {STATUS[c.status]}
                      {c.status === "scheduled" && c.scheduledFor ? ` · ${new Date(c.scheduledFor).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })}` : ""}
                      {c.status === "done" || c.status === "sending" ? ` · ${nf.format(c.sent)} of ${nf.format(c.total)}${c.failed ? `, ${nf.format(c.failed)} failed` : ""}` : ""}
                    </span>
                  </div>
                  {c.status === "scheduled" && (
                    <Button variant="ghost" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(c.id)}>
                      Cancel
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </AdminCard>
  );
};
