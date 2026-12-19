import { useQuery } from "@tanstack/react-query";
import { adminGrowth } from "../endpoints/admin/growth_POST.schema";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";

const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
const grid2 = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 } as const;
const grid3 = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 } as const;

/** How the number of people is growing, who comes back, and where people drop off. */
export const AdminGrowth = () => {
  const q = useQuery({ queryKey: ["admin", "growth"], queryFn: adminGrowth, refetchInterval: 120_000 });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorNote message="Couldn't load the growth numbers." onRetry={() => void q.refetch()} />;
  const d = q.data;
  const max = Math.max(1, ...d.signups.map((x) => x.n));
  const delta = d.newWeek - d.newPrevWeek;
  const stick = d.active.month > 0 ? Math.round((d.active.today / d.active.month) * 100) : 0;
  const bar = (label: string, n: number, of: number) => (
    <div key={label}>
      <div style={row}><span style={{ fontSize: 14 }}>{label}</span><strong>{n} <span style={{ opacity: 0.6, fontWeight: 400 }}>({of > 0 ? Math.round((n / of) * 100) : 0}%)</span></strong></div>
      <div style={{ height: 8, borderRadius: 999, background: "rgba(127,127,127,.18)", overflow: "hidden", marginTop: 3 }}>
        <div style={{ width: `${of > 0 ? (n / of) * 100 : 0}%`, height: "100%", background: "linear-gradient(90deg, hsl(200 90% 60%), hsl(207 85% 46%))" }} />
      </div>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <AdminCard title="People" subtitle="Students with an account, admins not counted">
        <div style={grid3}>
          <StatTile label="Total" value={String(d.total)} />
          <StatTile label="New this week" value={String(d.newWeek)} hint={`${delta >= 0 ? "+" : ""}${delta} vs last week`} />
          <StatTile label="Active today" value={String(d.active.today)} hint={`${stick}% of the month`} />
        </div>
        <div style={{ ...grid2, marginTop: 10 }}>
          <StatTile label="Active this week" value={String(d.active.week)} />
          <StatTile label="Active this month" value={String(d.active.month)} />
        </div>
      </AdminCard>

      <AdminCard title="New sign-ups, last 30 days" subtitle="Lagos time">
        {d.signups.every((x) => x.n === 0) ? <EmptyNote>No sign-ups in the last 30 days.</EmptyNote> : (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 110 }} role="img" aria-label="Sign-ups per day">
            {d.signups.map((x) => (
              <div key={x.day} title={`${x.day}: ${x.n}`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
                <div style={{ height: `${(x.n / max) * 100}%`, minHeight: x.n ? 3 : 1, borderRadius: 3, background: x.n ? "linear-gradient(180deg, hsl(200 90% 60%), hsl(207 85% 46%))" : "rgba(127,127,127,.25)" }} />
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <AdminCard title="Do people come back?" subtitle="Based on each person's last visit, so it is a close estimate">
        <div style={grid2}>
          <StatTile label="Back the next day" value={d.retention.d1 === null ? "–" : `${d.retention.d1}%`} hint={`of ${d.retention.d1Of} people`} />
          <StatTile label="Back after a week" value={d.retention.d7 === null ? "–" : `${d.retention.d7}%`} hint={`of ${d.retention.d7Of} people`} />
        </div>
      </AdminCard>

      <AdminCard title="Where people drop off">
        <div style={{ display: "grid", gap: 10 }}>
          {bar("Signed up", d.funnel.signedUp, d.funnel.signedUp)}
          {bar("Sent a message", d.funnel.sentMessage, d.funnel.signedUp)}
          {bar("Sent 5 or more messages", d.funnel.used5, d.funnel.signedUp)}
          {bar("Used a tool or feature (30 days)", d.funnel.usedTool, d.funnel.signedUp)}
        </div>
      </AdminCard>

      <AdminCard title="Worth a nudge" subtitle="A notification from the Alerts tab can bring them back">
        <div style={grid2}>
          <StatTile label="Never sent a message" value={String(d.neverChatted)} hint="joined over 3 days ago" />
          <StatTile label="Went quiet" value={String(d.dormant)} hint="chatted before, away 14+ days" />
        </div>
      </AdminCard>
    </div>
  );
};
