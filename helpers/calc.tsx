// An exact calculator and unit converter for Smith: no eval, only a small hand-written parser.

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  min: Math.min, max: Math.max, pow: Math.pow, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  rad: (d) => (d * Math.PI) / 180, deg: (r) => (r * 180) / Math.PI,
  fact: (n) => {
    if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error("factorial needs a whole number from 0 to 170");
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  },
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };

export function calculate(expr: string): number {
  const src = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,(?=\d{3}\b)/g, "").replace(/\s+/g, "");
  if (!src || src.length > 300) throw new Error("Give a short expression.");
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (!m) throw new Error(`Unexpected "${src[i] ?? "end"}"`);
    i += m[0].length;
    return Number(m[0]);
  };
  const atom = (): number => {
    const c = peek();
    if (c === "(") {
      i++;
      const v = add();
      if (peek() !== ")") throw new Error("Missing )");
      i++;
      return v;
    }
    if (c && /[a-z]/i.test(c)) {
      const m = /^[a-z][a-z0-9]*/i.exec(src.slice(i))![0].toLowerCase();
      i += m.length;
      if (m in CONSTS && peek() !== "(") return CONSTS[m];
      const fn = FUNCS[m];
      if (!fn || peek() !== "(") throw new Error(`Unknown name "${m}"`);
      i++;
      const args: number[] = [];
      if (peek() !== ")") {
        args.push(add());
        while (peek() === ",") {
          i++;
          args.push(add());
        }
      }
      if (peek() !== ")") throw new Error("Missing )");
      i++;
      return fn(...args);
    }
    return num();
  };
  const postfix = (): number => {
    let v = atom();
    while (peek() === "%" || peek() === "!") {
      v = peek() === "%" ? v / 100 : FUNCS.fact(v);
      i++;
    }
    return v;
  };
  const unary = (): number => {
    if (peek() === "-") { i++; return -unary(); }
    if (peek() === "+") { i++; return unary(); }
    return pow();
  };
  const pow = (): number => {
    const base = postfix();
    if (peek() === "^" || (peek() === "*" && src[i + 1] === "*")) {
      i += peek() === "^" ? 1 : 2;
      return Math.pow(base, unary());
    }
    return base;
  };
  const mul = (): number => {
    let v = unary();
    for (;;) {
      const c = peek();
      if (c === "*" && src[i + 1] !== "*") { i++; v *= unary(); }
      else if (c === "/") { i++; v /= unary(); }
      else if (c === "(" || (c && /[a-z]/i.test(c))) v *= unary(); // 2(3+4), 2pi
      else return v;
    }
  };
  const add = (): number => {
    let v = mul();
    for (;;) {
      if (peek() === "+") { i++; v += mul(); }
      else if (peek() === "-") { i++; v -= mul(); }
      else return v;
    }
  };
  const result = add();
  if (i < src.length) throw new Error(`Unexpected "${src[i]}"`);
  if (!Number.isFinite(result)) throw new Error("The result is not a finite number (check for division by zero).");
  return result;
}

// Units: factor to a base unit per family. Temperature is handled separately.
const FAMILIES: Record<string, Record<string, number>> = {
  length: { m: 1, meter: 1, metre: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, mile: 1609.344, yd: 0.9144, ft: 0.3048, foot: 0.3048, feet: 0.3048, in: 0.0254, inch: 0.0254, nmi: 1852 },
  mass: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, pound: 0.45359237, oz: 0.028349523125, tonne: 1000, t: 1000, stone: 6.35029318 },
  volume: { l: 1, litre: 1, liter: 1, ml: 0.001, gal: 3.785411784, gallon: 3.785411784, qt: 0.946352946, pt: 0.473176473, cup: 0.2365882365, floz: 0.0295735295625, tbsp: 0.01478676478125, tsp: 0.00492892159375, m3: 1000 },
  speed: { "m/s": 1, "km/h": 1 / 3.6, kph: 1 / 3.6, mph: 0.44704, knot: 0.514444, "ft/s": 0.3048 },
  area: { m2: 1, km2: 1e6, cm2: 1e-4, ha: 1e4, acre: 4046.8564224, ft2: 0.09290304, in2: 6.4516e-4, mi2: 2589988.110336 },
  data: { b: 1, byte: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, kib: 1024, mib: 1048576, gib: 1073741824 },
  time: { s: 1, sec: 1, min: 60, h: 3600, hr: 3600, day: 86400, week: 604800, ms: 0.001, year: 31557600 },
  energy: { j: 1, kj: 1000, cal: 4.184, kcal: 4184, wh: 3600, kwh: 3.6e6 },
  pressure: { pa: 1, kpa: 1000, bar: 1e5, psi: 6894.757293168, atm: 101325 },
  power: { w: 1, kw: 1000, hp: 745.699872 },
};
const norm = (u: string) => u.trim().toLowerCase().replace(/^degrees?\s+/, "").replace(/°/g, "").replace(/\s+/g, "");

export function convertUnits(value: number, from: string, to: string): { value: number; family: string } {
  const a = norm(from);
  const b = norm(to);
  const temps = ["c", "f", "k", "celsius", "fahrenheit", "kelvin"];
  if (temps.includes(a) && temps.includes(b)) {
    const key = (x: string) => x[0];
    const c = key(a) === "c" ? value : key(a) === "f" ? ((value - 32) * 5) / 9 : value - 273.15;
    const out = key(b) === "c" ? c : key(b) === "f" ? (c * 9) / 5 + 32 : c + 273.15;
    return { value: out, family: "temperature" };
  }
  for (const [family, table] of Object.entries(FAMILIES)) {
    const fa = table[a] ?? table[a.replace(/s$/, "")];
    const fb = table[b] ?? table[b.replace(/s$/, "")];
    if (fa !== undefined && fb !== undefined) return { value: (value * fa) / fb, family };
  }
  throw new Error(`Cannot convert ${from} to ${to}.`);
}

/** Up to 12 significant digits without float noise. */
export const tidy = (n: number) => Number(n.toPrecision(12));
