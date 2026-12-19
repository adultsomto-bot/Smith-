// A small exact maths engine. Before Smith answers a maths question, this solves what it can (arithmetic, one equation,
// simple systems, derivatives and integrals of polynomials) with exact fractions, so the AI can be given the true answer
// to check its working against. It never replaces the AI's explanation; it only stops wrong final answers.
import { calc, fmtNum } from "./toolkit";

// ---------- exact fractions ----------
type Fr = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
const fr = (n: bigint, d = 1n): Fr => { if (d === 0n) throw new Error("div0"); if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; };
const add = (a: Fr, b: Fr) => fr(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Fr, b: Fr) => fr(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Fr, b: Fr) => fr(a.n * b.n, a.d * b.d);
const div = (a: Fr, b: Fr) => fr(a.n * b.d, a.d * b.n);
const isZero = (a: Fr) => a.n === 0n;
const num = (a: Fr) => Number(a.n) / Number(a.d);
const showFr = (a: Fr) => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
const parseDec = (s: string): Fr => {
  const [i, f = ""] = s.split(".");
  return fr(BigInt((i || "0") + f), 10n ** BigInt(f.length));
};

// Work budget: this runs on every chat message, so hostile input (like ((a+b+c+d)^8)^8) must stop early, never hang.
let budget = 0;
const spend = (n = 1) => { budget -= n; if (budget < 0) throw new Error("too big"); };

// ---------- polynomials in several letters ----------
type Poly = Map<string, Fr>; // key like "x2y1" (letters sorted, with powers); "" is the constant term
const pConst = (c: Fr): Poly => (isZero(c) ? new Map() : new Map([["", c]]));
const keyToMap = (k: string) => { const m: Record<string, number> = {}; for (const [, l, p] of k.matchAll(/([a-z])(\d+)/g)) m[l] = Number(p); return m; };
const mapToKey = (m: Record<string, number>) => Object.keys(m).filter((l) => m[l] > 0).sort().map((l) => `${l}${m[l]}`).join("");
const pAdd = (a: Poly, b: Poly, sign = 1): Poly => {
  const r = new Map(a);
  for (const [k, v] of b) { const s = r.get(k) ?? fr(0n); const t = sign === 1 ? add(s, v) : sub(s, v); if (isZero(t)) r.delete(k); else r.set(k, t); }
  return r;
};
const pMul = (a: Poly, b: Poly): Poly => {
  let r: Poly = new Map();
  spend(a.size * b.size);
  for (const [ka, va] of a) for (const [kb, vb] of b) {
    if (va.n > 10n ** 300n || vb.n > 10n ** 300n || va.d > 10n ** 300n) throw new Error("too big");
    const m = keyToMap(ka); for (const [l, p] of Object.entries(keyToMap(kb))) m[l] = (m[l] ?? 0) + p;
    r = pAdd(r, new Map([[mapToKey(m), mul(va, vb)]]));
  }
  return r;
};
const pDeg = (p: Poly) => Math.max(0, ...[...p.keys()].map((k) => Object.values(keyToMap(k)).reduce((x, y) => x + y, 0)));
const pVars = (p: Poly) => [...new Set([...p.keys()].flatMap((k) => Object.keys(keyToMap(k))))].sort();

