import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Smile, ThumbsDown, ThumbsUp, MessageSquareText } from "lucide-react";
import { adminFeedback } from "../endpoints/admin_POST.schema";
import { fmtDateTime, fmtShortDay, nf, tzOffsetMinutes } from "../helpers/adminFormat";
import { AdminCard, Avatar, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminFeedback.module.css";

const REASON_NAMES: Record<string, string> = {
  wrong: "Wrong answer",
  unhelpful: "Not helpful",
  too_long: "Too long",
  too_short: "Too short",
  other: "Something else",
  none: "No reason given",
};
const MODE_NAMES: Record<string, string> = { fast: "Fast", deep: "Deep", code: "Code", unknown: "Other" };

const tooltipStyle = {
  background: "var(--popup)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  fontSize: 12,
  color: "var(--foreground)",
  boxShadow: "var(--shadow-md)",
};
const axisTick = { fontSize: 11, fill: "var(--muted-foreground)" };

export const AdminFeedback = () => {
  const tz = tzOffsetMinutes();
  const query = useQuery({
    queryKey: ["admin", "feedback", tz],
    queryFn: () => adminFeedback(tz),
    staleTime: 30_000,
  });

  if (query.isError && !query.data) {
    return <ErrorNote message="Couldn't load feedback." onRetry={() => void query.refetch()} />;
  }
  const f = query.data;
  if (!f) return <LoadingBlock label="Loading feedback…" />;

  const total = f.up + f.down;
  const daily = f.daily.map((d) => ({ ...d, label: fmtShortDay(d.day) }));
  const reasonTotal = f.byReason.reduce((s, r) => s + r.count, 0);

  return (
    <div className={styles.stack}>
      <div className={styles.tiles}>
        <StatTile
          accent
          icon={<Smile size={17} />}
          label="Happy with Smith"
          value={f.satisfaction === null ? "–" : `${f.satisfaction}%`}
          hint={total > 0 ? `of ${nf.format(total)} ratings, last 90 days` : "No ratings yet"}
        />
        <StatTile icon={<ThumbsUp size={17} />} label="Thumbs up" value={nf.format(f.up)} hint="Replies people liked" />
        <StatTile icon={<ThumbsDown size={17} />} label="Thumbs down" value={nf.format(f.down)} hint="Replies to improve" />
        <StatTile
          icon={<MessageSquareText size={17} />}
          label="Rated replies"
          value={nf.format(total)}
          hint="Only the rating is saved, never the chat"
        />
      </div>

      <div className={styles.grid2}>
        <AdminCard title="Ratings per day" subtitle="Last 14 days">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--accent)", opacity: 0.5 }} />
                <Bar dataKey="up" name="Thumbs up" stackId="r" fill="var(--chart-color-1)" />
                <Bar dataKey="down" name="Thumbs down" stackId="r" fill="var(--chart-color-4)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>

        <AdminCard title="Why replies were disliked" subtitle="What people said went wrong">
          {f.byReason.length === 0 ? (
            <EmptyNote>No thumbs down yet. Reasons will show here.</EmptyNote>
          ) : (
            <ul className={styles.bars}>
              {f.byReason.map((r) => {
                const pct = reasonTotal > 0 ? Math.round((r.count / reasonTotal) * 100) : 0;
                return (
                  <li key={r.reason} className={styles.barRow}>
                    <span className={styles.barName}>{REASON_NAMES[r.reason] ?? r.reason}</span>
                    <span className={styles.barTrack}>
                      <span className={styles.barFill} style={{ width: `${Math.max(pct, 4)}%` }} />
                    </span>
                    <span className={styles.barValue}>{nf.format(r.count)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>
      </div>

      <div className={styles.grid2}>
        <AdminCard title="Ratings by mode" subtitle="Which kind of answer people like most">
          {f.byMode.length === 0 ? (
            <EmptyNote>Nothing rated yet.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {f.byMode.map((m) => (
                <li key={m.mode} className={styles.listRow}>
                  <strong className={styles.modeName}>{MODE_NAMES[m.mode] ?? m.mode}</strong>
                  <span className={styles.meta}>
                    {nf.format(m.up)} up · {nf.format(m.down)} down
                    {m.up + m.down > 0 ? ` · ${Math.round((m.up / (m.up + m.down)) * 100)}% happy` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Ratings by model" subtitle="A model with many thumbs-down (over 35%, from 8 ratings) is used a little less">
          {f.byModel.length === 0 ? (
            <EmptyNote>Fills in as people rate new replies.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {f.byModel.map((m) => (
                <li key={`${m.provider}/${m.model}`} className={styles.listRow}>
                  <strong className={styles.modeName}>{m.provider}: {m.model}</strong>
                  <span className={styles.meta}>
                    {nf.format(m.up)} up · {nf.format(m.down)} down
                    {m.up + m.down > 0 ? ` · ${Math.round((m.up / (m.up + m.down)) * 100)}% happy` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Latest ratings">
          {f.recent.length === 0 ? (
            <EmptyNote>Ratings will appear here as people react to replies.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {f.recent.slice(0, 10).map((r, i) => (
                <li key={`${new Date(r.at).getTime()}-${i}`} className={styles.listRow}>
                  <Avatar name={r.name ?? "?"} />
                  <span className={styles.who}>
                    <strong>{r.name ?? "Deleted user"}</strong>
                    <small>
                      {r.rating === 1 ? "Thumbs up" : `Thumbs down${r.reason ? ` · ${REASON_NAMES[r.reason] ?? r.reason}` : ""}`}
                      {r.mode ? ` · ${MODE_NAMES[r.mode] ?? r.mode}` : ""}
                    </small>
                  </span>
                  <span className={`${styles.rate} ${r.rating === 1 ? styles.rateUp : styles.rateDown}`}>
                    {r.rating === 1 ? <ThumbsUp size={14} /> : <ThumbsDown size={14} />}
                  </span>
                  <span className={styles.meta}>{fmtDateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>
    </div>
  );
};

