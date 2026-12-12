import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { downloadAuditCsv, getAudit, getSecurityEvents } from "../endpoints/admin/monitor_POST.schema";
import { fmtDateTime, nf, timeAgo } from "../helpers/adminFormat";
import { Button } from "./Button";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import { AdminSecurity } from "./AdminSecurity";
import styles from "./AdminMonitor.module.css";

const shortUa = (ua: string | null) => {
  if (!ua) return "Unknown device";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Other";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${br} on ${os}`;
};

/** Sign-in trouble, new devices, who the admins are, and a record of everything admins have done. */
export const AdminSafety = () => {
  const sec = useQuery({ queryKey: ["admin", "secEvents"], queryFn: getSecurityEvents, staleTime: 30_000 });
  const log = useQuery({ queryKey: ["admin", "audit"], queryFn: () => getAudit(100), staleTime: 15_000 });
  const [err, setErr] = useState("");

  return (
    <div className={styles.stack}>
      <AdminSecurity />

      {sec.isError ? (
        <ErrorNote message={sec.error instanceof Error ? sec.error.message : "Couldn't load security events."} onRetry={() => void sec.refetch()} />
      ) : !sec.data ? (
        <LoadingBlock label="Checking sign-in activity…" />
      ) : (
        <>
          <div className={styles.tiles}>
            <StatTile accent label="Failed sign-ins, 24h" value={nf.format(sec.data.failed24h)} hint="Wrong passwords or codes" />
            <StatTile label="Locked right now" value={nf.format(sec.data.lockedNow.length)} hint="5 wrong tries in 15 minutes" />
            <StatTile label="Admins" value={nf.format(sec.data.admins.length)} hint={`${sec.data.totpAdmins} use two-step sign-in`} />
            <StatTile label="Paused accounts" value={nf.format(sec.data.suspended.length)} />
          </div>

          <AdminCard title="Most failed sign-ins" subtitle="Last 24 hours. Many tries on one email can mean someone is guessing passwords.">
            {sec.data.topFailed.length === 0 ? (
              <EmptyNote>No failed sign-ins.</EmptyNote>
            ) : (
              <ul className={styles.list}>
                {sec.data.topFailed.map((f) => (
                  <li key={f.email} className={styles.item}>
                    <span className={styles.itemMain}>
                      {f.email}
                      {sec.data.lockedNow.includes(f.email) && <span className={`${styles.pill} ${styles.pillBad}`}> locked</span>}
                    </span>
                    <span className={styles.sub}>{f.count} tries · {timeAgo(f.lastAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>

          <AdminCard title="New devices this week" subtitle="First time an account signed in from this phone or computer">
            {sec.data.newDevices.length === 0 ? (
              <EmptyNote>No new devices.</EmptyNote>
            ) : (
              <ul className={styles.list}>
                {sec.data.newDevices.map((n, i) => (
                  <li key={i} className={styles.item}>
                    <span className={styles.itemMain}>{n.email}<span className={styles.sub}> · {shortUa(n.userAgent)}</span></span>
                    <span className={styles.sub}>{fmtDateTime(n.firstSeenAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>

          <AdminCard title="Admin accounts" subtitle="Anyone here can see everything. Remove anyone you don't recognise in Users.">
            <ul className={styles.list}>
              {sec.data.admins.map((a) => (
                <li key={a.id} className={styles.item}>
                  <span className={styles.itemMain}>{a.email}</span>
                  <span className={styles.sub}>last sign-in {a.lastLoginAt ? timeAgo(a.lastLoginAt) : "never"}</span>
                </li>
              ))}
            </ul>
          </AdminCard>
        </>
      )}

      <AdminCard
        title="Admin activity log"
        subtitle="Every change made from the dashboard, kept for 6 months"
        action={<Button size="sm" variant="outline" onClick={() => void downloadAuditCsv().catch((e) => setErr((e as Error).message))}>Download CSV</Button>}
      >
        {err && <p className={styles.empty} role="alert">{err}</p>}
        {log.isError ? (
          <ErrorNote message={log.error instanceof Error ? log.error.message : "Couldn't load the log."} onRetry={() => void log.refetch()} />
        ) : !log.data ? (
          <LoadingBlock label="Loading the log…" />
        ) : log.data.length === 0 ? (
          <EmptyNote>Nothing yet. Changes you make from now on will show here.</EmptyNote>
        ) : (
          <ul className={styles.list}>
            {log.data.map((r) => (
              <li key={r.id} className={styles.item}>
                <span className={styles.itemMain}>
                  <strong>{r.action}</strong>
                  {r.target && <span> · {r.target}</span>}
                  <span className={styles.sub}> · by {r.admin}</span>
                  {r.detail && <div className={styles.sub}>{r.detail}</div>}
                </span>
                <span className={styles.sub}>{fmtDateTime(r.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  );
};
