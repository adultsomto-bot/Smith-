import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Gauge, Timer } from "lucide-react";
import { adminReliability } from "../endpoints/admin/reliability_POST.schema";
import { nf, timeAgo } from "../helpers/adminFormat";
import { AdminCard, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminReliability.module.css";

const secs = (ms: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)}s`);
const pct = (part: number, whole: number) => (whole === 0 ? "–" : `${Math.round((part / whole) * 1000) / 10}%`);

const EXPLAIN: Record<string, string> = {
  rate_limit: "The free provider said slow down (too many requests). Smith moves to another one. Fix: spread load (Share the load) or add another free key.",
  auth_or_quota: "A key is wrong, expired, or its free quota is used up. Fix: check that provider's key in Cloudflare, or wait for the daily reset.",
  network: "Smith couldn't reach the provider at all. Usually a short outage; it clears by itself.",
  server: "The provider had an internal error. Smith tries another one. Fix: nothing, unless it keeps happening for one provider.",
  rejected: "The provider refused the request (too long, unsupported file or blocked content). Check the model in Admin → AI.",
  unknown: "No reason was recorded.",
};

/** How well the AI providers are doing: failures, slow starts and questions that got no answer at all. */
export const AdminReliability = () => {
  const q = useQuery({ queryKey: ["admin", "reliability"], queryFn: adminReliability, staleTime: 30_000 });
  if (q.isError) return <ErrorNote message={q.error instanceof Error ? q.error.message : "Couldn't load the report."} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingBlock label="Building the reliability report…" />;

  const maxAttempts = Math.max(1, ...d.hours.map((h) => h.attempts));
  const first = d.hours[0];
  const last = d.hours[d.hours.length - 1];
  const hourLabel = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric" });

  return (
    <div className={styles.stack}>
      <div className={styles.tiles}>
        <StatTile accent icon={<Activity size={17} />} label="Worked, last 24h" value={pct(d.day.attempts - d.day.failed, d.day.attempts)} hint={`${nf.format(d.day.attempts)} provider calls`} />
        <StatTile icon={<Timer size={17} />} label="Usual start time" value={secs(d.day.p50Ms)} hint={`Slow ones: ${secs(d.day.p95Ms)}`} />
        <StatTile icon={<AlertTriangle size={17} />} label="No answer at all" value={nf.format(d.day.noAnswer)} hint={`${nf.format(d.week.noAnswer)} in 7 days`} />
        <StatTile icon={<Gauge size={17} />} label="Worked, 7 days" value={pct(d.week.attempts - d.week.failed, d.week.attempts)} hint={`Usual start ${secs(d.week.p50Ms)}`} />
      </div>

      <AdminCard title="Last 24 hours" subtitle="Each bar is an hour. Red is the part that failed (Smith then tried another provider).">
        {d.hours.length === 0 ? (
          <p className={styles.note}>No AI calls in the last day yet.</p>
        ) : (
          <>
            <div className={styles.bars} role="img" aria-label="Provider calls per hour, with failures in red">
              {d.hours.map((h) => {
                const total = (h.attempts / maxAttempts) * 100;
                const bad = h.attempts ? (h.failed / h.attempts) * total : 0;
                return (
                  <div key={h.hour} className={styles.col} title={`${hourLabel(h.hour)}: ${h.attempts} calls, ${h.failed} failed${h.avgMs ? `, ${secs(h.avgMs)} average` : ""}`}>
                    <div className={styles.failBar} style={{ height: `${bad}%` }} />
                    <div className={styles.okBar} style={{ height: `${Math.max(0, total - bad)}%` }} />
                  </div>
                );
              })}
            </div>
            <div className={styles.axis}>
              <span>{first ? hourLabel(first.hour) : ""}</span>
              <span>{last ? hourLabel(last.hour) : ""}</span>
            </div>
          </>
        )}
      </AdminCard>

      <AdminCard title="Why calls failed" subtitle="Last 7 days.">
        {d.errorKinds.length === 0 ? (
          <p className={styles.note}>No failures. Nice.</p>
        ) : (
          <ul className={styles.list}>
            {d.errorKinds.map((k) => (
              <li key={k.kind} className={styles.item}>
                <div>
                  <strong>{k.kind.replace(/_/g, " ")}</strong>
                  {EXPLAIN[k.kind] && <small style={{ display: "block", opacity: 0.75, fontSize: "0.78rem", marginTop: 2 }}>{EXPLAIN[k.kind]}</small>}
                </div>
                <span>{nf.format(k.count)}</span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminCard title="Slowest to start" subtitle="Last 24 hours: time until the provider began answering.">
        {d.slowest.length === 0 ? (
          <p className={styles.note}>Nothing yet.</p>
        ) : (
          <ul className={styles.list}>
            {d.slowest.map((s, i) => (
              <li key={i} className={styles.item}>
                <strong>
                  {s.provider} · {s.model}
                </strong>
                <span>
                  {secs(s.ms)} · {s.task} · {timeAgo(new Date(s.at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <AdminCard title="Latest failures">
        {d.recentFailures.length === 0 ? (
          <p className={styles.note}>None in the last 7 days.</p>
        ) : (
          <ul className={styles.list}>
            {d.recentFailures.map((f, i) => (
              <li key={i} className={styles.item}>
                <strong>{f.provider === "none" ? "Every provider failed" : `${f.provider} · ${f.model}`}</strong>
                <span>
                  {f.kind ? f.kind.replace(/_/g, " ") : "error"}
                  {f.status ? ` (${f.status})` : ""} · {timeAgo(new Date(f.at))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  );
};
