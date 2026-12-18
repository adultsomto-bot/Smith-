// Smith's chat markup for pictures. Kept in one place so the screen, copy, voice and PDF agree.
//   :::pic <specific thing>   ...text of the item...   :::      a small picture on the left, the text on the right
//   [[IMAGE: <specific thing>]]                                   a small picture on its own
export const PIC_OPEN = /^[ \t]*:::pic[ \t]+(.+?)[ \t]*$/;
export const PIC_CLOSE = /^[ \t]*:::[ \t]*$/;
const IMG_RE = /\[\[\s*IMAGE\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi;

export type Seg = { kind: "md"; md: string } | { kind: "pic"; term: string; body: string } | { kind: "img"; term: string };

/** Splits an answer into plain text, picture-beside-text blocks and lone pictures. An unfinished block (still streaming) is kept as a block. */
export function splitChat(input: string): Seg[] {
  // Hide a marker that is still being typed.
  const text = input.replace(/\[\[\s*I(?:M(?:A(?:G(?:E)?)?)?)?[^\]]*$/i, "").replace(/(^|\n)[ \t]*:{1,3}(?:p(?:i(?:c)?)?)?$/, "$1");
  const out: Seg[] = [];
  const lines = text.split("\n");
  let md: string[] = [];
  const flush = () => {
    const joined = md.join("\n");
    md = [];
    if (!joined.trim()) return;
    let last = 0;
    for (const m of joined.matchAll(IMG_RE)) {
      if (joined.slice(last, m.index).trim()) out.push({ kind: "md", md: joined.slice(last, m.index) });
      out.push({ kind: "img", term: m[2] ? `${m[1]} | ${m[2]}` : m[1] });
      last = (m.index ?? 0) + m[0].length;
    }
    if (joined.slice(last).trim()) out.push({ kind: "md", md: joined.slice(last) });
  };
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) inFence = !inFence;
    const open = !inFence ? PIC_OPEN.exec(line) : null;
    if (open) {
      flush();
      const body: string[] = [];
      i++;
      let fence = false;
      for (; i < lines.length; i++) {
        if (/^\s*```/.test(lines[i])) fence = !fence;
        if (!fence && PIC_CLOSE.test(lines[i])) break;
        body.push(lines[i]);
      }
      out.push({ kind: "pic", term: open[1], body: body.join("\n").trim() });
    } else md.push(line);
  }
  flush();
  return out;
}

/** The text with all picture markup removed, for copy, voice and PDF. */
export function stripChatMarkup(s: string): string {
  return s
    .replace(/\[\[\s*IMAGE[^\]]*\]\]\n?/gi, "")
    .replace(/^[ \t]*:::pic[ \t].*\n?/gim, "")
    .replace(/^[ \t]*:::[ \t]*\n?/gm, "");
}
