import { useQuery } from "@tanstack/react-query";
import { Database, Users, Eye, BellRing } from "lucide-react";
import { adminSystem } from "../endpoints/admin/system_POST.schema";
import { nf, timeAgo } from "../helpers/adminFormat";
import { AdminCard, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import { AdminSecurity } from "./AdminSecurity";
import styles from "./AdminSystem.module.css";

/** A health check of the Cloudflare side: which secrets are set (names only), what is stored, and whether the cron runs. */
export const AdminSystem = () => {
  const q = useQuery({ queryKey: ["admin", "system"], queryFn: adminSystem, staleTime: 20_000 });
  if (q.isError) return <ErrorNote message={q.error instanceof Error ? q.error.message : "Couldn't run the check."} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingBlock label="Checking Smith's setup…" />;

  const missingRequired = d.secrets.filter((s) => s.required && s.state === "missing");
  const cronAge = d.cron.lastRunAt ? Date.now() - d.cron.lastRunAt : null;

  return (
    <div className={styles.stack}>
      <AdminSecurity />
      <div className={styles.tiles}>
        <StatTile accent icon={<Users size={17} />} label="Accounts" value={nf.format(d.database.users)} hint="Registered users" />
        <StatTile icon={<Database size={17} />} label="Database size" value={`${d.database.sizeMb} MB`} hint="Neon free plan: 0.5 GB" />
        <StatTile icon={<BellRing size={17} />} label="Phones with alerts" value={nf.format(d.database.pushDevices)} hint="Notifications turned on" />
        <StatTile icon={<Eye size={17} />} label="Watched pages" value={nf.format(d.database.watchedPages)} hint="Page watches set by users" />
      </div>

      <AdminCard title="Secrets on the Worker" subtitle="Only names are shown, never the keys. Fix names in Cloudflare → your Worker → Settings → Variables and Secrets.">
        {missingRequired.length > 0 && <p className={`${styles.note} ${styles.bad}`}>Smith cannot work properly until these are added: {missingRequired.map((s) => s.name).join(", ")}.</p>}
        <ul className={styles.list}>
          {d.secrets.map((s) => (
            <li key={s.name} className={styles.item}>
              <span className={styles.text}>
                <strong>{s.name}</strong>
                <span>{s.what}</span>
              </span>
              <span className={`${styles.pill} ${s.state === "set" ? styles.ok : s.required ? styles.bad : styles.warn}`}>{s.state === "set" ? "Set" : s.required ? "Missing" : "Not set"}</span>
            </li>
          ))}
        </ul>
        {d.unrecognised.length > 0 && (
          <>
            <p className={styles.note}>These names are not the ones Smith expects. Look-alike AI key names still work, anything else does nothing. Rename or delete them:</p>
            <ul className={styles.list}>
              {d.unrecognised.map((u) => (
                <li key={u.name} className={styles.item}>
                  <span className={styles.text}>
                    <strong>{u.name}</strong>
                    <span>{u.didYouMean ? `Smith still uses it for now. Please rename it to ${u.didYouMean}.` : "Not a Smith setting"}</span>
                  </span>
                  <span className={`${styles.pill} ${styles.warn}`}>Wrong name</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </AdminCard>

      <AdminCard title="Free AI keys" subtitle="More keys for one provider share the load and rest automatically when one is limited.">
        <ul className={styles.list}>
          {d.providerKeys.map((p) => (
            <li key={p.provider} className={styles.item}>
              <span className={styles.text}>
                <strong>{p.provider}</strong>
              </span>
              <span className={`${styles.pill} ${p.keys > 0 ? styles.ok : styles.warn}`}>{p.keys > 0 ? `${p.keys} key${p.keys === 1 ? "" : "s"}` : "No key"}</span>
            </li>
          ))}
        </ul>
      </AdminCard>

      <AdminCard title="Background jobs and services">
        <ul className={styles.list}>
          <li className={styles.item}>
            <span className={styles.text}>
              <strong>Scheduled jobs (daily notifications, page watches)</strong>
              <span>{d.cron.lastRunAt ? `Last ran ${timeAgo(new Date(d.cron.lastRunAt))}` : "Has not run yet. The first run happens at the next scheduled time (5 times a day)."}</span>
            </span>
            <span className={`${styles.pill} ${cronAge === null ? styles.warn : cronAge < 8 * 3600_000 ? styles.ok : styles.bad}`}>{cronAge === null ? "Waiting" : cronAge < 8 * 3600_000 ? "Running" : "Stale"}</span>
          </li>
          <li className={styles.item}>
            <span className={styles.text}>
              <strong>Email (reset codes, new sign-in alerts)</strong>
              <span>{d.email.configured ? "Brevo is connected." : "Add BREVO_API_KEY and EMAIL_FROM_ADDRESS to turn it on."}</span>
            </span>
            <span className={`${styles.pill} ${d.email.configured ? styles.ok : styles.warn}`}>{d.email.configured ? "On" : "Off"}</span>
          </li>
          <li className={styles.item}>
            <span className={styles.text}>
              <strong>Browser for screenshots and JavaScript sites</strong>
              <span>
                {d.browser.configured
                  ? `Connected. ${d.browser.usedToday} of ${d.browser.dailyCap} uses today. `
                  : "Add CLOUDFLARE_ACCOUNT_ID and a BROWSER_API_TOKEN with the Browser Run - Edit permission."}
              </span>
            </span>
            <span className={`${styles.pill} ${d.browser.configured ? styles.ok : styles.warn}`}>{d.browser.configured ? "Connected" : "Off"}</span>
          </li>
          <li className={styles.item}>
            <span className={styles.text}>
              <strong>Notification keys</strong>
              <span>{d.pushKeysReady ? "Created." : "Created automatically the first time someone turns notifications on."}</span>
            </span>
            <span className={`${styles.pill} ${d.pushKeysReady ? styles.ok : styles.warn}`}>{d.pushKeysReady ? "Ready" : "Pending"}</span>
          </li>
          <li className={styles.item}>
            <span className={styles.text}>
              <strong>Stored data</strong>
              <span>
                {nf.format(d.database.events)} activity records · {nf.format(d.database.syncedChatUsers)} people syncing chats · {nf.format(d.database.savedMemoryUsers)} with saved memories
              </span>
            </span>
          </li>
        </ul>
      </AdminCard>
    </div>
  );
};
