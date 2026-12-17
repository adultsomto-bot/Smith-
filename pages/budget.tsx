import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Trash2, Wallet } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Chip, Chips, Grid2, Hero, IconBtn, Item, Big, Note, Grow } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { useLocalState } from "../helpers/useLocalState";

type Entry = { id: string; amount: number; cat: string; note: string; date: string; income?: boolean };
const CATS = ["Food", "Data & airtime", "Transport", "School", "Rent", "Fun", "Other"];
const INCOME_CATS = ["Allowance", "Salary / side hustle", "Scholarship", "Gift", "Other"];
const ngn = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const clean = (raw: unknown): Entry[] =>
  Array.isArray(raw)
    ? raw.slice(0, 2000).map((e: Partial<Entry>) => ({ id: String(e.id ?? Math.random()), amount: Math.max(0, Number(e.amount) || 0), income: !!e.income, cat: (e.income ? INCOME_CATS : CATS).includes(String(e.cat)) ? String(e.cat) : "Other", note: String(e.note ?? "").slice(0, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) ? String(e.date) : today() }))
    : [];

export default function BudgetPage() {
  return (
    <ToolPage title="Budget">
      <Budget />
    </ToolPage>
  );
}

function Budget() {
  const navigate = useNavigate();
  const [entries, setEntries] = useLocalState<Entry[]>("smith.budget.entries", [], clean);
  const [limit, setLimit] = useLocalState<number>("smith.budget.limit", 0, (r) => Math.max(0, Number(r) || 0));
  const [amount, setAmount] = useState("");
  const [cat, setCat] = useState(CATS[0]);
  const [note, setNote] = useState("");
  const [income, setIncome] = useState(false);
  const [removed, setRemoved] = useState<Entry | null>(null);

  const stats = useMemo(() => {
    const now = new Date();
    const month = today().slice(0, 7);
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const thisWeek = iso(mon);
    const lastWeek = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() - 7));
    let m = 0, w = 0, lw = 0, inc = 0;
    const byCat: Record<string, number> = {};
    for (const e of entries) {
      if (e.income) {
        if (e.date.startsWith(month)) inc += e.amount;
        continue;
      }
      if (e.date.startsWith(month)) {
        m += e.amount;
        byCat[e.cat] = (byCat[e.cat] ?? 0) + e.amount;
      }
      if (e.date >= thisWeek) w += e.amount;
      else if (e.date >= lastWeek) lw += e.amount;
    }
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
    const spentDays = Math.max(1, now.getDate());
    return { m, w, lw, cats, inc, daysLeft, avg: m / spentDays };
  }, [entries]);

  const add = () => {
    const n = Number(amount.replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return;
    setEntries((l) => [{ id: Math.random().toString(36).slice(2, 9), amount: n, cat, note: note.trim(), date: today(), ...(income ? { income: true } : {}) }, ...l].slice(0, 2000));
    setAmount("");
    setNote("");
  };
  const exportCsv = () => {
    const rows = [["Date", "Type", "Category", "Note", "Amount (NGN)"], ...[...entries].reverse().map((e) => [e.date, e.income ? "Income" : "Spent", e.cat, e.note.replace(/"/g, "''"), String(e.amount)])];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    a.download = "smith-budget.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const left = limit > 0 ? limit - stats.m : null;
  const perDay = left !== null && left > 0 ? left / stats.daysLeft : null;
  const net = stats.inc - stats.m;
  const summary = `My spending this month is ${ngn(stats.m)}${limit ? ` against a budget of ${ngn(limit)}` : ""}. By category: ${stats.cats.map(([c, v]) => `${c} ${ngn(v)}`).join(", ") || "nothing yet"}. This week ${ngn(stats.w)}, last week ${ngn(stats.lw)}. I'm a student in Nigeria. Where can I cut back, and what should I do about it?`;

  return (
    <>
      <Hero>
        <Wallet size={34} />
        <div>
          <Big>{ngn(stats.m)}</Big>
          <span>spent this month{left !== null ? ` · ${left >= 0 ? `${ngn(left)} left` : `${ngn(-left)} over budget`}` : ""}</span>
        </div>
      </Hero>

      {(perDay !== null || stats.inc > 0) && (
        <Card title="Your money this month">
          {stats.inc > 0 && <Note>Money in {ngn(stats.inc)} · spent {ngn(stats.m)} · {net >= 0 ? `${ngn(net)} left over` : `${ngn(-net)} more spent than you received`}</Note>}
          {perDay !== null && <Note>To stay on budget you can spend about <b>{ngn(perDay)} a day</b> for the next {stats.daysLeft} days. So far you average {ngn(stats.avg)} a day.</Note>}
        </Card>
      )}

      <Card title={income ? "Add money in" : "Add spending"}>
        <Chips><Chip on={!income} onClick={() => { setIncome(false); setCat(CATS[0]); }}>Money out</Chip><Chip on={income} onClick={() => { setIncome(true); setCat(INCOME_CATS[0]); }}>Money in</Chip></Chips>
        <Grid2>
          <input placeholder="Amount (₦)" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <input placeholder="What for? (optional)" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        </Grid2>
        <Chips>{(income ? INCOME_CATS : CATS).map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{c}</Chip>)}</Chips>
        <Btn primary disabled={!amount.trim()} onClick={add}><Plus size={16} /> {income ? "Add income" : "Add"}</Btn>
      </Card>

      <Card title="Monthly budget">
        <input placeholder="Set a limit for this month (₦)" inputMode="numeric" value={limit ? String(limit) : ""} onChange={(e) => setLimit(Math.max(0, Number(e.target.value.replace(/,/g, "")) || 0))} />
        {limit > 0 && <Bar percent={(stats.m / limit) * 100} />}
        {limit > 0 && stats.m / limit >= 0.8 && <Note>{stats.m > limit ? "You are over your budget this month." : "You have used more than 80% of this month's budget."}</Note>}
      </Card>

      <Card title="Where it went (this month)">
        {stats.cats.length === 0 && <Note>Nothing recorded this month yet.</Note>}
        {stats.cats.map(([c, v]) => (
          <div key={c} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem" }}><span>{c}</span><b>{ngn(v)}</b></div>
            <Bar percent={stats.m ? (v / stats.m) * 100 : 0} />
          </div>
        ))}
        <Note>This week {ngn(stats.w)} · last week {ngn(stats.lw)}{stats.lw > 0 ? ` (${stats.w > stats.lw ? "up" : "down"} ${Math.abs(Math.round(((stats.w - stats.lw) / stats.lw) * 100))}%)` : ""}</Note>
        <Btn onClick={() => askSmith(summary, navigate)}>Ask Smith where to cut back</Btn>
      </Card>

      {(entries.length > 0 || removed) && (
        <Card title="Recent">
          {entries.slice(0, 12).map((e) => (
            <Item key={e.id}>
              <Grow><div style={{ fontSize: "0.9rem" }}>{e.cat}{e.note ? ` · ${e.note}` : ""}</div><Note>{e.date}</Note></Grow>
              <b style={{ color: e.income ? "#15803d" : undefined }}>{e.income ? "+" : ""}{ngn(e.amount)}</b>
              <IconBtn aria-label="Delete" onClick={() => { setRemoved(e); setEntries((l) => l.filter((x) => x.id !== e.id)); }}><Trash2 size={15} /></IconBtn>
            </Item>
          ))}
          {removed && <Btn onClick={() => { setEntries((l) => [removed, ...l].sort((a, b) => b.date.localeCompare(a.date))); setRemoved(null); }}>Undo delete</Btn>}
          <Btn onClick={exportCsv}>Download as spreadsheet (CSV)</Btn>
        </Card>
      )}
      <Note>Saved on this device only. Nothing here is sent anywhere unless you tap "Ask Smith".</Note>
    </>
  );
}
