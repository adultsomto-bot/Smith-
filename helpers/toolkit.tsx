// Pure logic for Smith's small offline tools (calculator, flashcards, planner, attendance and the rest). No network, no AI.

// ---------- Scientific calculator ----------
export type CalcResult = { ok: true; value: number } | { ok: false; error: string };
const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs,
  floor: Math.floor, ceil: Math.ceil, round: Math.round,
  fact: (x) => { if (x < 0 || x > 170 || !Number.isInteger(x)) return NaN; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r; },
};
export function calc(input: string, deg = true, ans = 0): CalcResult {
  const src = input.toLowerCase().replace(/×/g, "*").replace(/÷/g, "/").replace(/π/g, "pi").replace(/√/g, "sqrt").replace(/\s+/g, "");
  if (!src) return { ok: false, error: "Type something to calculate." };
  let i = 0;
  const fail = (m: string): never => { throw new Error(m); };
  const toRad = (x: number) => (deg ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (deg ? (x * 180) / Math.PI : x);
  const trig: Record<string, (x: number) => number> = {
    sin: (x) => Math.sin(toRad(x)), cos: (x) => Math.cos(toRad(x)), tan: (x) => Math.tan(toRad(x)),
    asin: (x) => fromRad(Math.asin(x)), acos: (x) => fromRad(Math.acos(x)), atan: (x) => fromRad(Math.atan(x)),
  };
  function expr(): number {
    let v = term();
    while (src[i] === "+" || src[i] === "-") { const op = src[i++]; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  function term(): number {
    let v = unary();
    while (src[i] === "*" || src[i] === "/" || src[i] === "%") {
      const op = src[i++]; const r = unary();
      if (op === "*") v *= r; else if (op === "/") { if (r === 0) fail("Cannot divide by zero."); v /= r; } else v %= r;
    }
    return v;
  }
  function unary(): number {
    if (src[i] === "-") { i++; return -unary(); }
    if (src[i] === "+") { i++; return unary(); }
    return power();
  }
  function power(): number {
    const base = postfix();
    if (src[i] === "^") { i++; return Math.pow(base, unary()); }
    return base;
  }
  function postfix(): number {
    let v = atom();
    while (src[i] === "!") { i++; v = FUNCS.fact(v); }
    return v;
  }
  function atom(): number {
    if (src[i] === "(") { i++; const v = expr(); if (src[i] !== ")") fail("A bracket is not closed."); i++; return v; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(src.slice(i));
    if (num) { i += num[0].length; return Number(num[0]); }
    const id = /^[a-z]+/.exec(src.slice(i));
    if (id) {
      const name = id[0]; i += name.length;
      if (name === "pi") return Math.PI;
      if (name === "e") return Math.E;
      if (name === "ans") return ans;
      const fn = trig[name] ?? FUNCS[name];
      if (!fn) return fail(`I don't know "${name}".`);
      if (src[i] === "(") { i++; const v = expr(); if (src[i] !== ")") fail("A bracket is not closed."); i++; return fn(v); }
      return fn(power());
    }
    return fail("Check the expression.");
  }
  try {
    const v = expr();
    if (i < src.length) fail("Check the expression.");
    if (!Number.isFinite(v)) return { ok: false, error: "That has no real answer." };
    return { ok: true, value: v };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
export const fmtNum = (v: number) => {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e12 || a < 1e-6) return v.toExponential(6).replace(/\.?0+e/, "e");
  return String(Number(v.toPrecision(12)));
};

// ---------- Number bases ----------
const DIGITS = "0123456789abcdef";
export function parseBase(text: string, base: 2 | 8 | 10 | 16): bigint | null {
  const t = text.trim().toLowerCase().replace(/^0[xbo]/, "").replace(/[\s_]/g, "");
  if (!t || t.length > 64) return null;
  let v = 0n;
  for (const ch of t) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) return null;
    v = v * BigInt(base) + BigInt(d);
  }
  return v;
}

// ---------- Resistor colour code ----------
export const COLORS = [
  { id: "black", hex: "#111", digit: 0, mult: 1, tol: null },
  { id: "brown", hex: "#7b4a1e", digit: 1, mult: 10, tol: 1 },
  { id: "red", hex: "#dc2626", digit: 2, mult: 100, tol: 2 },
  { id: "orange", hex: "#f97316", digit: 3, mult: 1e3, tol: null },
  { id: "yellow", hex: "#facc15", digit: 4, mult: 1e4, tol: null },
  { id: "green", hex: "#16a34a", digit: 5, mult: 1e5, tol: 0.5 },
  { id: "blue", hex: "#2563eb", digit: 6, mult: 1e6, tol: 0.25 },
  { id: "violet", hex: "#7c3aed", digit: 7, mult: 1e7, tol: 0.1 },
  { id: "grey", hex: "#9ca3af", digit: 8, mult: 1e8, tol: 0.05 },
  { id: "white", hex: "#f8fafc", digit: 9, mult: 1e9, tol: null },
  { id: "gold", hex: "#d4a017", digit: null, mult: 0.1, tol: 5 },
  { id: "silver", hex: "#c0c0c0", digit: null, mult: 0.01, tol: 10 },
] as const;
export const fmtOhms = (r: number) => (r >= 1e9 ? `${+(r / 1e9).toPrecision(4)} GΩ` : r >= 1e6 ? `${+(r / 1e6).toPrecision(4)} MΩ` : r >= 1e3 ? `${+(r / 1e3).toPrecision(4)} kΩ` : `${+r.toPrecision(4)} Ω`);
/** bands = colour ids; 4 bands (2 digits, multiplier, tolerance) or 5 bands (3 digits, multiplier, tolerance). */
export function resistor(bands: string[]): { ohms: number; tol: number; text: string } | null {
  const c = bands.map((b) => COLORS.find((x) => x.id === b));
  if (c.some((x) => !x) || (c.length !== 4 && c.length !== 5)) return null;
  const nd = c.length - 2;
  let base = 0;
  for (let k = 0; k < nd - 0 - 0 && k < c.length - 2; k++) {
    const d = c[k]!.digit;
    if (d === null) return null;
    base = base * 10 + d;
  }
  const mult = c[c.length - 2]!.mult;
  const tol = c[c.length - 1]!.tol;
  if (tol === null) return null;
  const ohms = base * mult;
  return { ohms, tol, text: `${fmtOhms(ohms)} ±${tol}%` };
}

// ---------- Exam score needed ----------
export const GRADES = [
  { letter: "A", min: 70, points: 5 }, { letter: "B", min: 60, points: 4 }, { letter: "C", min: 50, points: 3 },
  { letter: "D", min: 45, points: 2 }, { letter: "E", min: 40, points: 1 }, { letter: "F", min: 0, points: 0 },
];
export function scoreNeeded(caScore: number, caWeight: number, target: number): { needed: number; possible: boolean; examWeight: number } | null {
  if (![caScore, caWeight, target].every(Number.isFinite) || caWeight < 0 || caWeight >= 100 || caScore < 0 || caScore > caWeight) return null;
  const examWeight = 100 - caWeight;
  const needed = ((target - caScore) / examWeight) * 100; // percent of the exam paper
  return { needed: Math.max(0, needed), possible: needed <= 100, examWeight };
}

// ---------- Groups ----------
export function splitGroups(names: string[], by: "count" | "size", n: number, rnd: () => number = Math.random): string[][] {
  const list = names.map((x) => x.trim()).filter(Boolean);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const groups = Math.max(1, Math.min(list.length || 1, by === "count" ? Math.floor(n) : Math.ceil(list.length / Math.max(1, Math.floor(n)))));
  const out: string[][] = Array.from({ length: groups }, () => []);
  list.forEach((x, i) => out[i % groups].push(x));
  return out;
}

// ---------- Words ----------
export function wordStats(text: string) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const sentences = (text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? []).filter((s) => s.trim()).length;
  return { words, chars: text.length, noSpaces: text.replace(/\s/g, "").length, sentences, paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length, readMin: Math.max(words ? 1 : 0, Math.round(words / 200)), speakMin: Math.max(words ? 1 : 0, Math.round(words / 130)) };
}

// ---------- Dates ----------
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (s: string, n: number) => { const [y, m, d] = s.split("-").map(Number); return todayStr(new Date(y, m - 1, d + n)); };
export const diffDays = (a: string, b: string) => { const p = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d).getTime(); }; return Math.round((p(a) - p(b)) / 86_400_000); };

