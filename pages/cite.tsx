import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, Plus, Search, Trash2, Quote } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Grid2, IconBtn, Note, Row, Grow } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { emptySource, inText, lookupDoi, lookupIsbn, plain, referencesDoc, reference, sortKey, type Kind, type Seg, type Source, type Style } from "../helpers/citations";
import { useLocalState } from "../helpers/useLocalState";
import { toast } from "../helpers/toast";

type Saved = { id: string; s: Source };
const STYLES: { id: Style; label: string }[] = [{ id: "apa", label: "APA 7" }, { id: "harvard", label: "Harvard" }, { id: "ieee", label: "IEEE" }];
const KINDS: { id: Kind; label: string }[] = [{ id: "journal", label: "Journal article" }, { id: "book", label: "Book" }, { id: "website", label: "Website" }];

const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => toast.success("Copied."), () => toast.error("Couldn't copy."));
const Render = ({ segs }: { segs: Seg[] }) => <>{segs.map((x, i) => (x.i ? <em key={i}>{x.t}</em> : <span key={i}>{x.t}</span>))}</>;

export default function CitePage() {
  return (
    <ToolPage title="Reference helper">
      <Cite />
    </ToolPage>
  );
}

function Cite() {
  const navigate = useNavigate();
  const [style, setStyle] = useLocalState<Style>("smith.cite.style", "apa");
  const [list, setList] = useLocalState<Saved[]>("smith.cite.list", []);
  const [s, setS] = useState<Source>(emptySource());
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Source>) => setS((x) => ({ ...x, ...p }));

  const ordered = style === "ieee" ? list : [...list].sort((a, b) => sortKey(a.s).localeCompare(sortKey(b.s)));
  const ready = s.title.trim().length > 0;

  const doi = async () => {
    setBusy(true);
    try {
      setS(await lookupDoi(s.doi));
      toast.success("Filled in from the DOI. Check it, then add it.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't look that up.");
    } finally {
      setBusy(false);
    }
  };

  const isbn = async () => {
    setBusy(true);
    try {
      setS(await lookupIsbn(s.doi));
      toast.success("Filled in from the ISBN. Check it, then add it.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't look that up.");
    } finally {
      setBusy(false);
    }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(referencesDoc(ordered.map((x, i) => reference(x.s, style, i + 1))));
    a.download = "references.doc";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const edit = (id: string) => {
    const x = list.find((y) => y.id === id);
    if (!x) return;
    setS(x.s);
    setList((l) => l.filter((y) => y.id !== id));
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast.success("Loaded above. Change it, then add it again.");
  };

  return (
    <>
      <Chips>
        {STYLES.map((x) => <Chip key={x.id} on={style === x.id} onClick={() => setStyle(x.id)}>{x.label}</Chip>)}
      </Chips>

      <Card title="Add a source">
        <Chips>
          {KINDS.map((k) => <Chip key={k.id} on={s.kind === k.id} onClick={() => set({ kind: k.id })}>{k.label}</Chip>)}
        </Chips>
        <Row>
          <Grow><input placeholder={s.kind === "book" ? "ISBN (optional), e.g. 9780385474542" : "DOI (optional), e.g. 10.1000/xyz123"} value={s.doi} onChange={(e) => set({ doi: e.target.value })} /></Grow>
          <Btn disabled={busy || !s.doi.trim()} onClick={() => void (s.kind === "book" ? isbn() : doi())}><Search size={15} /> Fill in</Btn>
        </Row>
        <textarea placeholder={"Authors, one per line\nChinua Achebe\nOkafor, Ngozi"} value={s.authors} onChange={(e) => set({ authors: e.target.value })} />
        <Grid2>
          <input placeholder="Year" inputMode="numeric" maxLength={4} value={s.year} onChange={(e) => set({ year: e.target.value })} />
          <input placeholder={s.kind === "website" ? "Website name" : s.kind === "book" ? "Publisher" : "Journal name"} value={s.kind === "book" ? s.publisher : s.container} onChange={(e) => set(s.kind === "book" ? { publisher: e.target.value } : { container: e.target.value })} />
        </Grid2>
        <input placeholder="Title" value={s.title} onChange={(e) => set({ title: e.target.value })} />
        {s.kind === "journal" && (
          <Grid2>
            <input placeholder="Volume" value={s.volume} onChange={(e) => set({ volume: e.target.value })} />
            <input placeholder="Issue" value={s.issue} onChange={(e) => set({ issue: e.target.value })} />
            <input placeholder="Pages, e.g. 45-60" value={s.pages} onChange={(e) => set({ pages: e.target.value })} />
          </Grid2>
        )}
        {s.kind === "website" && <input placeholder="Web address (URL)" value={s.url} onChange={(e) => set({ url: e.target.value })} />}
        {ready && (
          <p style={{ margin: 0, fontSize: "0.9rem" }}><Render segs={reference(s, style, list.length + 1)} /></p>
        )}
        <Btn primary disabled={!ready} onClick={() => { setList((l) => [...l, { id: Math.random().toString(36).slice(2, 9), s }]); setS(emptySource()); }}>
          <Plus size={16} /> Add to my list
        </Btn>
      </Card>

      <Card title={`My reference list (${list.length})`}>
        {list.length === 0 && <Note>Sources you add appear here, sorted the way {STYLES.find((x) => x.id === style)?.label} wants them.</Note>}
        {ordered.map((x, i) => {
          const segs = reference(x.s, style, style === "ieee" ? i + 1 : 1);
          return (
            <Row key={x.id}>
              <Grow>
                <div style={{ fontSize: "0.88rem", overflowWrap: "anywhere" }}><Render segs={segs} /></div>
                <Note>In your text: {inText(x.s, style, i + 1)}</Note>
              </Grow>
              <IconBtn aria-label="Edit" onClick={() => edit(x.id)}>✎</IconBtn>
              <IconBtn aria-label="Copy reference" onClick={() => void copy(plain(segs))}><Copy size={15} /></IconBtn>
              <IconBtn aria-label="Copy in-text citation" onClick={() => void copy(inText(x.s, style, i + 1))}><Quote size={15} /></IconBtn>
              <IconBtn aria-label="Remove" onClick={() => setList((l) => l.filter((y) => y.id !== x.id))}><Trash2 size={15} /></IconBtn>
            </Row>
          );
        })}
        {list.length > 0 && (
          <Row>
            <Btn onClick={() => void copy(ordered.map((x, i) => plain(reference(x.s, style, i + 1))).join("\n\n"))}><Copy size={15} /> Copy all</Btn>
            <Btn onClick={download}>Word file (.doc)</Btn>
            <Btn onClick={() => askSmith(`Check these ${STYLES.find((x) => x.id === style)?.label} references for mistakes and tell me what to fix:\n\n${ordered.map((x, i) => plain(reference(x.s, style, i + 1))).join("\n")}`, navigate)}>Ask Smith to check</Btn>
          </Row>
        )}
        <Note>Always compare with your department's guide. Details like missing authors or editions can change the format.</Note>
      </Card>
    </>
  );
}
