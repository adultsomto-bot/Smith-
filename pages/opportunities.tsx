import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Grow, IconBtn, Item, Note } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { useLocalState } from "../helpers/useLocalState";

type Kind = "Scholarships" | "Internships" | "Competitions and grants" | "Graduate jobs";
const KINDS: Kind[] = ["Scholarships", "Internships", "Competitions and grants", "Graduate jobs"];
const LEVELS = ["Undergraduate", "Postgraduate", "Just graduated"];
type Status = "To apply" | "Applying" | "Applied" | "Won";
const STATUSES: Status[] = ["To apply", "Applying", "Applied", "Won"];
type Saved = { id: string; name: string; deadline: string; link: string; status?: Status };
const uid = () => Math.random().toString(36).slice(2, 9);
const daysTo = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  const n = new Date();
  return Math.round((new Date(y, m - 1, day).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 86_400_000);
};
const safeLink = (s: string) => (/^https?:\/\//i.test(s.trim()) ? s.trim() : "");
const clean = (r: unknown): Saved[] =>
  Array.isArray(r) ? r.slice(0, 60).map((x: Partial<Saved>) => ({ id: String(x.id ?? uid()), name: String(x.name ?? "").slice(0, 100), deadline: /^\d{4}-\d{2}-\d{2}$/.test(String(x.deadline)) ? String(x.deadline) : "", link: safeLink(String(x.link ?? "")), status: STATUSES.includes(x.status as Status) ? (x.status as Status) : "To apply" })) : [];

export default function OpportunitiesPage() {
  return (
    <ToolPage title="Opportunities">
      <Opportunities />
    </ToolPage>
  );
}

function Opportunities() {
  const navigate = useNavigate();
  const [kind, setKind] = useState<Kind>("Scholarships");
  const [level, setLevel] = useState(LEVELS[0]);
  const [field, setField] = useState("");
  const [saved, setSaved] = useLocalState<Saved[]>("smith.opps", [], clean);
  const [name, setName] = useState("");
  const [deadline, setDeadline] = useState("");
  const [link, setLink] = useState("");

  const find = () =>
    askSmith(
      `Use web search to find ${kind.toLowerCase()} that Nigerian ${level.toLowerCase()} students can apply for right now${field.trim() ? `, in or related to ${field.trim()}` : ""}. Only include ones whose official page you actually found, still open, with a deadline in the next 90 days if one exists. For each give: name, who can apply, the deadline, what you get, how to apply, and the link to the OFFICIAL page. Warn me about anything that asks for a fee up front, because that is usually a scam. Do not invent anything: if you find few, say so. Finish with the three best fits and why.`,
      navigate,
    );

  const sorted = [...saved].sort((a, b) => Number(a.status === "Applied" || a.status === "Won") - Number(b.status === "Applied" || b.status === "Won") || (a.deadline || "9999").localeCompare(b.deadline || "9999"));

  return (
    <>
      <Card title="Find something to apply for">
        <Chips>{KINDS.map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{k}</Chip>)}</Chips>
        <Chips>{LEVELS.map((l) => <Chip key={l} on={level === l} onClick={() => setLevel(l)}>{l}</Chip>)}</Chips>
        <input placeholder="Your field (optional), e.g. engineering" value={field} maxLength={60} onChange={(e) => setField(e.target.value)} />
        <Btn primary onClick={find}>Ask Smith to search</Btn>
        <Note>Smith searches the web and shows official links. Always check the official site yourself, and never pay to apply.</Note>
      </Card>

      <Card title="My deadlines">
        {sorted.length === 0 && <Note>Save anything you plan to apply for so you don't miss the date.</Note>}
        {sorted.map((o) => {
          const d = o.deadline ? daysTo(o.deadline) : null;
          return (
            <Item key={o.id}>
              <Grow>
                <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{o.name}</div>
                <Note>{o.deadline ? `${o.deadline} · ${d! < 0 ? "closed" : d === 0 ? "closes today" : `${d} day${d === 1 ? "" : "s"} left`}` : "No deadline set"}</Note>
              </Grow>
              <button type="button" onClick={() => setSaved((l) => l.map((x) => (x.id === o.id ? { ...x, status: STATUSES[(STATUSES.indexOf(x.status ?? "To apply") + 1) % STATUSES.length] } : x)))} aria-label={`Status ${o.status ?? "To apply"}. Tap to change`} style={{ border: "1px solid rgba(127,127,127,.4)", borderRadius: 999, padding: "3px 10px", fontSize: 12, background: o.status === "Applied" || o.status === "Won" ? "rgba(22,163,74,.15)" : "transparent", color: "inherit", cursor: "pointer", whiteSpace: "nowrap" }}>{o.status ?? "To apply"}</button>
              <IconBtn aria-label={`Get help applying for ${o.name}`} onClick={() => askSmith(`I want to apply for "${o.name}"${o.deadline ? ` (deadline ${o.deadline})` : ""}. Help me prepare: what documents I will probably need, a checklist with dates counting back from the deadline, and the main things the selectors look for. Then offer to help me write my statement or essay. Use web search to check the official requirements${o.link ? ` at ${o.link}` : ""} and tell me where you are unsure.`, navigate)}>✨</IconBtn>
              {o.link && <a href={o.link} target="_blank" rel="noopener noreferrer" aria-label="Open the official page" style={{ color: "inherit" }}><ExternalLink size={16} /></a>}
              <IconBtn aria-label="Delete" onClick={() => setSaved((l) => l.filter((x) => x.id !== o.id))}><Trash2 size={15} /></IconBtn>
            </Item>
          );
        })}
        <input placeholder="Name, e.g. Chevening Scholarship" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        <input type="date" aria-label="Deadline" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        <input placeholder="Official link (optional, starts with https://)" value={link} onChange={(e) => setLink(e.target.value)} />
        <Btn disabled={!name.trim()} onClick={() => { setSaved((l) => [...l, { id: uid(), name: name.trim(), deadline, link: safeLink(link), status: "To apply" as Status }].slice(0, 60)); setName(""); setDeadline(""); setLink(""); }}><Plus size={15} /> Save</Btn>
      </Card>
    </>
  );
}
