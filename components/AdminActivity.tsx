import { useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, ChevronLeft, ChevronRight, Clock, Eye, MessageSquare, UserX } from "lucide-react";
import { adminActivity } from "../endpoints/admin_POST.schema";
import { fmtDayLong, fmtTime, hourLabel, nf, tzOffsetMinutes } from "../helpers/adminFormat";
import { Button } from "./Button";
import { AdminCard, Avatar, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminActivity.module.css";

const MAX_TIMES = 14;

export const AdminActivity = () => {
  const [dayOffset, setDayOffset] = useState(0);
  const tz = tzOffsetMinutes();

  const query = useQuery({
    queryKey: ["admin", "activity", dayOffset, tz],
    queryFn: () => adminActivity(tz, dayOffset),
    placeholderData: keepPreviousData,
  });
  const data = query.data;

  const hours = useMemo(() => {
    const counts = new Array<number>(24).fill(0);
    if (data) {
      for (const row of data.rows) for (const v of row.visits) counts[new Date(v).getHours()]++;
      for (const g of data.guestTimes) counts[new Date(g).getHours()]++;
    }
    return counts.map((visits, h) => ({ label: hourLabel(h), visits }));
  }, [data]);

  const isToday = dayOffset === 0;

  return (
    <div className={styles.stack}>
      <AdminCard
        title="Daily activity"
        subtitle="See how many people used Smith on a day, and the times each person visited."
        action={
          <div className={styles.nav}>
            <Button
              variant="outline"
              size="icon-md"
              shape="pill"
              aria-label="Previous day"
              disabled={dayOffset <= -90}
              onClick={() => setDayOffset((d) => d - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-md"
              shape="pill"
              aria-label="Next day"
              disabled={isToday}
              onClick={() => setDayOffset((d) => Math.min(0, d + 1))}
            >
              <ChevronRight />
            </Button>
          </div>
        }
      >
        <div className={styles.dayRow}>
          <strong className={styles.dayLabel}>{data ? fmtDayLong(data.dayStart) : "Loading…"}</strong>
          {!isToday && (
            <Button variant="ghost" size="sm" shape="pill" onClick={() => setDayOffset(0)}>
              Jump to today
            </Button>
          )}
          {isToday && <span className={styles.todayTag}>Today</span>}
        </div>
      </AdminCard>

      {query.isError && !data && (
        <ErrorNote message="Couldn't load the activity." onRetry={() => void query.refetch()} />
      )}
      {!data && !query.isError && <LoadingBlock label="Loading activity…" />}

      {data && (
        <>
          <div className={styles.tiles}>
            <StatTile accent icon={<Activity size={17} />} label="Active users" value={nf.format(data.activeUsers)} hint="Signed-in people" />
            <StatTile icon={<Eye size={17} />} label="Visits" value={nf.format(data.totalVisits)} hint="Times Smith was opened" />
            <StatTile icon={<MessageSquare size={17} />} label="Messages" value={nf.format(data.totalMessages)} hint="Sent to Smith" />
            <StatTile icon={<UserX size={17} />} label="Guest visits" value={nf.format(data.guestVisits)} hint="Not signed in" />
          </div>

          <AdminCard title="Visits by hour" subtitle="Your local time">
            <div className={styles.chart}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hours} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} interval={3} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popup)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      fontSize: 12,
                      color: "var(--foreground)",
                    }}
                    cursor={{ fill: "var(--accent)", opacity: 0.5 }}
                  />
                  <Bar dataKey="visits" name="Visits" fill="var(--chart-color-1)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AdminCard>

          <AdminCard title="Who visited and when" subtitle="Every time a person opened Smith that day">
            {data.rows.length === 0 && data.guestTimes.length === 0 ? (
              <EmptyNote>Nobody opened Smith on this day.</EmptyNote>
            ) : (
              <ul className={styles.people}>
                {data.rows.map((row) => {
                  const shown = row.visits.slice(-MAX_TIMES);
                  const hidden = row.visits.length - shown.length;
                  return (
                    <li key={row.userId} className={styles.person}>
                      <Avatar name={row.name} size={40} />
                      <div className={styles.personBody}>
                        <div className={styles.personTop}>
                          <strong>{row.name}</strong>
                          <span className={styles.personMeta}>
                            {row.visits.length} {row.visits.length === 1 ? "visit" : "visits"} · {row.messages}{" "}
                            {row.messages === 1 ? "message" : "messages"} · last seen {fmtTime(row.lastAt)}
                          </span>
                        </div>
                        <small className={styles.email}>{row.email}</small>
                        {row.visits.length > 0 ? (
                          <div className={styles.times}>
                            <Clock size={13} className={styles.clock} />
                            {hidden > 0 && <span className={styles.more}>+{hidden} earlier</span>}
                            {shown.map((v, i) => (
                              <span key={`${new Date(v).getTime()}-${i}`} className={styles.time}>
                                {fmtTime(v)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <small className={styles.email}>Was active without a recorded visit today.</small>
                        )}
                      </div>
                    </li>
                  );
                })}
                {data.guestTimes.length > 0 && (
                  <li className={styles.person}>
                    <Avatar name="G" size={40} />
                    <div className={styles.personBody}>
                      <div className={styles.personTop}>
                        <strong>Guests (not signed in)</strong>
                        <span className={styles.personMeta}>{data.guestVisits} visits</span>
                      </div>
                      <div className={styles.times}>
                        <Clock size={13} className={styles.clock} />
                        {data.guestTimes.slice(-MAX_TIMES).map((v, i) => (
                          <span key={`${new Date(v).getTime()}-${i}`} className={styles.time}>
                            {fmtTime(v)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </li>
                )}
              </ul>
            )}
          </AdminCard>
        </>
      )}
    </div>
  );
};