function parsePoly(src: string): Poly {
  const s = src.toLowerCase().replace(/×/g, "*").replace(/÷/g, "/").replace(/−|–/g, "-").replace(/²/g, "^2").replace(/³/g, "^3").replace(/\s+/g, "");
  let i = 0;
  const bad = (): never => { throw new Error("bad"); };
  const expr = (): Poly => {
    let v = term();
    while (s[i] === "+" || s[i] === "-") { const op = s[i++]; v = pAdd(v, term(), op === "+" ? 1 : -1); }
    return v;
  };
  const term = (): Poly => {
    let v = unary();
    for (;;) {
      if (s[i] === "*") { i++; v = pMul(v, unary()); }
      else if (s[i] === "/") {
        i++; const d = unary();
        if (d.size !== 1 || !d.has("")) bad();
        const c = d.get("")!; const r: Poly = new Map(); for (const [k, x] of v) r.set(k, div(x, c)); v = r;
      } else if (i < s.length && (/[a-z(0-9.]/.test(s[i]))) v = pMul(v, unary());
      else return v;
    }
  };
  const unary = (): Poly => {
    if (s[i] === "-") { i++; return pMul(pConst(fr(-1n)), unary()); }
    if (s[i] === "+") { i++; return unary(); }
    return power();
  };
  const power = (): Poly => {
    const b = atom();
    if (s[i] === "^") {
      i++; let neg = false; if (s[i] === "-") { neg = true; i++; }
      const st = i; while (/\d/.test(s[i] ?? "")) i++;
      if (st === i || neg) bad();
      const e = Number(s.slice(st, i)); if (e > 8) bad();
      let r = pConst(fr(1n)); for (let k = 0; k < e; k++) r = pMul(r, b); return r;
    }
    return b;
  };
  const atom = (): Poly => {
    const c = s[i];
    if (c === "(") { i++; const v = expr(); if (s[i] !== ")") bad(); i++; return v; }
    if (/[0-9.]/.test(c ?? "")) { const st = i; while (/[0-9.]/.test(s[i] ?? "")) i++; return pConst(parseDec(s.slice(st, i))); }
    if (/[a-z]/.test(c ?? "")) { i++; return new Map([[`${c}1`, fr(1n)]]); }
    return bad();
  };
  const r = expr();
  if (i !== s.length) bad();
  return r;
}

// ---------- solving ----------
const intSqrt = (n: bigint): bigint => { if (n < 2n) return n; let x = BigInt(Math.floor(Math.sqrt(Number(n)))); while (x * x > n) x--; while ((x + 1n) * (x + 1n) <= n) x++; return x; };
const sqrtFr = (a: Fr): Fr | null => { if (a.n < 0n) return null; const p = intSqrt(a.n), q = intSqrt(a.d); return p * p === a.n && q * q === a.d ? fr(p, q) : null; };
const f4 = (x: number) => fmtNum(x);

function coeffs(p: Poly, v: string): Fr[] {
  const d = pDeg(p); const out: Fr[] = Array.from({ length: d + 1 }, () => fr(0n));
  for (const [k, c] of p) out[keyToMap(k)[v] ?? 0] = c;
  return out;
}
const evalAt = (c: Fr[], x: Fr) => c.reduceRight((acc, k) => add(mul(acc, x), k), fr(0n));

function ratRoots(c: Fr[]): Fr[] {
  // Rational root theorem on integer-scaled coefficients.
  let L = 1n; for (const k of c) L = (L * k.d) / gcd(L, k.d);
  const ints = c.map((k) => (k.n * L) / k.d);
  const lo = ints.findIndex((x) => x !== 0n);
  const a0 = ints[lo]; const an = ints[ints.length - 1];
  const divisors = (n: bigint) => { n = n < 0n ? -n : n; const r: bigint[] = []; if (n > 10n ** 8n) return r; for (let i = 1n; i * i <= n; i++) if (n % i === 0n) { r.push(i); if (i * i !== n) r.push(n / i); } return r; };
  const found: Fr[] = []; if (lo > 0) found.push(fr(0n));
  const dA = divisors(a0), dN = divisors(an);
  if (dA.length * dN.length > 4000) return found;
  for (const p of dA) for (const q of dN) for (const sg of [1n, -1n]) {
    const x = fr(sg * p, q);
    if (!found.some((f) => f.n === x.n && f.d === x.d) && isZero(evalAt(c, x))) found.push(x);
  }
  return found;
}
function deflate(c: Fr[], r: Fr): Fr[] {
  const n = c.length - 1; const out: Fr[] = new Array(n); let carry = fr(0n);
  for (let i = n; i >= 1; i--) { carry = add(c[i], mul(carry, r)); out[i - 1] = carry; }
  return out;
}
function numericRoots(c: Fr[]): { re: number; im: number }[] {
  const n = c.length - 1; const a = c.map(num); const lead = a[n]; const co = a.map((x) => x / lead);
  let z = Array.from({ length: n }, (_, k) => ({ re: Math.cos((2 * Math.PI * k) / n + 0.4) * 1.3, im: Math.sin((2 * Math.PI * k) / n + 0.4) * 1.3 }));
  const cm = (x: { re: number; im: number }, y: { re: number; im: number }) => ({ re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re });
  const cd = (x: { re: number; im: number }, y: { re: number; im: number }) => { const q = y.re * y.re + y.im * y.im; return { re: (x.re * y.re + x.im * y.im) / q, im: (x.im * y.re - x.re * y.im) / q }; };
  for (let it = 0; it < 400; it++) {
    z = z.map((zi, i) => {
      let p = { re: 1, im: 0 }; for (let k = n - 1; k >= 0; k--) p = { ...cm(p, zi), re: cm(p, zi).re + co[k], im: cm(p, zi).im };
      let q = { re: 1, im: 0 }; z.forEach((zj, j) => { if (j !== i) q = cm(q, { re: zi.re - zj.re, im: zi.im - zj.im }); });
      const d = cd(p, q); return { re: zi.re - d.re, im: zi.im - d.im };
    });
  }
  const big = Math.max(1e-300, ...z.map((r) => Math.hypot(r.re, r.im)));
  return z.map((r) => ({ re: Math.abs(r.re) < 1e-10 * big ? 0 : r.re, im: Math.abs(r.im) < 1e-10 * big ? 0 : r.im }));
}

export function solveOneVar(p: Poly, v: string): string | null {
  const c = coeffs(p, v); const d = c.length - 1;
  if (d === 0) return isZero(c[0]) ? "every value works (identity)" : "no solution";
  if (d > 8) return null;
  const parts: string[] = []; let rest = c;
  const roots: Fr[] = [];
  while (rest.length - 1 > 2) {
    const rr = ratRoots(rest); if (!rr.length) break;
    roots.push(rr[0]); rest = deflate(rest, rr[0]);
  }
  const exact = roots.map((r) => `${v} = ${showFr(r)}`);
  const rd = rest.length - 1;
  if (rd === 1) exact.push(`${v} = ${showFr(div(mul(rest[0], fr(-1n)), rest[1]))}`);
  else if (rd === 2) {
    const [cc, b, a] = rest; const disc = sub(mul(b, b), mul(fr(4n), mul(a, cc)));
    const s = sqrtFr(disc);
    if (s) {
      const two = mul(fr(2n), a);
      exact.push(`${v} = ${showFr(div(add(mul(b, fr(-1n)), s), two))}`, ...(isZero(s) ? [] : [`${v} = ${showFr(div(sub(mul(b, fr(-1n)), s), two))}`]));
    } else {
      const D = num(disc); const A = num(a), B = num(b);
      if (D >= 0) {
        // Numerically stable form: avoids losing the small root when b is much larger than a and c.
        const C = num(cc); const q = -(B + (B >= 0 ? 1 : -1) * Math.sqrt(D)) / 2;
        const r1 = q / A, r2 = q === 0 ? 0 : C / q;
        exact.push(`${v} = ${f4(r1)}`, `${v} = ${f4(r2)}`, `(exact: ${v} = (${showFr(mul(b, fr(-1n)))} ± √${showFr(disc)}) / ${showFr(mul(fr(2n), a))})`);
      } else exact.push(`${v} = ${f4(-B / (2 * A))} ± ${f4(Math.sqrt(-D) / (2 * Math.abs(A)))}i (complex, no real roots)`, `discriminant = ${showFr(disc)}`);
    }
  } else if (rd > 2) {
    const z = numericRoots(rest);
    for (const r of z) exact.push(Math.abs(r.im) < 1e-7 ? `${v} ≈ ${f4(r.re)}` : `${v} ≈ ${f4(r.re)} ${r.im < 0 ? "-" : "+"} ${f4(Math.abs(r.im))}i`);
  }
  parts.push(...exact);
  const joined = parts.join("; ");
  return /NaN|Infinity/.test(joined) ? null : joined;
}

export function solveLinear(eqs: Poly[]): string | null {
  const vars = [...new Set(eqs.flatMap(pVars))].sort();
  if (vars.length < 2 || vars.length > 4 || eqs.length !== vars.length) return null;
  if (eqs.some((e) => pDeg(e) > 1)) return null;
  const n = vars.length;
  const M = eqs.map((e) => [...vars.map((v) => e.get(`${v}1`) ?? fr(0n)), mul(fr(-1n), e.get("") ?? fr(0n))]);
  for (let col = 0; col < n; col++) {
    let piv = -1; for (let r = col; r < n; r++) if (!isZero(M[r][col])) { piv = r; break; }
    if (piv < 0) return "no single solution (the equations are dependent or inconsistent)";
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) if (r !== col && !isZero(M[r][col])) { const f = div(M[r][col], M[col][col]); M[r] = M[r].map((x, k) => sub(x, mul(f, M[col][k]))); }
  }
  return vars.map((v, i) => { const x = div(M[i][n], M[i][i]); return `${v} = ${showFr(x)}${x.d === 1n ? "" : ` (≈ ${f4(num(x))})`}`; }).join("; ");
}

