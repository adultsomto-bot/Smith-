import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { backupNow, downloadBackup, getSecurity, totpConfirm, totpDisable, totpStart } from "../endpoints/admin/security_POST.schema";
import { timeAgo } from "../helpers/adminFormat";
import { Button } from "./Button";
import { AdminCard, ErrorNote, LoadingBlock } from "./AdminUi";
import styles from "./AdminSecurity.module.css";

const mb = (n: number) => `${(n / 1_000_000).toFixed(n > 10_000_000 ? 0 : 1)} MB`;

/** Two-step sign-in for the admin account and database backups. */
export const AdminSecurity = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "security"], queryFn: getSecurity, staleTime: 10_000 });
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "security"] });

  const start = useMutation({ mutationFn: totpStart, onSuccess: (r) => { setSetup(r); setErr(""); }, onError: (e) => setErr((e as Error).message) });
  const confirm = useMutation({
    mutationFn: () => totpConfirm(code),
    onSuccess: () => { setSetup(null); setCode(""); setMsg("Two-step sign-in is on."); setErr(""); refresh(); },
    onError: (e) => setErr((e as Error).message),
  });
  const disable = useMutation({
    mutationFn: () => totpDisable(code),
    onSuccess: () => { setCode(""); setMsg("Two-step sign-in is off."); setErr(""); refresh(); },
    onError: (e) => setErr((e as Error).message),
  });
  const backup = useMutation({
    mutationFn: backupNow,
    onSuccess: () => { setMsg("Backup saved."); setErr(""); refresh(); },
    onError: (e) => setErr((e as Error).message),
  });

  if (q.isError) return <ErrorNote message={q.error instanceof Error ? q.error.message : "Couldn't load security."} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingBlock label="Loading security…" />;

  return (
    <div className={styles.stack}>
      <AdminCard title="Two-step admin sign-in" subtitle="Even if someone learns your admin password, they cannot get in without the 6-digit code from your phone.">
        <div className={styles.row}>
          <span className={d.totpEnabled ? styles.ok : styles.off}>{d.totpEnabled ? "On" : "Off"}</span>
          {!d.totpEnabled && !setup && <Button onClick={() => start.mutate()} disabled={start.isPending}>Turn on</Button>}
        </div>
        {setup && (
          <div className={styles.stack} style={{ marginTop: 10 }}>
            <p className={styles.note}>1. Install an authenticator app (Google Authenticator, Authy or Microsoft Authenticator). 2. Add a new account using this key (or tap the button on your phone). 3. Type the 6-digit code it shows.</p>
            <div className={styles.secret}>{setup.secret}</div>
            <a href={setup.uri}><Button variant="outline">Open in authenticator app</Button></a>
            <input className={styles.code} inputMode="numeric" placeholder="6-digit code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
            <Button onClick={() => confirm.mutate()} disabled={confirm.isPending || code.trim().length < 6}>Confirm and turn on</Button>
          </div>
        )}
        {d.totpEnabled && (
          <div className={styles.stack} style={{ marginTop: 10 }}>
            <p className={styles.note}>To turn it off, enter a current code.</p>
            <input className={styles.code} inputMode="numeric" placeholder="6-digit code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
            <Button variant="outline" onClick={() => disable.mutate()} disabled={disable.isPending || code.trim().length < 6}>Turn off</Button>
          </div>
        )}
        {err && <p className={styles.err} role="alert">{err}</p>}
        {msg && <p className={styles.note}>{msg}</p>}
      </AdminCard>

      <AdminCard title="Backups" subtitle="Smith saves a copy of all accounts, memories, synced chats and settings every week and keeps the last 4. Download one to keep it safely off the server.">
        <div className={styles.row}>
          <span className={styles.note}>{d.backups.length === 0 ? "No backup yet." : `Latest: ${timeAgo(new Date(d.backups[0].createdAt).getTime())}`}</span>
          <Button onClick={() => backup.mutate()} disabled={backup.isPending}>{backup.isPending ? "Saving…" : "Back up now"}</Button>
        </div>
        <ul className={styles.list} style={{ marginTop: 10 }}>
          {d.backups.map((b) => (
            <li key={b.id} className={styles.item}>
              <span>{new Date(b.createdAt).toLocaleString()} · {b.kind === "auto" ? "automatic" : "manual"} · {mb(b.bytes)}</span>
              <Button size="sm" variant="outline" onClick={() => void downloadBackup(b.id).catch((e) => setErr((e as Error).message))}>Download</Button>
            </li>
          ))}
        </ul>
      </AdminCard>
    </div>
  );
};
