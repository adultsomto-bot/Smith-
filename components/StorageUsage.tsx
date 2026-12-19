import { useState } from "react";
import { Trash2 } from "lucide-react";
import { MAX_TOTAL, SYNC_KEYS } from "../helpers/syncKeys";
import { Button } from "./Button";
import { toast } from "../helpers/toast";

const NAMES: Record<string, string> = {
  "smith.masterclass": "Teach Me courses", "smith.courses": "Notes", "smith.budget.entries": "Budget",
  "smith.cgpa.v1": "CGPA", "smith.cite.list": "Citations", "smith.opps": "Opportunities", "smith.project": "Project",
  "smith.tasks": "Tasks", "smith.timetable.v1": "Timetable", "smith.write.history": "Writing history",
  "smith:focus:sessions": "Focus sessions", "smith:study:v1": "Study", "smith:workspace:v1": "Notebooks",
  "smith.flashcards": "Flashcards", "smith.exams": "Exams", "smith.attendance": "Attendance", "smith.habits": "Habits",
  "smith.planner": "Study planner", "smith.lang": "Languages", "smith.mood": "Mood",
};
const read = () => {
  const rows: { key: string; name: string; size: number }[] = [];
  for (const k of SYNC_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v) rows.push({ key: k, name: NAMES[k] ?? k.replace(/^smith[.:]/, ""), size: v.length });
    } catch {}
  }
  return rows.sort((a, b) => b.size - a.size);
};
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** Shows how much of the saved-tools allowance is used and lets the person clear the biggest items. */
export function StorageUsage() {
  const [rows, setRows] = useState(read);
  const [sure, setSure] = useState<string | null>(null);
  const total = rows.reduce((a, r) => a + r.size, 0);
  const pct = Math.min(100, Math.round((total / MAX_TOTAL) * 100));
  return (
    <div style={{ margin: "8px 0 12px" }}>
      <div style={{ fontSize: 13, marginBottom: 4 }}>
        Saved tool data: <b>{kb(total)}</b> of {kb(MAX_TOTAL)} ({pct}%)
      </div>
      <div style={{ height: 8, borderRadius: 4, background: "var(--surface-2, #e6eef5)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: pct >= 80 ? "#d9534f" : "var(--primary, #38a3e8)" }} />
      </div>
      {pct >= 80 && (
        <p style={{ fontSize: 13, margin: "6px 0 0" }}>
          You're close to the limit. New changes may stop saving to your account. Clear something big below, or download a backup first.
        </p>
      )}
      {rows.slice(0, 5).map((r) => (
        <div key={r.key} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontSize: 13 }}>
          <span style={{ flex: 1 }}>{r.name}</span>
          <span style={{ opacity: 0.7 }}>{kb(r.size)}</span>
          {sure === r.key ? (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                try { localStorage.removeItem(r.key); } catch {}
                toast.success(`${r.name} cleared`);
                setSure(null);
                setRows(read());
              }}
            >
              Yes, clear
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setSure(r.key)} aria-label={`Clear ${r.name}`}>
              <Trash2 />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