// ---------- Study planner ----------
export type PlanDay = { date: string; items: string[]; revision?: boolean };
export function studyPlan(topics: string[], exam: string, from = todayStr()): PlanDay[] {
  const list = topics.map((t) => t.trim()).filter(Boolean);
  const days = diffDays(exam, from); // days until the exam; the exam day itself is not a study day
  if (!list.length || days < 1) return [];
  const revisionDays = days >= 6 ? 2 : days >= 3 ? 1 : 0;
  const learnDays = Math.max(1, days - revisionDays);
  const plan: PlanDay[] = [];
  for (let d = 0; d < learnDays; d++) plan.push({ date: addDays(from, d), items: [] });
  list.forEach((t, i) => plan[Math.min(learnDays - 1, Math.floor((i * learnDays) / list.length))].items.push(t));
  for (let r = 0; r < revisionDays; r++) plan.push({ date: addDays(from, learnDays + r), items: r === revisionDays - 1 ? ["Past questions and weak spots"] : ["Quick review of every topic"], revision: true });
  return plan.filter((p) => p.items.length > 0);
}

// ---------- Flashcards (Leitner boxes) ----------
export type Card = { id: string; q: string; a: string; box: number; due: string };
export const BOX_DAYS = [0, 1, 2, 4, 8, 16];
export const cardAfter = (c: Card, right: boolean, today = todayStr()): Card => {
  const box = right ? Math.min(5, c.box + 1) : 0;
  return { ...c, box, due: addDays(today, BOX_DAYS[box] || 0) };
};
export function parseCards(text: string): { q: string; a: string }[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^(.+?)\s*(?:::|\t| - | – | — |=>|;)\s*(.+)$/.exec(l);
    return m ? { q: m[1].trim(), a: m[2].trim() } : null;
  }).filter((x): x is { q: string; a: string } => !!x).slice(0, 300);
}

// ---------- Attendance ----------
export const attendancePct = (present: number, total: number) => (total ? Math.round((present / total) * 1000) / 10 : 100);
/** Classes you can still miss while staying at or above `min` percent for the classes held so far. */
export const canMiss = (present: number, total: number, min = 75) => Math.max(0, Math.floor((present * 100) / min - total));
/** Classes in a row you must attend to climb back to `min` percent. */
export const mustAttend = (present: number, total: number, min = 75) => (attendancePct(present, total) >= min ? 0 : Math.ceil((min * total - 100 * present) / (100 - min)));

// ---------- Habits ----------
export type Habit = { id: string; name: string; days: string[] };
export function streak(days: string[], today = todayStr()): number {
  const set = new Set(days);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
