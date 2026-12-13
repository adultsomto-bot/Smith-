// Builds real Word (.docx), Excel (.xlsx), PowerPoint (.pptx) and CSV files in the browser from a Markdown answer.
// No libraries and no server: a tiny uncompressed zip writer plus hand-written Office XML.

// ---------------------------------------------------------------- zip (store only)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipFiles(files: { name: string; data: string | Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => [v & 255, (v >> 8) & 255];
  const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const dosTime = 0x6000; // 12:00
  const dosDate = (46 << 9) | (1 << 5) | 1; // 2026-01-01
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const header = new Uint8Array([
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0),
    ]);
    chunks.push(header, name, data);
    central.push(
      new Uint8Array([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0),
        ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
      ]),
      name,
    );
    offset += header.length + name.length + data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
    ...u32(centralSize), ...u32(offset), ...u16(0),
  ]);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

// ---------------------------------------------------------------- markdown blocks

export type Block =
  | { k: "h"; level: 1 | 2 | 3; text: string }
  | { k: "p"; text: string }
  | { k: "li"; ordered: boolean; n: number; text: string; depth: number }
  | { k: "table"; rows: string[][] }
  | { k: "code"; text: string; lang: string }
  | { k: "quote"; text: string };

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

export function parseBlocks(md: string): Block[] {
  const lines = md.replace(/\r/g, "").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ k: "p", text: para.join(" ").trim() });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (t.startsWith("```")) {
      flush();
      const lang = t.slice(3).trim().toLowerCase();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      if (lang === "csv") {
        const rows = parseCsv(body.join("\n"));
        if (rows.length) out.push({ k: "table", rows });
      } else out.push({ k: "code", text: body.join("\n"), lang });
      continue;
    }
    if (!t) {
      flush();
      continue;
    }
    if (/^\|.*\|\s*$/.test(t) && i + 1 < lines.length && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1].trim())) {
      flush();
      const rows = [splitRow(t)];
      i += 2;
      while (i < lines.length && /^\|.*\|?\s*$/.test(lines[i].trim()) && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]));
      i--;
      out.push({ k: "table", rows });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      flush();
      out.push({ k: "h", level: Math.min(3, h[1].length) as 1 | 2 | 3, text: h[2].replace(/#+$/, "").trim() });
      continue;
    }
    const ul = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    const ol = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flush();
      const indent = (ul ? ul[1] : ol![1]).length;
      out.push({ k: "li", ordered: !!ol, n: ol ? Number(ol[2]) : 0, text: (ul ? ul[2] : ol![3]).trim(), depth: Math.min(3, Math.floor(indent / 2)) });
      continue;
    }
    if (t.startsWith(">")) {
      flush();
      out.push({ k: "quote", text: t.replace(/^>\s?/, "") });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      continue;
    }
    para.push(t);
  }
  flush();
  return out;
}

type Run = { t: string; b?: boolean; i?: boolean; code?: boolean };

export function inlineRuns(text: string): Run[] {
  const runs: Run[] = [];
  const clean = text.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)");
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    if (m.index > last) runs.push({ t: clean.slice(last, m.index) });
    const tok = m[0];
    if (tok.startsWith("`")) runs.push({ t: tok.slice(1, -1), code: true });
    else if (tok.startsWith("**")) runs.push({ t: tok.slice(2, -2), b: true });
    else runs.push({ t: tok.slice(1, -1), i: true });
    last = m.index + tok.length;
  }
  if (last < clean.length) runs.push({ t: clean.slice(last) });
  return runs.length ? runs : [{ t: "" }];
}

export const plain = (text: string) => inlineRuns(text).map((r) => r.t).join("");

// eslint-disable-next-line no-control-regex
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const toBlob = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

// ---------------------------------------------------------------- Word

