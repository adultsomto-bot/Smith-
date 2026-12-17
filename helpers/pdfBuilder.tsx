import { cleanMath } from "./mathText";
// Builds a clean text PDF (A4, standard fonts, no libraries) from the same markdown Smith writes in chat.
import { parseBlocks, plain } from "./fileBuilders";

const W = 595.28;
const H = 841.89;
const M = 56;

const HELV = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584"
  .split(" ")
  .map(Number);

const MAP: Record<string, string> = {
  "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "-", " ": " ",
  "₦": "N", "→": "->", "←": "<-", "✓": "v", "✔": "v", "×": "x", "≤": "<=", "≥": ">=", "≠": "!=",
  "≈": "~", "∞": "infinity", "√": "sqrt ", "π": "pi", "Δ": "Delta ", "Σ": "Sum ", "Ω": "ohm", "μ": "u", "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta",
  "θ": "theta", "λ": "lambda", "ρ": "rho", "σ": "sigma", "τ": "tau", "φ": "phi", "ω": "omega", "η": "eta", "ε": "epsilon", "∫": "integral ", "∂": "d", "∝": " is proportional to ",
  "⇒": "=>", "↔": "<->", "∈": " in ", "⁺": "^+", "⁻": "^-", "ⁿ": "^n", "⁴": "^4", "⁵": "^5", "⁶": "^6", "⁷": "^7", "⁸": "^8", "⁹": "^9", "⁰": "^0",
  "₀": "_0", "₁": "_1", "₂": "_2", "₃": "_3", "₄": "_4", "₅": "_5", "₆": "_6", "₇": "_7", "₈": "_8", "₉": "_9", "ₙ": "_n", "ᵢ": "_i", "ₓ": "_x", "⋯": "...",
};

/** Keeps only what the standard PDF fonts can draw. */
function clean(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if (MAP[ch] !== undefined) out += MAP[ch];
    else if ((c >= 32 && c < 127) || (c >= 161 && c <= 255)) out += ch;
    else if (c === 9) out += "  ";
    else if (c > 255) out += "";
    else out += c < 32 ? "" : "?";
  }
  return out;
}

const width = (text: string, size: number, bold: boolean, mono: boolean) => {
  if (mono) return text.length * 0.6 * size;
  let w = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c < 127 ? HELV[c - 32] : 556;
  }
  return (w / 1000) * size * (bold ? 1.07 : 1.0) * 1.02;
};

function wrap(text: string, size: number, bold: boolean, mono: boolean, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      if (word === "") continue;
      const trial = line + word;
      if (width(trial, size, bold, mono) <= maxW || line === "") {
        line = trial;
        // A single very long word is cut so it never runs off the page.
        while (width(line, size, bold, mono) > maxW && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && width(line.slice(0, cut), size, bold, mono) > maxW) cut--;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else {
        lines.push(line.trimEnd());
        line = word.trimStart();
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

type Item = { text: string; size: number; font: "F1" | "F2" | "F3"; x: number; gap: number; gray?: number };

export function buildPdfBytes(title: string, md0: string): Uint8Array {
  const md = cleanMath(md0).replace(/\[\[\s*IMAGE[^\]]*\]\]/gi, "").replace(/^[ \t]*:::.*$/gm, "");
  const items: Item[] = [];
  const addLines = (text: string, size: number, font: Item["font"], indent: number, gap: number, gray?: number) => {
    const lines = wrap(clean(text), size, font === "F2", font === "F3", W - 2 * M - indent);
    lines.forEach((l, i) => items.push({ text: l, size, font, x: M + indent, gap: i === 0 ? gap : 0, gray }));
  };
  addLines(title, 20, "F2", 0, 0);
  addLines("Made with Smith", 9, "F1", 0, 2, 0.5);
  for (const b of parseBlocks(md)) {
    if (b.k === "h") addLines(plain(b.text), b.level === 1 ? 17 : b.level === 2 ? 14 : 12, "F2", 0, 12);
    else if (b.k === "p") addLines(plain(b.text), 11, "F1", 0, 7);
    else if (b.k === "li") addLines(`${b.ordered ? `${b.n}.` : "-"} ${plain(b.text)}`, 11, "F1", 12 + b.depth * 14, 3);
    else if (b.k === "quote") addLines(plain(b.text), 11, "F1", 14, 7, 0.35);
    else if (b.k === "code") addLines(b.text, 9, "F3", 8, 7);
    else if (b.k === "table") b.rows.forEach((r, i) => addLines(r.map(plain).join("   |   "), 10, i === 0 ? "F2" : "F1", 0, i === 0 ? 8 : 3));
  }

  // Place the lines on pages.
  const pages: string[] = [];
  let y = H - M;
  let ops: string[] = [];
  const flush = () => {
    pages.push(ops.join("\n"));
    ops = [];
    y = H - M;
  };
  for (const it of items) {
    const lead = it.size * 1.35;
    if (y - it.gap - lead < M && ops.length) flush();
    y -= ops.length === 0 && y === H - M ? lead : it.gap + lead;
    const g = it.gray ?? 0.1;
    ops.push(`BT ${g} ${g} ${g} rg /${it.font} ${it.size} Tf ${it.x.toFixed(2)} ${y.toFixed(2)} Td (${esc(it.text)}) Tj ET`);
  }
  if (ops.length || pages.length === 0) flush();

  // Objects: 1 catalog, 2 pages, 3-5 fonts, then a page + content pair per page.
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
  pages.forEach((content, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  // Every character is Latin-1, so one byte per character.
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (pdf += `${String(o).padStart(10, "0")} 00000 n \n`));
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const out = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) out[i] = pdf.charCodeAt(i) & 255;
  return out;
}
