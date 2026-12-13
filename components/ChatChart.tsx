import { useMemo, useRef } from "react";
import { Download } from "lucide-react";
import { saveBlob } from "../helpers/fileBuilders";
import { toast } from "../helpers/toast";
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

/** Turns the drawn chart into a PNG picture, on a white background with the title on top. */
async function chartToPng(box: HTMLElement, title: string): Promise<Blob> {
  const svg = box.querySelector("svg.recharts-surface") as SVGSVGElement | null;
  if (!svg) throw new Error("no chart");
  const { width, height } = svg.getBoundingClientRect();
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  const xml = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("render"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  });
  const k = 2;
  const head = title ? 44 : 12;
  const c = document.createElement("canvas");
  c.width = Math.round(width * k);
  c.height = Math.round((height + head + 12) * k);
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height + head + 12);
  if (title) {
    ctx.fillStyle = "#12263a";
    ctx.font = "600 18px sans-serif";
    ctx.fillText(title, 12, 28);
  }
  ctx.drawImage(img, 0, head, width, height);
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}

export const ChatChart = ({ spec }: { spec: Spec }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const savePng = async () => {
    try {
      const blob = await chartToPng(boxRef.current!, spec.title);
      saveBlob(blob, `${(spec.title || "chart").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 40) || "chart"}.png`);
    } catch {
      toast.error("Couldn't save the chart as a picture.");
    }
  };
  const rows = useMemo(() => spec.labels.map((label, i) => Object.fromEntries([["label", label], ...spec.series.map((s) => [s.name, s.values[i] ?? 0])])), [spec]);
  const axis = { stroke: "var(--muted-foreground, #5d7a92)", fontSize: 12 };
  return (
    <figure className={styles.wrap}>
      {spec.title && <figcaption className={styles.title}>{spec.title}</figcaption>}
      <div ref={boxRef} className={styles.box} role="img" aria-label={`${spec.type} chart${spec.title ? `: ${spec.title}` : ""}`}>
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
      <button type="button" className={styles.save} onClick={() => void savePng()}>
        <Download size={14} /> Save as picture
      </button>
    </figure>
  );
};
