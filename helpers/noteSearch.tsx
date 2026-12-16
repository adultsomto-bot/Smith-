// Finds the parts of the person's own notes that match a question, so Smith can answer from them.
export type Note = { id: string; title: string; text: string };
const STOP = new Set("a an the and or of to in on for with is are was were be been it this that what which who how why when where do does did can could should would about from at by as not no yes i me my you your we our they their them he she his her its if then so than too very".split(" "));

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w));

export function chunks(notes: Note[]): { title: string; text: string }[] {
  const out: { title: string; text: string }[] = [];
  for (const n of notes) {
    let cur = "";
    for (const para of n.text.split(/\n{2,}|\r\n{2,}/)) {
      if ((cur + "\n" + para).length > 900 && cur) {
        out.push({ title: n.title, text: cur.trim() });
        cur = "";
      }
      cur += (cur ? "\n" : "") + para;
    }
    if (cur.trim()) out.push({ title: n.title, text: cur.trim() });
  }
  return out;
}

export function search(notes: Note[], question: string, limit = 6, budget = 5200) {
  const q = new Set(words(question));
  if (!q.size) return [];
  const all = chunks(notes);
  const df = new Map<string, number>();
  const toks = all.map((c) => new Set(words(c.text + " " + c.title)));
  for (const t of toks) for (const w of t) df.set(w, (df.get(w) ?? 0) + 1);
  const scored = all
    .map((c, i) => {
      let s = 0;
      for (const w of q) if (toks[i].has(w)) s += Math.log(1 + all.length / (df.get(w) ?? 1));
      return { c, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const out: { title: string; text: string }[] = [];
  let used = 0;
  for (const x of scored) {
    if (out.length >= limit || used + x.c.text.length > budget) continue;
    out.push(x.c);
    used += x.c.text.length;
  }
  return out;
}
