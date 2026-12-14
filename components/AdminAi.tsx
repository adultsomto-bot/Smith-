import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, ExternalLink, FlaskConical, Gauge, Layers, Repeat, Timer, XCircle } from "lucide-react";
import {
  adminAiAction,
  adminAiAnalytics,
  adminAiMode,
  adminAiStatus,
  adminAiTest,
  adminAiTestAll,
  type AiProviderStatus,
} from "../endpoints/admin/ai_POST.schema";
import { toast } from "../helpers/toast";
import { timeAgo } from "../helpers/adminFormat";
import { Button } from "./Button";
import { Input } from "./Input";
import { Switch } from "./Switch";
import { AdminCard, Chip, EmptyNote, ErrorNote, LoadingBlock, StatTile } from "./AdminUi";
import styles from "./AdminAi.module.css";

const STATUS_KEY = ["admin", "ai", "status"] as const;
const TASK_LABELS: Record<string, string> = {
  voice: "Voice call",
  stem: "Maths & science",
  code: "Coding",
  vision: "Images",
  documents: "Documents",
  reasoning: "Hard reasoning",
  general: "General chat",
};

const Bars = ({ rows }: { rows: { label: string; value: number; note?: string }[] }) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className={styles.bars}>
      {rows.map((r) => (
        <div key={r.label} className={styles.barRow}>
          <span className={styles.barLabel}>{r.label}</span>
          <div className={styles.track}>
            <div className={styles.fill} style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
          </div>
          <span className={styles.barValue}>
            {r.value}
            {r.note ? ` · ${r.note}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
};

const ProviderCard = ({
  p,
  busy,
  onToggle,
  onModel,
  onPriority,
  onTest,
  testing,
}: {
  p: AiProviderStatus;
  busy: boolean;
  onToggle: (v: boolean) => void;
  onModel: (model: string, v: boolean) => void;
  onPriority: (n: number) => void;
  onTest: () => void;
  testing: boolean;
}) => {
  const quota = p.limits.rpd ? { used: p.today, max: p.limits.rpd, label: "today" } : p.limits.rpmonth ? { used: p.month, max: p.limits.rpmonth, label: "this month" } : null;
  return (
    <AdminCard
      title={p.name}
      subtitle={p.free}
      action={<Switch checked={p.enabled} disabled={busy} onCheckedChange={onToggle} aria-label={`Use ${p.name}`} />}
    >
      <div className={styles.provider}>
        <div className={styles.meta}>
          <span className={`${styles.pill} ${p.ready ? styles.ok : styles.off}`}>
            {p.ready ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            {p.ready ? `Key connected ${p.maskedKey ?? ""}` : "No key connected"}
          </span>
          {p.coolingSeconds > 0 && (
            <span className={`${styles.pill} ${styles.warn}`}>
              <Timer size={13} /> Resting {p.coolingSeconds}s after an error
            </span>
          )}
          {p.recentOk + p.recentFail > 0 && (
            <span className={`${styles.pill} ${p.recentFail === 0 ? styles.ok : p.recentFail > p.recentOk ? styles.bad : styles.warn}`}>
              Last hour: {p.recentOk} worked, {p.recentFail} failed{p.recentAvgMs ? ` · ${(p.recentAvgMs / 1000).toFixed(1)}s average` : ""}
            </span>
          )}
          {p.keyCount > 1 && <span className={`${styles.pill} ${styles.ok}`}>{p.keyCount} keys sharing the load</span>}
          {p.lastTest && (
            <span className={`${styles.pill} ${p.lastTest.ok ? styles.ok : styles.bad}`}>
              Tested {timeAgo(new Date(p.lastTest.at))}: {p.lastTest.ok ? `worked in ${p.lastTest.ms} ms` : "failed"}
            </span>
          )}
        </div>

        {p.lastTest && <p className={styles.hint}>{p.lastTest.message}</p>}

        {quota && (
          <div className={styles.usage}>
            <span>
              {quota.used} of {quota.max} documented free calls used {quota.label}
              {p.limits.rpm ? ` · ${p.limits.rpm} per minute` : ""}
            </span>
            <div className={styles.track}>
              <div className={styles.fill} style={{ width: `${Math.min(100, (quota.used / quota.max) * 100)}%` }} />
            </div>
          </div>
        )}
        {!quota && <p className={styles.hint}>{p.today} calls today · {p.month} this month. This provider's free allowance is not a simple count, so Smith rests it automatically when it reports a limit.</p>}

        <div className={styles.row}>
          <label className={styles.row}>
            <span className={styles.hint}>Priority (1 = first)</span>
            <Input
              type="number"
              min={1}
              max={9}
              defaultValue={p.priority}
              className={styles.priority}
              onBlur={(e) => {
                const n = Math.max(1, Math.min(9, Math.floor(Number(e.target.value) || p.priority)));
                if (n !== p.priority) onPriority(n);
              }}
            />
          </label>
          <Button size="sm" shape="pill" variant="outline" disabled={!p.ready || testing} onClick={onTest}>
            <FlaskConical /> {testing ? "Testing…" : "Test connection"}
          </Button>
          <Button size="sm" shape="pill" variant="ghost" asChild>
            <a href={p.keyPage} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> {p.ready ? "Provider dashboard" : "Get a free key"}
            </a>
          </Button>
        </div>

        <p className={styles.hint}>
          Secret name{p.envKeys.length > 1 ? "s" : ""}: {p.envKeys.join(", ")}. Keys are stored as secure server secrets and never shown in full. To replace or remove one, change it in the Worker secrets in the Cloudflare dashboard.
        </p>

        <div className={styles.models}>
          {p.models.map((m) => (
            <div key={m.id} className={styles.model}>
              <div className={styles.modelText}>
                <strong>{m.label}</strong>
                <div className={styles.meta}>
                  <span className={styles.pill}>{Math.round(m.ctx / 1000)}K context</span>
                  {m.vision && <span className={styles.pill}>Images</span>}
                  {m.pdf && <span className={styles.pill}>PDFs</span>}
                  {m.tools && <span className={styles.pill}>Tools</span>}
                  {m.listed === true && <span className={`${styles.pill} ${styles.ok}`}>Confirmed by provider</span>}
                  {m.listed === false && <span className={`${styles.pill} ${styles.bad}`}>Not in provider's list</span>}
                  {m.listed === null && <span className={styles.pill}>Not verified yet</span>}
                  {m.health && (
                    <span className={`${styles.pill} ${m.health.ok ? styles.ok : styles.bad}`} title={m.health.msg}>
                      {m.health.ok ? `Working${m.health.status === 429 ? " (busy)" : ""} · ${m.health.ms} ms` : `Not working${m.health.status ? ` (${m.health.status})` : ""}${m.broken ? " · skipped" : ""}`}
                    </span>
                  )}
                  {m.coolingSeconds > 0 && <span className={`${styles.pill} ${styles.warn}`}>Resting {Math.ceil(m.coolingSeconds / 60)} min</span>}
                </div>
              </div>
              <Switch checked={m.enabled} disabled={busy} onCheckedChange={(v) => onModel(m.id, v)} aria-label={`Use ${m.label}`} />
            </div>
          ))}
        </div>
      </div>
    </AdminCard>
  );
};

export const AdminAi = () => {
  const qc = useQueryClient();
  const [days, setDays] = useState(7);
  const [fProvider, setFProvider] = useState<string | undefined>();
  const [fTask, setFTask] = useState<string | undefined>();
  const [testingId, setTestingId] = useState<string | null>(null);

  const status = useQuery({ queryKey: STATUS_KEY, queryFn: adminAiStatus });
  const mode = useQuery({ queryKey: ["admin", "ai", "mode"], queryFn: adminAiMode });
  const analytics = useQuery({
    queryKey: ["admin", "ai", "analytics", days, fProvider, fTask],
    queryFn: () => adminAiAnalytics({ days, provider: fProvider, task: fTask }),
  });

  const act = useMutation({
    mutationFn: adminAiAction,
    onSuccess: () => void qc.invalidateQueries({ queryKey: STATUS_KEY }),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save that."),
  });

  const testAll = useMutation({
    mutationFn: adminAiTestAll,
    onSuccess: (r) => {
      const bad = r.rows.filter((x) => !x.ok);
      if (bad.length === 0) toast.success(`All ${r.rows.length} models answered.`);
      else toast.error(`${bad.length} of ${r.rows.length} models failed and will not be used: ${bad.map((x) => x.label).join(", ")}`);
      void qc.invalidateQueries({ queryKey: ["admin", "ai"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "The test could not run."),
  });

  const test = useMutation({
    mutationFn: (id: string) => {
      setTestingId(id);
      return adminAiTest(id);
    },
    onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
    onError: (err) => toast.error(err instanceof Error ? err.message : "The test could not run."),
    onSettled: () => {
      setTestingId(null);
      void qc.invalidateQueries({ queryKey: ["admin", "ai"] });
    },
  });

  if (!status.data) {
    return status.isError ? <ErrorNote message="Couldn't load the AI providers." onRetry={() => void status.refetch()} /> : <LoadingBlock label="Loading AI providers…" />;
  }

  const providers = status.data;
  const connected = providers.filter((p) => p.ready && p.enabled).length;
  const a = analytics.data;
  const successRate = a && a.totals.calls > 0 ? Math.round((a.totals.ok / a.totals.calls) * 100) : null;
  const topProvider = a?.byProvider[0];
  const topModel = a?.byModel[0];
  const dailyMax = Math.max(1, ...(a?.daily.map((d) => d.calls) ?? [1]));

  return (
    <div className={styles.stack}>
      <AdminCard
        title="AI router"
        subtitle="Smith picks the best connected free provider for each question, and automatically tries the next one if a provider is busy, out of free quota or down. Nothing paid is ever called."
        action={<Layers size={18} />}
      >
        <div className={styles.tiles}>
          <StatTile label="Providers on" value={`${connected} of ${providers.length}`} hint="Connected and switched on" icon={<Layers size={16} />} accent />
          <StatTile label="Calls today" value={String(a?.periods.today ?? 0)} hint={`${a?.periods.d7 ?? 0} in 7 days · ${a?.periods.d30 ?? 0} in 30`} icon={<Activity size={16} />} />
        </div>
        <div className={styles.modeRow}>
          <Button variant="outline" disabled={testAll.isPending} onClick={() => testAll.mutate()}>
            <FlaskConical size={15} /> {testAll.isPending ? "Testing every model…" : "Test every model now"}
          </Button>
          <p className={styles.hint}>Sends one tiny real request to each switched-on model. A model that fails is left out of routing until it passes again. Smith also rechecks automatically every morning, and rechecks failed models through the day.</p>
        </div>
        <div className={styles.modeRow}>
          <strong>How Smith shares the work</strong>
          <div className={styles.modeBtns}>
            {([
              ["balanced", "Share the load", "Everyday chat and voice share the work between equally good models. Maths, pictures, documents and web search always use the best one."],
              ["smart", "Best for the task", "Always the single best model for the task first (usually Gemini), others only as backup."],
            ] as const).map(([id, label, hint]) => (
              <button
                key={id}
                type="button"
                className={`${styles.modeBtn} ${(mode.data?.mode ?? "balanced") === id ? styles.modeOn : ""}`}
                disabled={act.isPending}
                onClick={() => act.mutate({ op: "setMode", mode: id }, { onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "ai", "mode"] }) })}
                title={hint}
              >
                {label}
              </button>
            ))}
          </div>
          <p className={styles.hint}>
            {(mode.data?.mode ?? "balanced") === "balanced"
              ? "Sharing the load: everyday chat and voice rotate between models that are about as good as the best (within 2 points), so one provider doesn't use up its free quota first. Coding and reasoning only rotate between models within 1 point. Maths and science, pictures, documents and web-search answers always go to the best model first, so accuracy is never traded for sharing."
              : "Best for the task: the top-scoring model answers first. Switch to Share the load if Gemini's free quota runs out."}
          </p>
        </div>
        {connected === 0 && (
          <p className={styles.hint}>
            No free provider is connected yet, so Smith cannot answer yet. Add a free key as a Worker secret in Cloudflare, starting with Google Gemini (GEMINI_API_KEY).
          </p>
        )}
      </AdminCard>

      {providers.map((p) => (
        <ProviderCard
          key={p.id}
          p={p}
          busy={act.isPending}
          testing={testingId === p.id}
          onToggle={(v) => act.mutate({ op: "toggleProvider", provider: p.id, enabled: v })}
          onModel={(model, v) => act.mutate({ op: "toggleModel", provider: p.id, model, enabled: v })}
          onPriority={(n) => act.mutate({ op: "setPriority", provider: p.id, priority: n })}
          onTest={() => test.mutate(p.id)}
        />
      ))}

      <AdminCard title="AI usage" subtitle="Real calls recorded by Smith. Failed attempts and automatic fallbacks are counted too." action={<Gauge size={18} />}>
        <div className={styles.filters} role="group" aria-label="Date range">
          <span className={styles.filterLabel}>Range</span>
          {[1, 7, 30, 90].map((d) => (
            <Chip key={d} active={days === d} onClick={() => setDays(d)}>
              {d === 1 ? "24 hours" : `${d} days`}
            </Chip>
          ))}
        </div>
        <div className={styles.filters} role="group" aria-label="Provider filter">
          <span className={styles.filterLabel}>Provider</span>
          <Chip active={!fProvider} onClick={() => setFProvider(undefined)}>All</Chip>
          {providers.map((p) => (
            <Chip key={p.id} active={fProvider === p.id} onClick={() => setFProvider(p.id)}>{p.name}</Chip>
          ))}
        </div>
        <div className={styles.filters} role="group" aria-label="Task filter">
          <span className={styles.filterLabel}>Task</span>
          <Chip active={!fTask} onClick={() => setFTask(undefined)}>All</Chip>
          {Object.entries(TASK_LABELS).map(([id, label]) => (
            <Chip key={id} active={fTask === id} onClick={() => setFTask(id)}>{label}</Chip>
          ))}
        </div>

        {analytics.isError && <ErrorNote message="Couldn't load the usage numbers." onRetry={() => void analytics.refetch()} />}
        {!a && !analytics.isError && <LoadingBlock label="Loading usage…" />}
        {a && a.totals.calls === 0 && <EmptyNote>No AI calls recorded for this selection yet. They appear here as people chat.</EmptyNote>}
        {a && a.totals.calls > 0 && (
          <div className={styles.stack}>
            <div className={styles.tiles}>
              <StatTile label="Provider calls" value={String(a.totals.calls)} hint={topProvider ? `Most used: ${topProvider.provider}` : undefined} icon={<Activity size={16} />} accent />
              <StatTile label="Successful" value={successRate === null ? "-" : `${successRate}%`} hint={`${a.totals.ok} ok · ${a.totals.failed} failed`} icon={<CheckCircle2 size={16} />} />
              <StatTile label="Fallbacks" value={String(a.totals.fallbacks)} hint="Another provider took over" icon={<Repeat size={16} />} />
              <StatTile label="Rate limited" value={String(a.totals.rateLimited)} hint="Provider said slow down" icon={<AlertTriangle size={16} />} />
              <StatTile label="Avg speed" value={`${a.totals.avgMs} ms`} hint="To first reply byte" icon={<Timer size={16} />} />
            </div>
            <div className={styles.grid2}>
              <div>
                <h3 className={styles.filterLabel}>By provider</h3>
                <Bars rows={a.byProvider.map((r) => ({ label: r.provider, value: r.calls, note: `${r.avgMs} ms` }))} />
              </div>
              <div>
                <h3 className={styles.filterLabel}>By task</h3>
                <Bars rows={a.byTask.map((r) => ({ label: TASK_LABELS[r.task] ?? r.task, value: r.calls }))} />
              </div>
            </div>
            <div>
              <h3 className={styles.filterLabel}>
                By model{topModel ? ` · most used: ${topModel.model}` : ""}
              </h3>
              <Bars rows={a.byModel.map((r) => ({ label: `${r.model} (${r.provider})`, value: r.calls, note: `${r.ok} ok · ${r.avgMs} ms` }))} />
            </div>
            <div>
              <h3 className={styles.filterLabel}>Calls per day (UTC)</h3>
              <div className={styles.daily} aria-hidden="true">
                {a.daily.map((d) => (
                  <div key={d.day} className={styles.dayBar} style={{ height: `${Math.max(4, (d.calls / dailyMax) * 100)}%` }} title={`${d.day}: ${d.calls} calls, ${d.failed} failed`} />
                ))}
              </div>
            </div>
            <p className={styles.hint}>
              Estimated cost: $0.00, because only free tiers are used. Token counts are not shown because free providers do not report them consistently. Test calls are not counted here.
            </p>
          </div>
        )}
      </AdminCard>
    </div>
  );
};
