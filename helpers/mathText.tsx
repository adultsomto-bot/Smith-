// Turns LaTeX that a model sometimes writes ($E = P \times t$, \frac{a}{b}, x^2 ...) into readable Unicode text.
// No maths library is needed, and code blocks / inline code are left exactly as they are.
const SYMBOLS: Record<string, string> = {
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", approx: "≈", neq: "≠", ne: "≠", le: "≤", leq: "≤", ge: "≥", geq: "≥",
  to: "→", rightarrow: "→", Rightarrow: "⇒", leftarrow: "←", leftrightarrow: "↔", infty: "∞", degree: "°", circ: "°",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", theta: "θ", lambda: "λ", mu: "μ", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", omega: "ω", eta: "η", nu: "ν", kappa: "κ", psi: "ψ", chi: "χ", zeta: "ζ",
  Delta: "Δ", Sigma: "Σ", Omega: "Ω", Pi: "Π", Phi: "Φ", Theta: "Θ", Gamma: "Γ", Lambda: "Λ",
  sum: "Σ", int: "∫", partial: "∂", nabla: "∇", sqrt: "√", propto: "∝", ldots: "…", dots: "…", cdots: "⋯",
  in: "∈", forall: "∀", exists: "∃", angle: "∠", perp: "⊥", parallel: "∥", ohm: "Ω", hbar: "ħ", ell: "ℓ",
};
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "n": "ⁿ", "i": "ⁱ", "(": "⁽", ")": "⁾" };
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "i": "ᵢ", "n": "ₙ", "x": "ₓ", "o": "ₒ" };

const script = (s: string, map: Record<string, string>, mark: string) => {
  const t = s.replace(/\s/g, "");
  return [...t].every((c) => map[c]) ? [...t].map((c) => map[c]).join("") : s.length > 1 ? `${mark}(${s})` : `${mark}${s}`;
};
// Finds the {...} group that starts at index i (s[i] === "{"), returning its inside and the index after it.
const group = (s: string, i: number): [string, number] | null => {
  if (s[i] !== "{") return null;
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "{") d++;
    else if (s[j] === "}" && --d === 0) return [s.slice(i + 1, j), j + 1];
  }
  return null;
};

export function latexToText(src: string): string {
  let s = src;
  s = s.replace(/\\(?:left|right|big|Big|bigg|Bigg)\b\s*/g, "").replace(/\\[,;:! ]/g, " ").replace(/\\quad|\\qquad/g, "  ");
  // \text{..}, \mathrm{..}, \textbf{..} etc. keep their contents
  for (let k = 0; k < 6; k++) s = s.replace(/\\(?:text|mathrm|mathbf|textbf|mathit|operatorname|mbox|boldsymbol|vec|bar|hat)\s*\{([^{}]*)\}/g, "$1");
  // \frac{a}{b} and \sqrt{x}
  for (let guard = 0; guard < 20; guard++) {
    const m = /\\d?frac\s*(?=\{)/.exec(s);
    if (!m) break;
    const a = group(s, m.index + m[0].length);
    const b2 = a && group(s, a[1]);
    if (!a || !b2) { s = s.slice(0, m.index) + s.slice(m.index + m[0].length); continue; }
    const wrap = (x: string) => (/^[\w.]+$/.test(x) ? x : `(${x})`);
    s = s.slice(0, m.index) + `${wrap(a[0])}/${wrap(b2[0])}` + s.slice(b2[1]);
  }
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, x: string) => (/^[\w.]+$/.test(x) ? `√${x}` : `√(${x})`));
  s = s.replace(/\^\{?\\circ\}?/g, "°");
  s = s.replace(/\\([A-Za-z]+)/g, (m, name: string) => SYMBOLS[name] ?? m);
  s = s.replace(/\\%/g, "%").replace(/\\\$/g, "$").replace(/\\_/g, "_").replace(/\\&/g, "&");
  s = s.replace(/\^\{([^{}]*)\}/g, (_m, x: string) => script(x, SUP, "^")).replace(/\^([A-Za-z0-9+-])/g, (_m, x: string) => SUP[x] ?? `^${x}`);
  s = s.replace(/_\{([^{}]*)\}/g, (_m, x: string) => script(x, SUB, "_")).replace(/_([0-9])/g, (_m, x: string) => SUB[x] ?? `_${x}`);
  return s.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

const looksMath = (inner: string) => /[\\^_{}]/.test(inner) || /^[A-Za-z]{1,2}$/.test(inner) || /^[A-Za-z]\s*[=+\-*/<>]\s*[\w.]+$/.test(inner);

export function cleanMath(md: string): string {
  // Leave fenced code and inline code alone.
  return md
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part
        .replace(/\$\$([\s\S]+?)\$\$/g, (_m, x: string) => `\n\n${latexToText(x)}\n\n`)
        .replace(/\\\[([\s\S]+?)\\\]/g, (_m, x: string) => `\n\n${latexToText(x)}\n\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_m, x: string) => latexToText(x))
        .replace(/(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w$])/g, (m, x: string) => (looksMath(x) ? latexToText(x) : m));
    })
    .join("");
}