const showPoly = (p: Poly, v: string) => {
  const ks = [...p.keys()].sort((a, b) => (keyToMap(b)[v] ?? 0) - (keyToMap(a)[v] ?? 0));
  if (!ks.length) return "0";
  return ks.map((k, i) => { const c = p.get(k)!; const e = keyToMap(k)[v] ?? 0; const mag = fr(c.n < 0n ? -c.n : c.n, c.d); const body = e === 0 ? showFr(mag) : `${showFr(mag) === "1" ? "" : showFr(mag) + "·"}${v}${e > 1 ? "^" + e : ""}`; return `${c.n < 0n ? (i ? " - " : "-") : i ? " + " : ""}${body}`; }).join("");
};

// ---------- reading the message ----------
const mathy = (t: string) => /^[0-9a-z+\-−*/^().×÷²³]+$/i.test(t) && !(/^[a-z]{2,}$/i.test(t));
const clean = (t: string) => t.replace(/[,;.:?!]+$/, "");
function around(seg: string): [string, string] | null {
  const idx = seg.indexOf("="); if (idx < 0 || seg.indexOf("=", idx + 1) >= 0) return null;
  const left = seg.slice(0, idx).trim().split(/\s+/); const right = seg.slice(idx + 1).trim().split(/\s+/);
  const L: string[] = []; for (let i = left.length - 1; i >= 0; i--) { const t = left[i]; if (!t || !mathy(t.replace(/^[,;:]+/, ""))) break; L.unshift(t.replace(/^[,;:]+/, "")); }
  const R: string[] = []; for (const raw of right) { const t = clean(raw); if (!t || !mathy(t)) break; R.push(t); if (t !== raw) break; }
  if (!L.length || !R.length) return null;
  return [L.join(""), R.join("")];
}
function equations(text: string): Poly[] {
  const out: Poly[] = [];
  for (const seg of text.split(/\n|;|,\s+and\s+|\band\b|\bthen\b|,(?=\s*[a-z0-9(+-][^=,]*=)/i)) {
    const pr = around(seg); if (!pr) continue;
    try { out.push(pAdd(parsePoly(pr[0]), parsePoly(pr[1]), -1)); } catch { /* not an equation */ }
  }
  return out;
}

/** Exact results for what the person asked, or "" when nothing here can be solved reliably. */
export function mathFacts(text: string): string {
  try {
    budget = 1500;
    const t = text.slice(0, 600);
    const lines: string[] = [];
    const eqs = equations(t);
    if (eqs.length === 1) {
      const v = pVars(eqs[0]);
      if (v.length === 1 && pDeg(eqs[0]) >= 1) { const r = solveOneVar(eqs[0], v[0]); if (r) lines.push(`Equation solved exactly: ${r}.`); }
    } else if (eqs.length >= 2) {
      const r = solveLinear(eqs); if (r) lines.push(`System solved exactly: ${r}.`);
    }
    const dm = t.match(/\b(differentiate|derivative of|d\/dx(?: of)?|integrate|integral of|antiderivative of)\s+([0-9a-z+\-*/^().\s×²³]+?)(?:\s+(?:with respect to|wrt|dx|where|and|for)\b|[?.]?$)/i);
    if (dm && !eqs.length) {
      try {
        const p = parsePoly(dm[2]); const v = pVars(p); const x = v[0] ?? "x";
        if (v.length <= 1 && pDeg(p) <= 8) {
          if (/^(differentiate|derivative|d\/dx)/i.test(dm[1])) {
            const r: Poly = new Map(); for (const [k, c] of p) { const e = keyToMap(k)[x] ?? 0; if (e > 0) r.set(e === 1 ? "" : `${x}${e - 1}`, mul(c, fr(BigInt(e)))); }
            lines.push(`Derivative with respect to ${x}, computed exactly: ${showPoly(r, x)}.`);
          } else {
            const r: Poly = new Map(); for (const [k, c] of p) { const e = keyToMap(k)[x] ?? 0; r.set(`${x}${e + 1}`, div(c, fr(BigInt(e + 1)))); }
            lines.push(`Indefinite integral with respect to ${x}, computed exactly: ${showPoly(r, x)} + C.`);
          }
        }
      } catch { /* leave it to the AI */ }
    }
    if (!lines.length && !eqs.length) {
      const m = t.trim().match(/^(?:what is|what's|calculate|compute|evaluate|work out|find|simplify)?\s*([0-9+\-*/^().%×÷!\sa-z]+?)\s*[?=.]?$/i);
      if (m && /\d/.test(m[1]) && /[+\-*/^×÷%!]|sqrt|sin|cos|tan|log|ln/.test(m[1]) && !/[a-z]{2,}/.test(m[1].replace(/sqrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|fact|pi/gi, ""))) {
        const r = calc(m[1]); if (r.ok && Number.isFinite(r.value)) lines.push(`Calculated exactly: ${m[1].trim()} = ${fmtNum(r.value)}${/sin|cos|tan/i.test(m[1]) ? " (angles in degrees)" : ""}.`);
      }
    }
    return lines.join("\n");
  } catch {
    return "";
  }
}
