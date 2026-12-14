import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Switch } from "./Switch";
import { Activity, AlertTriangle, MessageSquare, Radio, UserPlus, Users } from "lucide-react";
import { getImageGen, getLimits, getLive, getPulse, setImageGen } from "../endpoints/admin/monitor_POST.schema";
import { fmtDateTime, nf, timeAgo } from "../helpers/adminFormat";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminMonitor.module.css";

export const Gauge = ({ label, value, max, unit = "", note }: { label: string; value: number; max: number; unit?: string; note?: string }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={styles.gauge}>
      <div className={styles.gaugeTop}>
        <span>{label}</span>
        <span className={styles.num}>
          {nf.format(Math.round(value * 10) / 10)}
          {unit} / {nf.format(max)}
          {unit} ({Math.round(pct)}%)
        </span>
      </div>
      <div className={styles.track} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={`${styles.fill} ${pct >= 90 ? styles.danger : pct >= 70 ? styles.warn : ""}`} style={{ width: `${Math.max(pct, 1)}%` }} />
      </div>
      {note && <span className={styles.sub}>{note}</span>}
    </div>
  );
};

const ImageCard = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "imageGen"], queryFn: getImageGen, refetchInterval: 30_000 });
  const m = useMutation({ mutationFn: setImageGen, onSuccess: (d) => qc.setQueryData(["admin", "imageGen"], d) });
  const d = q.data;
  return (
    <AdminCard
      title="AI pictures"
      subtitle="Smith draws and edits pictures with Cloudflare's free image model (about 100 of Cloudflare's 10,000 free daily units each). Each person gets a few a day; the daily total for everyone is capped so the free allowance lasts."
      action={d ? <Switch checked={d.enabled} disabled={m.isPending} onCheckedChange={(v) => m.mutate({ enabled: v })} aria-label="Allow Smith to draw pictures" /> : undefined}
    >
      {q.isError || m.isError ? <ErrorNote message="Couldn't load or save the picture settings." onRetry={() => void q.refetch()} /> : !d ? <LoadingBlock /> : (
        <div className={styles.stack}>
          {!d.configured && <span className={`${styles.pill} ${styles.pillBad}`}>Cloudflare keys missing</span>}
          <Gauge label="Pictures drawn today" value={d.usedToday} max={d.cap} note={`${d.peopleToday} people today · ${d.week} in the last 7 days · ${d.perUser} per person per day`} />
          <div className={styles.row}>
            <span>Daily total for everyone: <strong>{d.cap}</strong></span>
            <span>
              <button type="button" disabled={m.isPending || d.cap <= 0} onClick={() => m.mutate({ cap: Math.max(0, d.cap - 5) })}>-5</button>{" "}
              <button type="button" disabled={m.isPending || d.cap >= 500} onClick={() => m.mutate({ cap: Math.min(500, d.cap + 5) })}>+5</button>
            </span>
          </div>
        </div>
      )}
    </AdminCard>
  );
};

const LimitsCard = () => {
  const q = useQuery({ queryKey: ["admin", "limits"], queryFn: getLimits, refetchInterval: 120_000 });
  const d = q.data;
  const hrs = d ? Math.floor(d.resetsInMinutes / 60) : 0;
  return (
    <AdminCard title="Free limits today" subtitle="How much of each free service's day has been used. The guides are rough: providers change them. Everything resets at midnight (Lagos).">
      {q.isError ? <ErrorNote message="Couldn't read today's usage." onRetry={() => void q.refetch()} /> : !d ? <LoadingBlock /> : (
        <div className={styles.stack}>
          {d.rows.length === 0 && <EmptyNote>No AI requests yet today.</EmptyNote>}
          {d.rows.map((r) => {
            const pct = r.guide ? Math.round((r.used / r.guide) * 100) : null;
            return (
              <div key={r.provider} className={styles.row}>
                <span>{r.provider}</span>
                <span className={`${styles.pill} ${pct !== null && pct >= 80 ? styles.pillBad : styles.pillOk}`}>
                  {nf.format(r.used)}{r.guide ? ` of about ${nf.format(r.guide)}` : ""}{r.failed ? ` · ${r.failed} failed` : ""}
                </span>
              </div>
            );
          })}
          <div className={styles.row}>
            <span>AI pictures</span>
            <span className={styles.pill}>{d.images.used} of {d.images.cap} · about {nf.format(d.images.neuronsGuess)} of Cloudflare's 10,000 daily points</span>
          </div>
          <EmptyNote>Resets in about {hrs}h {d.resetsInMinutes % 60}m.</EmptyNote>
        </div>
      )}
    </AdminCard>
  );
};

