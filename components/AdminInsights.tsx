import { useQuery } from "@tanstack/react-query";
import { getInsights } from "../endpoints/admin/monitor_POST.schema";
import { nf } from "../helpers/adminFormat";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminMonitor.module.css";

const pct = (a: number, b: number) => (b === 0 ? "–" : `${Math.round((a / b) * 100)}%`);

/** Who uses Smith most, whether new people come back, and what time of day it is busiest. */
export const AdminInsights = () => {
  const q = useQuery({ queryKey: ["admin", "insights"], queryFn: getInsights, staleTime: 60_000 });
  if (q.isError) return <ErrorNote message={q.error instanceof Error ? q.error.message : "Couldn't load insights."} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingBlock label="Crunching the numbers…" />;

  const hours = Array.from({ length: 24 }, (_, h) => d.heavyDay.find((x) => x.hour === h)?.messages ?? 0);
  const max = Math.max(1, ...hours);
  const offset = -new Date().getTimezoneOffset() / 60;
  const local = hours.map((_, i) => hours[(((i - offset) % 24) + 24) % 24]);
  const peak = local.indexOf(Math.max(...local));

  return (
    <div className={styles.stack}>
      <div className={styles.tiles}>
        <StatTile accent label="Came back next day" value={pct(d.retention.day1, d.retention.cohort)} hint={`New users from the last 30 days (${nf.format(d.retention.cohort)})`} />
        <StatTile label="Still active after a week" value={pct(d.retention.day7, d.retention.eligible7)} hint={`Out of ${nf.format(d.retention.eligible7)} older sign-ups`} />
        <StatTile label="Gone quiet" value={nf.format(d.inactive14d)} hint="Not seen for 14 days" />
        <StatTile label="Never asked anything" value={nf.format(d.neverMessaged)} hint="Signed up over 2 days ago" />
      </div>

      <AdminCard title="Busiest hours" subtitle={`Messages by time of day, last 14 days. Peak: ${peak}:00 your time`}>
        <div className={styles.bars} role="img" aria-label="Messages by hour of day">
          {local.map((v, h) => (
            <div key={h} className={styles.col} title={`${h}:00 · ${v} messages`}>
              <div className={styles.bar} style={{ height: `${Math.max((v / max) * 100, 2)}%` }} />
            </div>
          ))}
        </div>
        <div className={styles.axis}>
          <span>12am</span>
          <span>6am</span>
          <span>12pm</span>
          <span>6pm</span>
        </div>
      </AdminCard>

      <AdminCard title="Most active people" subtitle="Messages in the last 7 days">
        {d.topUsers.length === 0 ? (
          <EmptyNote>No messages this week yet.</EmptyNote>
        ) : (
          <ul className={styles.list}>
            {d.topUsers.map((u, i) => (
              <li key={u.id} className={styles.item}>
                <span className={styles.itemMain}>
                  {i + 1}. <strong>{u.name}</strong>
                  <span className={styles.sub}> · {u.email}</span>
                </span>
                <span className={styles.num}>{nf.format(u.messages)} · {u.days}d</span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>

      <div className={styles.stack}>
        <AdminCard title="Modes used" subtitle="Last 14 days">
          {d.modes.length === 0 ? <EmptyNote>Nothing yet.</EmptyNote> : (
            <ul className={styles.list}>
              {d.modes.map((m) => (
                <li key={m.mode} className={styles.item}>
                  <span>{m.mode}</span>
                  <span className={styles.num}>{nf.format(m.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
        <AdminCard title="Favourite one-tap actions" subtitle="Last 14 days">
          {d.quickActions.length === 0 ? <EmptyNote>Nothing yet.</EmptyNote> : (
            <ul className={styles.list}>
              {d.quickActions.map((m) => (
                <li key={m.action} className={styles.item}>
                  <span>{m.action}</span>
                  <span className={styles.num}>{nf.format(m.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>
    </div>
  );
};
