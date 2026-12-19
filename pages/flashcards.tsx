import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Item, Note, Row, Grow } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { cardAfter, parseCards, todayStr, type Card as Flash } from "../helpers/toolkit";
import { arr, K, uid } from "../helpers/toolsData";

const clean = (r: unknown) => arr<Flash>(r, (x) => typeof x.q === "string" && typeof x.a === "string").map((c) => ({ id: String(c.id ?? uid()), q: c.q, a: c.a, box: Math.min(5, Math.max(0, Number(c.box) || 0)), due: typeof c.due === "string" ? c.due : todayStr() }));

export default function FlashcardsPage() {
  return (
    <ToolPage title="Flashcards">
      <Cards />
    </ToolPage>
  );
}

function Cards() {
  const [cards, setCards] = useLocalState<Flash[]>(K.cards, [], clean);
  const [tab, setTab] = useState<"review" | "add" | "all">("review");
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [bulk, setBulk] = useState("");
  const [shown, setShown] = useState(false);
  const today = todayStr();
  const due = cards.filter((c) => c.due <= today).sort((x, y) => x.box - y.box);
  const cur = due[0];
  const answer = (right: boolean) => { if (!cur) return; setCards((p) => p.map((c) => (c.id === cur.id ? cardAfter(c, right, today) : c))); setShown(false); };
  const add = () => { if (!q.trim() || !a.trim()) return; setCards((p) => [...p, { id: uid(), q: q.trim(), a: a.trim(), box: 0, due: today }]); setQ(""); setA(""); };
  const addBulk = () => { const n = parseCards(bulk); if (!n.length) return; setCards((p) => [...p, ...n.map((x) => ({ id: uid(), q: x.q, a: x.a, box: 0, due: today }))]); setBulk(""); setTab("review"); };
  return (
    <>
      <Chips>
        <Chip on={tab === "review"} onClick={() => setTab("review")}>Review ({due.length})</Chip>
        <Chip on={tab === "add"} onClick={() => setTab("add")}>Add cards</Chip>
        <Chip on={tab === "all"} onClick={() => setTab("all")}>All ({cards.length})</Chip>
      </Chips>
      {tab === "review" && (
        <Card title={cur ? `${due.length} due today` : "All caught up"}>
          {!cur && <Note>{cards.length ? "Nothing is due. Come back tomorrow: cards you know come back less often, cards you miss come back sooner." : "Add your first cards in the Add cards tab."}</Note>}
          {cur && (
            <>
              <div style={{ minHeight: 120, display: "grid", placeItems: "center", textAlign: "center", padding: 12, fontSize: 18, fontWeight: 600 }}>{cur.q}</div>
              {shown ? (
                <>
                  <div style={{ padding: 12, borderRadius: 12, background: "color-mix(in srgb, #0b8bd1 12%, transparent)", textAlign: "center" }}>{cur.a}</div>
                  <Row>
                    <Grow><Btn onClick={() => answer(false)}>Missed it</Btn></Grow>
                    <Grow><Btn primary onClick={() => answer(true)}>Got it</Btn></Grow>
                  </Row>
                </>
              ) : <Btn primary onClick={() => setShown(true)}>Show answer</Btn>}
              <Note>Box {cur.box + 1} of 6. Cards you get right move up and come back after longer gaps.</Note>
            </>
          )}
        </Card>
      )}
      {tab === "add" && (
        <>
          <Card title="One card">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Question or term" maxLength={300} aria-label="Question" />
            <input value={a} onChange={(e) => setA(e.target.value)} placeholder="Answer" maxLength={600} aria-label="Answer" onKeyDown={(e) => e.key === "Enter" && add()} />
            <Btn primary onClick={add} disabled={!q.trim() || !a.trim()}>Add card</Btn>
          </Card>
          <Card title="Many cards at once">
            <textarea value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"One per line, like:\nOhm's law - V = IR\nUnit of power => watt"} aria-label="Many cards" />
            <Btn onClick={addBulk} disabled={!parseCards(bulk).length}>Add {parseCards(bulk).length || ""} cards</Btn>
            <Note>{'Separate the question and answer with " - ", "=>", ":: " or a semicolon. Tip'}: ask Smith to "make flashcards for chapter 2 as 'term - meaning' lines", then paste them here.</Note>
          </Card>
        </>
      )}
      {tab === "all" && (
        <Card>
          {cards.length === 0 && <Note>No cards yet.</Note>}
          {cards.map((c) => (
            <Item key={c.id}>
              <Grow><strong>{c.q}</strong><div style={{ fontSize: 13, opacity: 0.75 }}>{c.a}</div></Grow>
              <Btn onClick={() => setCards((p) => p.filter((x) => x.id !== c.id))} aria-label={`Delete ${c.q}`}>✕</Btn>
            </Item>
          ))}
          {cards.length > 0 && <Btn onClick={() => { if (confirm("Delete all flashcards?")) setCards([]); }}>Delete all</Btn>}
        </Card>
      )}
    </>
  );
}