const PulseCard = () => {
  const q = useQuery({ queryKey: ["admin", "pulse"], queryFn: getPulse, refetchInterval: 60_000 });
  const d = q.data;
  const missing = d?.secrets.filter((x) => !x.set) ?? [];
  return (
    <AdminCard title="System pulse" subtitle="How fast Smith's parts are answering right now, and what is waiting.">
      {q.isError ? <ErrorNote message="Couldn't read the system pulse." onRetry={() => void q.refetch()} /> : !d ? <LoadingBlock /> : (
        <div className={styles.stack}>
          <div className={styles.tiles}>
            <StatTile label="Database" value={`${d.dbMs} ms`} hint={d.dbMs > 400 ? "Slow: Neon may be waking up" : "Answering quickly"} />
            <StatTile label="Voice replies (24h)" value={d.voiceReplyMs ? `${(d.voiceReplyMs / 1000).toFixed(1)} s` : "–"} hint="Average time the AI takes to start a voice reply" />
            <StatTile label="Study mode today" value={`${nf.format(d.study.setsToday)} sets`} hint={`${nf.format(d.study.activePlayers)} students active in 2 days · ${nf.format(d.study.remindersOn)} with reminders on`} />
            <StatTile label="Reminders waiting" value={nf.format(d.reminders.pending)} hint={d.reminders.overdue ? `${d.reminders.overdue} overdue, sent on the next hourly run` : "None overdue"} />
          </div>
          {d.providers.length > 0 && (
            <div className={styles.stack}>
              {d.providers.map((p) => (
                <div key={p.name} className={styles.row}>
                  <span>{p.name}</span>
                  <span className={`${styles.pill} ${p.fail > p.ok ? styles.pillBad : styles.pillOk}`}>{p.ok} ok · {p.fail} failed{p.ms ? ` · ${(p.ms / 1000).toFixed(1)} s` : ""}</span>
                </div>
              ))}
            </div>
          )}
          {d.slowestProvider && d.slowestProvider.ms > 4000 && <EmptyNote>{d.slowestProvider.name} is the slowest right now ({(d.slowestProvider.ms / 1000).toFixed(1)} s average).</EmptyNote>}
          {missing.length > 0 && <EmptyNote>Not set in Cloudflare: {missing.map((x) => x.name).join(", ")}</EmptyNote>}
        </div>
      )}
    </AdminCard>
  );
};

