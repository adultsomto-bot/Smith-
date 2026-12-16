import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useQuery } from "@tanstack/react-query";
import { getWeek, getUsage } from "../endpoints/admin/monitor_POST.schema";
import { Activity, Eye, LogIn, MessageSquare, Percent, TrendingUp, UserPlus, Users } from "lucide-react";
import type { AdminStats } from "../endpoints/admin_POST.schema";
import { fmtDateTime, fmtShortDay, hourLabel, nf, timeAgo } from "../helpers/adminFormat";
import { AdminCard, Avatar, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminOverview.module.css";

interface AdminOverviewProps {
  stats: AdminStats | undefined;
  error: string | null;
  onRetry: () => void;
}

const tooltipStyle = {
  background: "var(--popup)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  fontSize: 12,
  color: "var(--foreground)",
  boxShadow: "var(--shadow-md)",
};
const axisTick = { fontSize: 11, fill: "var(--muted-foreground)" };

const MODE_NAMES: Record<string, string> = { fast: "Fast", deep: "Deep", code: "Code", unknown: "Other" };
const ACTION_NAMES: Record<string, string> = {
  shorter: "Quick action: Shorter",
  simpler: "Quick action: Simpler",
  detailed: "Quick action: More detail",
  translate: "Quick action: Translate",
  voice: "Voice call turn",
  continue: "Quick action: Continue",
};

const delta = (n: { now: number; before: number }) => {
  if (n.before === 0) return n.now > 0 ? "new" : "same as before";
  const p = Math.round(((n.now - n.before) / n.before) * 100);
  return p === 0 ? "same as before" : `${p > 0 ? "+" : ""}${p}% vs the week before`;
};

const FEATURE_NAMES: Record<string, string> = { "voice-call": "Voice calls", "study-mode": "Study mode" };
const UsageCard = () => {
  const q = useQuery({ queryKey: ["admin", "usage"], queryFn: getUsage, refetchInterval: 300_000 });
  const rows = q.data ?? [];
  const max = Math.max(1, ...rows.map((r) => r.people));
  return (
    <AdminCard title="Features used this week" subtitle="People who opened each part, last 7 days">
      {!q.data ? (
        <EmptyNote>{q.isError ? "Couldn't load feature usage." : "Loading…"}</EmptyNote>
      ) : rows.length === 0 ? (
        <EmptyNote>Nothing counted yet. It fills in as people use the tools.</EmptyNote>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.slice(0, 12).map((r) => (
            <div key={r.feature} style={{ display: "grid", gap: 3 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>{FEATURE_NAMES[r.feature] ?? r.feature.replace(/-/g, " ")}</span>
                <strong>{nf.format(r.people)}</strong>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: "rgba(127,127,127,.18)" }}>
                <div style={{ height: 6, borderRadius: 3, width: `${(r.people / max) * 100}%`, background: "var(--primary, #38bdf8)" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminCard>
  );
};

const WeekCard = () => {
  const q = useQuery({ queryKey: ["admin", "week"], queryFn: getWeek, refetchInterval: 300_000 });
  const w = q.data;
  return (
    <AdminCard title="This week" subtitle="Last 7 days compared with the 7 days before">
      {!w ? (
        <EmptyNote>{q.isError ? "Couldn't load the weekly summary." : "Loading…"}</EmptyNote>
      ) : (
        <ul className={styles.weekList}>
          <li><strong>{nf.format(w.newUsers.now)}</strong> new people joined <small>{delta(w.newUsers)}</small></li>
          <li><strong>{nf.format(w.activeUsers.now)}</strong> people used Smith <small>{delta(w.activeUsers)}</small></li>
          <li><strong>{nf.format(w.messages.now)}</strong> messages sent <small>{delta(w.messages)}</small></li>
          <li><strong>{nf.format(w.studySets.now)}</strong> Study mode sets made <small>{delta(w.studySets)}</small></li>
          <li>
            <strong>{w.thumbsUp + w.thumbsDown > 0 ? `${Math.round((w.thumbsUp / (w.thumbsUp + w.thumbsDown)) * 100)}%` : "–"}</strong> happy with replies
            <small>{nf.format(w.thumbsUp)} thumbs up, {nf.format(w.thumbsDown)} down</small>
          </li>
          <li>
            <strong>{w.aiCalls > 0 ? `${Math.round(((w.aiCalls - w.aiFailures) / w.aiCalls) * 100)}%` : "–"}</strong> of AI calls worked
            <small>{w.worstProvider ? `Most trouble: ${w.worstProvider.provider} (${w.worstProvider.failRate}% failed of ${nf.format(w.worstProvider.calls)})` : "No provider had real trouble"}</small>
          </li>
        </ul>
      )}
    </AdminCard>
  );
};

export const AdminOverview = ({ stats, error, onRetry }: AdminOverviewProps) => {
  if (!stats) {
    return error ? <ErrorNote message={error} onRetry={onRetry} /> : <LoadingBlock label="Loading your dashboard…" />;
  }

  const t = stats.totals;
  const avg = t.users > 0 ? (t.messages / t.users).toFixed(1) : "0";
  const conversion = t.visitors > 0 ? `${Math.min(100, Math.round((t.users / t.visitors) * 100))}%` : "–";

  const daily = stats.daily.map((d) => ({ ...d, label: fmtShortDay(d.day) }));
  const hours = stats.hours.map((n, h) => ({ hour: h, label: hourLabel(h), opens: n }));
  const modeTotal = stats.modes.reduce((sum, m) => sum + m.count, 0);

  return (
    <div className={styles.stack}>
      {error && <ErrorNote message={error} onRetry={onRetry} />}
      <WeekCard />
      <UsageCard />

      <div className={styles.tiles}>
        <StatTile
          accent
          icon={<Users size={17} />}
          label="Registered users"
          value={nf.format(t.users)}
          hint={`+${t.newToday} today · +${t.new7} this week`}
        />
        <StatTile
          icon={<Activity size={17} />}
          label="Active users today"
          value={nf.format(t.dau)}
          hint={`${nf.format(t.wau)} this week · ${nf.format(t.mau)} this month`}
        />
        <StatTile
          icon={<Eye size={17} />}
          label="Opened Smith today"
          value={nf.format(t.visitorsToday)}
          hint={`${nf.format(t.visitors)} devices all time`}
        />
        <StatTile
          icon={<TrendingUp size={17} />}
          label="App opens"
          value={nf.format(t.opens)}
          hint={`${nf.format(t.opensToday)} today`}
        />
        <StatTile
          accent
          icon={<MessageSquare size={17} />}
          label="Messages sent to Smith"
          value={nf.format(t.messages)}
          hint={`${nf.format(t.messagesToday)} today · ${nf.format(t.messages7)} in 7 days`}
        />
        <StatTile icon={<MessageSquare size={17} />} label="Messages per user" value={avg} hint="Average, all time" />
        <StatTile
          icon={<LogIn size={17} />}
          label="Logins today"
          value={nf.format(t.loginsToday)}
          hint={`${t.admins} admin · ${t.suspended} suspended`}
        />
        <StatTile
          icon={<Percent size={17} />}
          label="Visitors with an account"
          value={conversion}
          hint="Accounts compared with devices"
        />
      </div>

      <div className={styles.grid2}>
        <AdminCard title="Messages and app opens" subtitle="Last 14 days">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillMsg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-color-1)" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="var(--chart-color-1)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fillOpen" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-color-2)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--chart-color-2)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="messages" name="Messages" stroke="var(--chart-color-1)" strokeWidth={2.5} fill="url(#fillMsg)" />
                <Area type="monotone" dataKey="opens" name="App opens" stroke="var(--chart-color-2)" strokeWidth={2} fill="url(#fillOpen)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>

        <AdminCard title="Active users per day" subtitle="People who opened Smith or sent a message">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--accent)", opacity: 0.5 }} />
                <Bar dataKey="active" name="Active users" fill="var(--chart-color-1)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="signups" name="New sign-ups" fill="var(--chart-color-4)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>
      </div>

      <div className={styles.grid2}>
        <AdminCard title="When people visit" subtitle="App opens by hour of the day, last 30 days">
          <div className={styles.chartShort}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hours} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval={3} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--accent)", opacity: 0.5 }} />
                <Bar dataKey="opens" name="Opens" fill="var(--chart-color-3)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AdminCard>

        <AdminCard title="How people use Smith" subtitle="Messages by mode">
          {stats.modes.length === 0 ? (
            <EmptyNote>No messages yet. They will show up here as people chat.</EmptyNote>
          ) : (
            <ul className={styles.bars}>
              {stats.modes.map((m) => {
                const pct = modeTotal > 0 ? Math.round((m.count / modeTotal) * 100) : 0;
                return (
                  <li key={m.mode} className={styles.barRow}>
                    <span className={styles.barName}>{MODE_NAMES[m.mode] ?? m.mode}</span>
                    <span className={styles.barTrack}>
                      <span className={styles.barFill} style={{ width: `${Math.max(pct, 3)}%` }} />
                    </span>
                    <span className={styles.barValue}>
                      {nf.format(m.count)} · {pct}%
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>
      </div>

      <div className={styles.grid2}>
        <AdminCard title="Which features people use" subtitle="Last 30 days">
          {stats.features.messages30 === 0 ? (
            <EmptyNote>Feature use will show here as people chat.</EmptyNote>
          ) : (
            <ul className={styles.bars}>
              {[
                { key: "img", name: "Photos sent", n: stats.features.imageMessages30 },
                { key: "web", name: "Web search on", n: stats.features.searchMessages30 },
                ...stats.features.actions30.map((a) => ({
                  key: `a-${a.action}`,
                  name: ACTION_NAMES[a.action] ?? a.action,
                  n: a.count,
                })),
              ].map((row) => {
                const pct = Math.round((row.n / stats.features.messages30) * 100);
                return (
                  <li key={row.key} className={styles.barRow}>
                    <span className={styles.barName}>{row.name}</span>
                    <span className={styles.barTrack}>
                      <span className={styles.barFill} style={{ width: `${Math.max(Math.min(pct, 100), 3)}%` }} />
                    </span>
                    <span className={styles.barValue}>
                      {nf.format(row.n)} · {pct}%
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Reply ratings" subtitle="Last 30 days">
          <ul className={styles.list}>
            <li className={styles.listRow}>
              <span className={styles.who}>
                <strong>Thumbs up</strong>
                <small>Replies people liked</small>
              </span>
              <span className={styles.meta}>{nf.format(stats.features.up30)}</span>
            </li>
            <li className={styles.listRow}>
              <span className={styles.who}>
                <strong>Thumbs down</strong>
                <small>Replies to improve. See the Feedback tab for why.</small>
              </span>
              <span className={styles.meta}>{nf.format(stats.features.down30)}</span>
            </li>
            <li className={styles.listRow}>
              <span className={styles.who}>
                <strong>New messages for you</strong>
                <small>From “Message the developer”. See the Inbox tab.</small>
              </span>
              <span className={styles.meta}>{nf.format(stats.inboxNew)}</span>
            </li>
          </ul>
        </AdminCard>
      </div>

      <div className={styles.grid3}>
        <AdminCard title="Most active users">
          {stats.topUsers.length === 0 ? (
            <EmptyNote>Nobody has sent a message yet.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {stats.topUsers.map((u) => (
                <li key={u.id} className={styles.listRow}>
                  <Avatar name={u.name} />
                  <span className={styles.who}>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </span>
                  <span className={styles.meta}>{nf.format(u.messages)} msgs</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Newest members" action={<UserPlus size={18} className={styles.cardIcon} />}>
          {stats.recentSignups.length === 0 ? (
            <EmptyNote>No accounts yet.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {stats.recentSignups.map((u) => (
                <li key={u.id} className={styles.listRow}>
                  <Avatar name={u.name} />
                  <span className={styles.who}>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </span>
                  <span className={styles.meta}>{timeAgo(u.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Latest visits" subtitle="Who opened Smith, and when">
          {stats.recentVisits.length === 0 ? (
            <EmptyNote>Visits will appear here as people open Smith.</EmptyNote>
          ) : (
            <ul className={styles.list}>
              {stats.recentVisits.slice(0, 8).map((v, i) => (
                <li key={`${new Date(v.at).getTime()}-${i}`} className={styles.listRow}>
                  <Avatar name={v.name ?? "G"} />
                  <span className={styles.who}>
                    <strong>{v.name ?? "Guest"}</strong>
                    <small>{v.email ?? "Not signed in"}</small>
                  </span>
                  <span className={styles.meta}>{fmtDateTime(v.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>
    </div>
  );
};