const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function wRuns(text: string, base: { b?: boolean; color?: string } = {}): string {
  return inlineRuns(text)
    .map((r) => {
      const props = `${r.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="EEF4F9"/>' : ""}${r.b || base.b ? "<w:b/>" : ""}${r.i ? "<w:i/>" : ""}${base.color ? `<w:color w:val="${base.color}"/>` : ""}`;
      return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(r.t)}</w:t></w:r>`;
    })
    .join("");
}

export function buildDocxBytes(title: string, md: string): Uint8Array {
  const blocks = parseBlocks(md);
  const body: string[] = [];
  if (title.trim() && !(blocks[0]?.k === "h" && blocks[0].level === 1)) body.push(`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t xml:space="preserve">${xml(title.trim())}</w:t></w:r></w:p>`);
  for (const b of blocks) {
    if (b.k === "h") body.push(`<w:p><w:pPr><w:pStyle w:val="Heading${b.level}"/></w:pPr>${wRuns(b.text)}</w:p>`);
    else if (b.k === "p") body.push(`<w:p>${wRuns(b.text)}</w:p>`);
    else if (b.k === "quote") body.push(`<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr>${wRuns(b.text)}</w:p>`);
    else if (b.k === "li") {
      const left = 720 + b.depth * 360;
      const mark = b.ordered ? `${b.n}.` : b.depth > 0 ? "–" : "•";
      body.push(`<w:p><w:pPr><w:ind w:left="${left}" w:hanging="360"/><w:spacing w:after="60"/></w:pPr><w:r><w:t xml:space="preserve">${mark}</w:t></w:r><w:r><w:tab/></w:r>${wRuns(b.text)}</w:p>`);
    } else if (b.k === "code") {
      const lines = b.text.split("\n").map((l) => `<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve">${xml(l)}</w:t></w:r>`);
      body.push(`<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F1F6FA"/><w:spacing w:before="80" w:after="120"/></w:pPr>${lines.join("<w:r><w:br/></w:r>")}</w:p>`);
    } else if (b.k === "table") {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const border = ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="9CB4C8"/>`).join("");
      const rows = b.rows.map((r, ri) => {
        const cells = Array.from({ length: cols }, (_, ci) => {
          const head = ri === 0;
          return `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(5000 / cols)}" w:type="pct"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="D6EBFA"/>' : ""}</w:tcPr><w:p>${wRuns(r[ci] ?? "", { b: head })}</w:p></w:tc>`;
        });
        return `<w:tr>${ri === 0 ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells.join("")}</w:tr>`;
      });
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${Math.floor(9000 / cols)}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl><w:p/>`);
    }
  }
  body.push(`<w:p><w:pPr><w:spacing w:before="360"/></w:pPr><w:r><w:rPr><w:color w:val="7A8FA0"/><w:sz w:val="18"/></w:rPr><w:t>Made with Smith</w:t></w:r></w:p>`);
  const document = `${XML_HEAD}<w:document ${W_NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const heading = (id: string, name: string, size: number, color: string) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/></w:pPr><w:rPr><w:b/><w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const styles = `${XML_HEAD}<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading("Title", "Title", 44, "1D8FD1")}${heading("Heading1", "heading 1", 32, "1D8FD1")}${heading("Heading2", "heading 2", 28, "1B6FA3")}${heading("Heading3", "heading 3", 24, "10263A")}<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="540"/></w:pPr><w:rPr><w:i/><w:color w:val="456078"/></w:rPr></w:style></w:styles>`;
  return zipFiles([
    { name: "[Content_Types].xml", data: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
    { name: "_rels/.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: "word/_rels/document.xml.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: styles },
  ]);
}

// ---------------------------------------------------------------- Excel

const colName = (i: number) => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const isNumber = (s: string) => /^-?(0|[1-9]\d{0,14})(\.\d{1,10})?$/.test(s.trim());

export function tablesIn(md: string): string[][][] {
  return parseBlocks(md).flatMap((b) => (b.k === "table" ? [b.rows] : []));
}

export function buildXlsxBytes(title: string, md: string): Uint8Array {
  let tables = tablesIn(md).map((rows) => rows.map((r) => r.map(plain)));
  if (!tables.length) {
    const rows = parseBlocks(md)
      .filter((b) => b.k !== "code")
      .map((b) => [plain("text" in b ? b.text : "")])
      .filter((r) => r[0]);
    tables = [rows.length ? rows : [[title || "Smith"]]];
  }
  const used = new Set<string>();
  const sheets = tables.slice(0, 20).map((rows, i) => {
    let name = (tables.length === 1 && title ? title : `Table ${i + 1}`).replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 31) || `Sheet ${i + 1}`;
    while (used.has(name.toLowerCase())) name = `${name.slice(0, 27)} ${i + 1}`;
    used.add(name.toLowerCase());
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const widths = Array.from({ length: cols }, (_, c) => Math.min(60, Math.max(8, ...rows.map((r) => (r[c] ?? "").length + 2))));
    const sheetRows = rows.slice(0, 5000).map((r, ri) => {
      const cells = r.map((v, ci) => {
        const ref = `${colName(ci)}${ri + 1}`;
        const style = ri === 0 && rows.length > 1 ? ' s="1"' : ' s="2"';
        const t = v.trim();
        if (t.startsWith("=") && t.length > 1 && ri > 0) return `<c r="${ref}"${style}><f>${xml(t.slice(1))}</f></c>`;
        if (isNumber(t)) return `<c r="${ref}"${style}><v>${t}</v></c>`;
        return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      });
      return `<row r="${ri + 1}">${cells.join("")}</row>`;
    });
    const xmlSheet = `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${sheetRows.join("")}</sheetData></worksheet>`;
    return { name, xml: xmlSheet };
  });
  const styles = `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD6EBFA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF9CB4C8"/></left><right style="thin"><color rgb="FF9CB4C8"/></right><top style="thin"><color rgb="FF9CB4C8"/></top><bottom style="thin"><color rgb="FF9CB4C8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return zipFiles([
    { name: "[Content_Types].xml", data: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: styles },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}

export function buildCsv(md: string): string | null {
  const t = tablesIn(md)[0];
  if (!t) return null;
  const q = (v: string) => {
    const s = plain(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${t.map((r) => r.map(q).join(",")).join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------- PowerPoint

type Slide = { title: string; bullets: { text: string; level: number; bold?: boolean }[] };

export function slidesFrom(title: string, md: string): Slide[] {
  const all = parseBlocks(md);
  if (all[0]?.k === "h" && all[0].level === 1) {
    title = plain(all[0].text);
    all.shift();
  }
  const slides: Slide[] = [{ title: title || "Presentation", bullets: [{ text: "Made with Smith", level: 0 }] }];
  let cur: Slide | null = null;
  const push = (b: { text: string; level: number; bold?: boolean }) => {
    if (!cur) {
      cur = { title: title || "Overview", bullets: [] };
      slides.push(cur);
    }
    if (cur.bullets.length >= 7) {
      cur = { title: `${cur.title.replace(/ \(cont\.\)$/, "")} (cont.)`, bullets: [] };
      slides.push(cur);
    }
    cur.bullets.push(b);
  };
  for (const b of all) {
    if (b.k === "h" && b.level <= 2) {
      cur = { title: plain(b.text).slice(0, 80), bullets: [] };
      slides.push(cur);
    } else if (b.k === "h") push({ text: plain(b.text), level: 0, bold: true });
    else if (b.k === "p") push({ text: plain(b.text).slice(0, 260), level: 0 });
    else if (b.k === "quote") push({ text: plain(b.text).slice(0, 260), level: 0 });
    else if (b.k === "li") push({ text: plain(b.text).slice(0, 260), level: Math.min(2, b.depth) });
    else if (b.k === "table") for (const r of b.rows.slice(0, 12)) push({ text: r.map(plain).join("  |  ").slice(0, 260), level: 0, bold: r === b.rows[0] });
    else if (b.k === "code") for (const l of b.text.split("\n").slice(0, 6)) if (l.trim()) push({ text: l.slice(0, 120), level: 0 });
  }
  return slides.filter((s, i) => i === 0 || s.bullets.length > 0);
}

const A_NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

const THEME = `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Smith"><a:themeElements><a:clrScheme name="Smith"><a:dk1><a:srgbClr val="10263A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1B6FA3"/></a:dk2><a:lt2><a:srgbClr val="EAF5FD"/></a:lt2><a:accent1><a:srgbClr val="1D8FD1"/></a:accent1><a:accent2><a:srgbClr val="39B54A"/></a:accent2><a:accent3><a:srgbClr val="F5A623"/></a:accent3><a:accent4><a:srgbClr val="E4572E"/></a:accent4><a:accent5><a:srgbClr val="7B61FF"/></a:accent5><a:accent6><a:srgbClr val="17BEBB"/></a:accent6><a:hlink><a:srgbClr val="1D8FD1"/></a:hlink><a:folHlink><a:srgbClr val="7B61FF"/></a:folHlink></a:clrScheme><a:fontScheme name="Smith"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Smith"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

const emptyTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';

function textBox(id: number, name: string, x: number, y: number, w: number, h: number, paras: string, anchor = "t"): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

const rect = (id: number, x: number, y: number, w: number, h: number, color: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Accent ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-GB"/></a:p></p:txBody></p:sp>`;

const para = (text: string, size: number, opts: { bold?: boolean; color?: string; bullet?: boolean; level?: number; algn?: string } = {}) => {
  const lvl = opts.level ?? 0;
  const ppr = opts.bullet
    ? `<a:pPr marL="${342900 + lvl * 342900}" indent="-285750" algn="l"><a:spcBef><a:spcPts val="600"/></a:spcBef><a:buFont typeface="Arial"/><a:buChar char="${lvl ? "–" : "•"}"/></a:pPr>`
    : `<a:pPr algn="${opts.algn ?? "l"}"><a:buNone/></a:pPr>`;
  return `<a:p>${ppr}<a:r><a:rPr lang="en-GB" sz="${size}"${opts.bold ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${opts.color ?? "10263A"}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(text)}</a:t></a:r></a:p>`;
};

export function buildPptxBytes(title: string, md: string): Uint8Array {
  const slides = slidesFrom(title, md);
  const W = 12192000;
  const H = 6858000;
  const slideXml = slides.map((s, i) => {
    let shapes: string;
    if (i === 0) {
      shapes = rect(2, 0, 0, W, H, "EAF5FD") + rect(3, 609600, 2700000, 1400000, 80000, "1D8FD1") +
        textBox(4, "Title", 609600, 1000000, W - 1219200, 1600000, para(s.title, 4400, { bold: true, color: "10263A" }), "b") +
        textBox(5, "Subtitle", 609600, 3000000, W - 1219200, 600000, para(s.bullets[0]?.text ?? "", 2000, { color: "456078" }));
    } else {
      const n = s.bullets.length;
      const size = n > 6 ? 1800 : n > 4 ? 2000 : 2200;
      shapes = rect(2, 0, 0, W, 180000, "1D8FD1") +
        textBox(3, "Title", 609600, 420000, W - 1219200, 900000, para(s.title, 3200, { bold: true, color: "1B6FA3" }), "ctr") +
        textBox(4, "Content", 609600, 1500000, W - 1219200, H - 2200000, s.bullets.map((b) => para(b.text, size, { bullet: !b.bold, bold: b.bold, level: b.level })).join("")) +
        textBox(5, "Footer", 609600, H - 450000, W - 1219200, 300000, para(`Made with Smith  ·  ${i}`, 1100, { color: "7A8FA0" }));
    }
    return `${XML_HEAD}<p:sld ${A_NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  });
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const rels = (items: string) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  return zipFiles([
    { name: "[Content_Types].xml", data: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", data: rels(rel("rId1", "officeDocument", "ppt/presentation.xml")) },
    { name: "ppt/presentation.xml", data: `${XML_HEAD}<p:presentation ${A_NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
    { name: "ppt/_rels/presentation.xml.rels", data: rels(rel("rId1", "slideMaster", "slideMasters/slideMaster1.xml") + slides.map((_, i) => rel(`rId${i + 2}`, "slide", `slides/slide${i + 1}.xml`)).join("") + rel(`rId${slides.length + 2}`, "theme", "theme/theme1.xml")) },
    { name: "ppt/slideMasters/slideMaster1.xml", data: `${XML_HEAD}<p:sldMaster ${A_NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${emptyTree}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>` },
    { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: rels(rel("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml") + rel("rId2", "theme", "../theme/theme1.xml")) },
    { name: "ppt/slideLayouts/slideLayout1.xml", data: `${XML_HEAD}<p:sldLayout ${A_NS} type="blank" preserve="1"><p:cSld name="Blank">${emptyTree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: rels(rel("rId1", "slideMaster", "../slideMasters/slideMaster1.xml")) },
    { name: "ppt/theme/theme1.xml", data: THEME },
    ...slideXml.flatMap((x, i) => [
      { name: `ppt/slides/slide${i + 1}.xml`, data: x },
      { name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels(rel("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml")) },
    ]),
  ]);
}

// ---------------------------------------------------------------- browser helpers

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const fileBase = (title: string) => title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 50) || "smith";

export async function downloadPdf(title: string, md: string) {
  const { buildPdfBytes } = await import("./pdfBuilder");
  saveBlob(toBlob(buildPdfBytes(title, md), "application/pdf"), `${fileBase(title)}.pdf`);
}
export const downloadDocx = (title: string, md: string) => saveBlob(toBlob(buildDocxBytes(title, md), MIME.docx), `${fileBase(title)}.docx`);
export const downloadXlsx = (title: string, md: string) => saveBlob(toBlob(buildXlsxBytes(title, md), MIME.xlsx), `${fileBase(title)}.xlsx`);
export const downloadPptx = (title: string, md: string) => saveBlob(toBlob(buildPptxBytes(title, md), MIME.pptx), `${fileBase(title)}.pptx`);
export const downloadMarkdown = (title: string, md: string) => saveBlob(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${fileBase(title)}.md`);
export const downloadText = (title: string, md: string) => saveBlob(new Blob([parseBlocks(md).map((b) => (b.k === "table" ? b.rows.map((r) => r.map(plain).join("\t")).join("\n") : b.k === "code" ? b.text : plain(b.text))).join("\n\n")], { type: "text/plain;charset=utf-8" }), `${fileBase(title)}.txt`);
export function downloadCsv(title: string, md: string): boolean {
  const csv = buildCsv(md);
  if (!csv) return false;
  saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${fileBase(title)}.csv`);
  return true;
}

/** A sensible file title for one answer: its first heading, or its first few words. */
export function titleFor(md: string): string {
  const h = /^#{1,3}\s+(.+)$/m.exec(md);
  const text = h ? h[1] : md.replace(/[#*`>|_\-]/g, " ").trim().split(/\s+/).slice(0, 7).join(" ");
  return plain(text).slice(0, 60) || "Smith answer";
}