/** What is happening right now, refreshed every 20 seconds, plus how close the free limits are. */
export const AdminLive = () => {
  const q = useQuery({ queryKey: ["admin", "live"], queryFn: getLive, refetchInterval: 20_000, staleTime: 10_000 });
  if (q.isError) return <ErrorNote message={q.error instanceof Error ? q.error.message : "Couldn't load the live view."} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingBlock label="Loading the live view…" />;
  const maxMsg = Math.max(1, ...d.hourly.map((h) => h.messages));
  const failRate = d.aiCalls1h > 0 ? Math.round((d.errors1h / d.aiCalls1h) * 100) : 0;
  const backupAgeDays = d.lastBackupAt ? (Date.now() - new Date(d.lastBackupAt).getTime()) / 86_400_000 : null;

  return (
    <div className={styles.stack}>
      <span className={styles.live}>
        <span className={styles.dot} aria-hidden="true" /> Live · updated {timeAgo(d.at)}
      </span>
      <div className={styles.tiles}>
        <StatTile accent icon={<Radio size={17} />} label="Online now" value={nf.format(d.activeNow)} hint={`${nf.format(d.active1h)} in the last hour`} />
        <StatTile icon={<MessageSquare size={17} />} label="Messages, last hour" value={nf.format(d.messages1h)} hint={`${nf.format(d.messages24h)} in 24 hours`} />
        <StatTile icon={<Users size={17} />} label="Active, 24 hours" value={nf.format(d.active24h)} hint={`${nf.format(d.totalUsers)} users in total`} />
        <StatTile icon={<UserPlus size={17} />} label="New users" value={nf.format(d.signups24h)} hint={`${nf.format(d.signups7d)} this week`} />
        <StatTile icon={<AlertTriangle size={17} />} label="AI failures, last hour" value={`${nf.format(d.errors1h)}`} hint={d.aiCalls1h ? `${failRate}% of ${nf.format(d.aiCalls1h)} calls` : "No AI calls yet"} />
        <StatTile icon={<Activity size={17} />} label="Usual AI speed" value={d.aiAvgMs1h ? `${(d.aiAvgMs1h / 1000).toFixed(1)}s` : "–"} hint="Last hour" />
        <StatTile label="Unread inbox" value={nf.format(d.inboxNew)} hint="Support messages" />
        <StatTile label="Paused accounts" value={nf.format(d.suspended)} hint="Suspended users" />
      </div>

      <AdminCard title="Messages per hour" subtitle="The last 24 hours, in your time">
        <div className={styles.bars} role="img" aria-label="Messages per hour">
          {d.hourly.map((h) => (
            <div key={h.hour} className={styles.col} title={`${new Date(h.hour).toLocaleTimeString([], { hour: "numeric" })}: ${h.messages} messages, ${h.users} people`}>
              <div className={styles.bar} style={{ height: `${Math.max((h.messages / maxMsg) * 100, 2)}%` }} />
            </div>
          ))}
        </div>
        <div className={styles.axis}>
          <span>{new Date(d.hourly[0].hour).toLocaleTimeString([], { hour: "numeric" })}</span>
          <span>now</span>
        </div>
      </AdminCard>

      <PulseCard />

      <LimitsCard />

      <ImageCard />

      <AdminCard title="Free limits" subtitle="How close Smith is to the free allowances. Nothing here can cost money.">
        <div className={styles.stack}>
          <Gauge label="Database space" value={d.dbMb} max={d.dbLimitMb} unit=" MB" note="Neon free plan" />
          <Gauge label="Natural voice (Groq), today" value={d.voice.groqToday} max={d.voice.groqLimit} note={`${d.voice.usersToday} people used voice today`} />
          <Gauge label="Backup voice (Cloudflare), today" value={d.voice.cloudflareNeuronsToday} max={d.voice.cloudflareLimit} />
          <div className={styles.row}>
            <span>Saved answers (cache)</span>
            <span className={styles.num}>{nf.format(d.cache.entries)} stored · used {nf.format(d.cache.hits)} times</span>
          </div>
          <div className={styles.row}>
            <span>Last backup</span>
            <span className={`${styles.pill} ${backupAgeDays == null || backupAgeDays > 8 ? styles.pillBad : styles.pillOk}`}>{d.lastBackupAt ? timeAgo(d.lastBackupAt) : "none yet"}</span>
          </div>
        </div>
      </AdminCard>

      {d.searchProblem && (
        <AdminCard title="Web search" subtitle="Smith's live search has had trouble. Backup searches (DuckDuckGo, Wikipedia, and Tavily if you add TAVILY_API_KEY) take over automatically.">
          <div className={styles.row}>
            <span>{d.searchProblem.text}</span>
            <span className={styles.sub}>{timeAgo(d.searchProblem.at)}</span>
          </div>
        </AdminCard>
      )}

      <AdminCard title="Recent AI problems" subtitle="Failed calls in the last 24 hours">
        {d.problems.length === 0 ? (
          <EmptyNote>No failures. Everything is answering.</EmptyNote>
        ) : (
          <ul className={styles.list}>
            {d.problems.map((p, i) => (
              <li key={i} className={styles.item}>
                <span className={styles.itemMain}>
                  <strong>{p.provider}</strong> · {p.model}
                  <span className={styles.sub}> · {p.kind ?? "error"}{p.status ? ` (${p.status})` : ""}</span>
                </span>
                <span className={styles.sub}>{fmtDateTime(p.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminCard title="Biggest tables" subtitle="Where the database space goes">
        <ul className={styles.list}>
          {d.tables.map((t) => (
            <li key={t.name} className={styles.item}>
              <span className={styles.itemMain}>{t.name}</span>
              <span className={styles.num}>{nf.format(t.rows)} rows · {t.mb} MB</span>
            </li>
          ))}
        </ul>
      </AdminCard>
    </div>
  );
};
