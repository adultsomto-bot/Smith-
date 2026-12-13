import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import styles from "./ChatChart.module.css";

type Spec = { type: "bar" | "line" | "pie"; title: string; labels: string[]; series: { name: string; values: number[] }[] };

const COLORS = ["#1d8fd1", "#39b54a", "#f5a623", "#e4572e", "#7b61ff", "#17bebb", "#d64fa1", "#6b7f8f"];

/** Reads a ```chart block: {"type":"bar|line|pie","title":"…","labels":[…],"series":[{"name":"…","values":[…]}]}. Returns null while the JSON is incomplete or invalid. */
export function parseChartSpec(text: string): Spec | null {
  try {
    const raw = JSON.parse(text);
    const type = raw?.type === "line" || raw?.type === "pie" ? raw.type : "bar";
    let labels: string[] = Array.isArray(raw?.labels) ? raw.labels.map(String) : [];
    let series: Spec["series"] = [];
    if (Array.isArray(raw?.series)) {
      series = raw.series
        .map((s: any, i: number) => ({ name: String(s?.name ?? `Series ${i + 1}`), values: Array.isArray(s?.values) ? s.values.map(Number) : [] }))
        .filter((s: Spec["series"][number]) => s.values.length > 0 && s.values.every((v) => Number.isFinite(v)));
    } else if (Array.isArray(raw?.data)) {
      labels = raw.data.map((d: any) => String(d?.name ?? d?.label ?? ""));
      series = [{ name: String(raw?.title ?? "Value"), values: raw.data.map((d: any) => Number(d?.value)) }];
      if (!series[0].values.every((v) => Number.isFinite(v))) series = [];
    }
    if (!series.length || !labels.length) return null;
    series = series.slice(0, 6).map((s) => ({ ...s, values: s.values.slice(0, 60) }));
    return { type, title: String(raw?.title ?? "").slice(0, 120), labels: labels.slice(0, 60), series };
  } catch {
    return null;
  }
}

export const ChatChart = ({ spec }: { spec: Spec }) => {
  const rows = useMemo(() => spec.labels.map((label, i) => Object.fromEntries([["label", label], ...spec.series.map((s) => [s.name, s.values[i] ?? 0])])), [spec]);
  const axis = { stroke: "var(--muted-foreground, #5d7a92)", fontSize: 12 };
  return (
    <figure className={styles.wrap}>
      {spec.title && <figcaption className={styles.title}>{spec.title}</figcaption>}
      <div className={styles.box} role="img" aria-label={`${spec.type} chart${spec.title ? `: ${spec.title}` : ""}`}>
        <ResponsiveContainer>
          {spec.type === "pie" ? (
            <PieChart>
              <Pie data={spec.labels.map((l, i) => ({ name: l, value: spec.series[0].values[i] ?? 0 }))} dataKey="value" nameKey="name" outerRadius="80%" label>
                {spec.labels.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          ) : spec.type === "line" ? (
            <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,150,175,.3)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis {...axis} />
              <Tooltip />
              {spec.series.length > 1 && <Legend />}
              {spec.series.map((s, i) => (
                <Line key={s.name} type="monotone" dataKey={s.name} stroke={COLORS[i % COLORS.length]} strokeWidth={2.5} dot={{ r: 3 }} />
              ))}
            </LineChart>
          ) : (
            <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,150,175,.3)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis {...axis} />
              <Tooltip />
              {spec.series.length > 1 && <Legend />}
              {spec.series.map((s, i) => (
                <Bar key={s.name} dataKey={s.name} fill={COLORS[i % COLORS.length]} radius={[5, 5, 0, 0]} />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
};
