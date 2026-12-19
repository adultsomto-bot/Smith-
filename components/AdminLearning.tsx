import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { learningClearPictures, learningOverview, learningTestPicture, learningTidy, learningWipeToolData } from "../endpoints/admin/learning_POST.schema";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { AdminCard, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";

const field = { flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit" } as const;
const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;

/** Teach Me, Writing coach and tutor usage, picture health with a live test, and how much synced tool data people hold. */
export const AdminLearning = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "learning"], queryFn: learningOverview });
  const [term, setTerm] = useState("");
  const [sure, setSure] = useState<number | null>(null);
  const test = useMutation({ mutationFn: () => learningTestPicture(term), onError: (e) => toast.error(e instanceof Error ? e.message : "Test failed") });
  const clear = useMutation({
    mutationFn: learningClearPictures,
    onSuccess: (r) => { toast.success(`Removed ${r.removed} remembered picture lookups`); void qc.invalidateQueries({ queryKey: ["admin", "learning"] }); },
  });
  const [tidied, setTidied] = useState<Record<string, number> | null>(null);
  const tidy = useMutation({ mutationFn: learningTidy, onSuccess: (r) => { setTidied(r.removed); void qc.invalidateQueries({ queryKey: ["admin", "learning"] }); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't tidy") });
  const wipe = useMutation({
    mutationFn: learningWipeToolData,
    onSuccess: (r) => { setSure(null); toast.success(`Deleted ${r.removed} synced items`); void qc.invalidateQueries({ queryKey: ["admin", "learning"] }); },
  });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorNote message="Couldn't load the learning numbers." onRetry={() => void q.refetch()} />;
  const d = q.data;
  const max = Math.max(1, ...d.days.map((x) => x.teach + x.tutor + x.write));
  const tick = (ok: boolean) => (ok ? "✓ on" : "✗ no key");

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <AdminCard title="Today" subtitle="Calls to the AI from the learning tools, Lagos time">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
          <StatTile label="Lessons and outlines" value={String(d.today.teach)} />
          <StatTile label="Explain, ask, quiz, exam" value={String(d.today.tutor)} />
          <StatTile label="Writing coach" value={String(d.today.write)} />
        </div>
      </AdminCard>

      <AdminCard title="Last 14 days" subtitle="Lessons, tutor calls and writing checks">
        {d.days.length === 0 ? <EmptyNote>No learning activity yet.</EmptyNote> : (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 110 }} role="img" aria-label="Daily learning activity">
            {d.days.map((x) => {
              const n = x.teach + x.tutor + x.write;
              return (
                <div key={x.day} title={`${x.day}: ${x.teach} lessons, ${x.tutor} tutor, ${x.write} writing`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 2, height: "100%" }}>
                  <div style={{ height: `${(n / max) * 100}%`, minHeight: 3, borderRadius: 4, background: "linear-gradient(180deg, hsl(200 90% 60%), hsl(207 85% 46%))" }} />
                  <span style={{ fontSize: 9.5, opacity: 0.6, textAlign: "center" }}>{x.day.slice(8)}</span>
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>

      <AdminCard title="Heaviest users today" subtitle="Useful for spotting someone using up the free AI allowance">
        {d.topUsers.length === 0 ? <EmptyNote>Nobody yet today.</EmptyNote> : d.topUsers.map((u) => (
          <div key={u.email} style={row}><span style={{ overflowWrap: "anywhere" }}>{u.name} <span style={{ opacity: 0.6 }}>{u.email}</span></span><strong>{u.n}</strong></div>
        ))}
      </AdminCard>

      <AdminCard title="Pictures" subtitle="Reference pictures in chat and Teach Me. Each is checked by Gemini before it is shown">
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            <StatTile label="Pictures remembered" value={String(d.pictures.found)} hint="reused instantly for everyone" />
            <StatTile label="Recent misses" value={String(d.pictures.misses)} hint="searched, nothing reliable found" />
          </div>
          <div style={{ ...row, justifyContent: "flex-start", fontSize: 14 }}>
            <span>Gemini checker keys: <strong>{d.sources.gemini}</strong> of 6</span>
            <span>Unsplash {tick(d.sources.unsplash)}</span>
            <span>Smithsonian {tick(d.sources.smithsonian)}</span>
            <span>Pixabay {tick(d.sources.pixabay)}</span>
            <span>Pexels {tick(d.sources.pexels)}</span>
          </div>
          {d.picSources.length > 0 && (
            <div>
              <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 4 }}>Where the remembered pictures came from</div>
              {d.picSources.map((s) => <div key={s.name} style={row}><span>{s.name}</span><strong>{s.n}</strong></div>)}
              <div style={{ fontSize: 12.5, opacity: 0.65, marginTop: 4 }}>Hit rate: {Math.round((d.pictures.found / Math.max(1, d.pictures.found + d.pictures.misses)) * 100)}% of searches found a verified picture.</div>
            </div>
          )}
          {d.recentMisses.length > 0 && (
            <div>
              <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 4 }}>Latest searches with no picture (tap one to test it)</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {d.recentMisses.map((m) => <Button key={m.term} variant="outline" size="sm" onClick={() => { setTerm(m.term); test.mutate(); }}>{m.term} · {m.minutesAgo < 60 ? `${m.minutesAgo}m` : `${Math.round(m.minutesAgo / 60)}h`}</Button>)}
              </div>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); if (term.trim().length >= 3) test.mutate(); }} style={{ display: "flex", gap: 8 }}>
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Test a picture, e.g. DS18B20 temperature sensor" aria-label="Picture to test" style={field} />
            <Button type="submit" size="sm" disabled={test.isPending || term.trim().length < 3}>{test.isPending ? "Testing…" : "Test"}</Button>
          </form>
          {test.data && (test.data.figure ? (
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <img src={test.data.figure.url} alt={term} referrerPolicy="no-referrer" style={{ width: 112, height: 112, objectFit: "contain", background: "#fff", borderRadius: 16, border: "1px solid rgba(127,127,127,.3)" }} />
              <span style={{ fontSize: 14 }}>Passed the check.<br />{test.data.figure.credit}</span>
            </div>
          ) : (
            <EmptyNote>{test.data.checkerKeys === 0 ? "No Gemini key is set, so no picture can pass the check." : "No picture passed the check for that term. Users would see no picture here."}</EmptyNote>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="outline" size="sm" disabled={clear.isPending} onClick={() => clear.mutate("misses")}>Clear misses</Button>
            <Button variant="outline" size="sm" disabled={clear.isPending} onClick={() => clear.mutate("all")}>Clear all remembered pictures</Button>
          </div>
        </div>
      </AdminCard>

      <AdminCard title="Tidy up" subtitle="Removes old visit and AI records, call counters, picture misses and expired sessions. Accounts, chats and your tool data are never touched">
        <Button variant="outline" size="sm" disabled={tidy.isPending} onClick={() => tidy.mutate()}>{tidy.isPending ? "Tidying…" : "Tidy old data now"}</Button>
        {tidied && Object.entries(tidied).map(([k, n]) => <div key={k} style={row}><span style={{ fontSize: 14 }}>{k}</span><strong>{n}</strong></div>)}
      </AdminCard>

      <AdminCard title="Synced tool data" subtitle="Courses, notes, budget and other tool data saved to accounts. Capped at 4 MB each">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10, marginBottom: 10 }}>
          <StatTile label="People syncing" value={String(d.sync.people)} />
          <StatTile label="Space used" value={`${d.sync.megabytes} MB`} hint="of the free database" />
        </div>
        {d.sync.top.length === 0 ? <EmptyNote>Nothing synced yet.</EmptyNote> : d.sync.top.map((u) => (
          <div key={u.userId} style={row}>
            <span style={{ overflowWrap: "anywhere" }}>{u.name} <span style={{ opacity: 0.6 }}>{u.kb} KB</span></span>
            {sure === u.userId
              ? <Button variant="destructive" size="sm" disabled={wipe.isPending} onClick={() => wipe.mutate(u.userId)}>Yes, delete it</Button>
              : <Button variant="ghost" size="sm" onClick={() => setSure(u.userId)}>Delete their synced data</Button>}
          </div>
        ))}
      </AdminCard>
    </div>
  );
};
