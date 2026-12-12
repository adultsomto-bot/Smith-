import { useEffect, useMemo, useState } from "react";
import { study } from "../helpers/studySpace";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";

export type Card = { q: string; a: string };

/** Finds "Q: ... A: ..." pairs in a reply. Needs at least 2 to count as a set of cards. */
export function parseCards(text: string): Card[] {
  const cards: Card[] = [];
  const re = /(?:^|\n)\s*(?:\*\*)?(?:\d+[.)]\s*)?Q(?:uestion)?\s*\d*\s*[:.)]\s*(?:\*\*)?\s*([\s\S]+?)\n\s*(?:\*\*)?A(?:nswer)?\s*[:.)]\s*(?:\*\*)?\s*([\s\S]+?)(?=\n\s*(?:\*\*)?(?:\d+[.)]\s*)?Q(?:uestion)?\s*\d*\s*[:.)]|\n{2,}(?=\S)|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const q = m[1].replace(/\*\*/g, "").trim();
    const a = m[2].replace(/\*\*/g, "").trim();
    if (q && a) cards.push({ q, a });
  }
  return cards;
}

const box: React.CSSProperties = {
  minHeight: 170,
  display: "grid",
  placeItems: "center",
  textAlign: "center",
  padding: 22,
  borderRadius: 20,
  background: "rgba(61,178,240,0.12)",
  border: "1px solid rgba(61,178,240,0.35)",
  fontSize: "1.1rem",
  lineHeight: 1.5,
  cursor: "pointer",
  width: "100%",
  color: "inherit",
  font: "inherit",
};

/** Flip-through practice for the question and answer pairs in a reply. */
export const FlashcardsDialog = ({ open, onOpenChange, cards }: { open: boolean; onOpenChange: (o: boolean) => void; cards: Card[] }) => {
  useEffect(() => {
    if (open) study.mark("quiz");
  }, [open]);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [known, setKnown] = useState<Set<number>>(new Set());
  const [round, setRound] = useState<number[] | null>(null);
  const order = useMemo(() => round ?? cards.map((_, n) => n), [round, cards]);
  const card = cards[order[i]];
  const done = i >= order.length;

  const next = (gotIt: boolean) => {
    if (gotIt) setKnown((k) => new Set(k).add(order[i]));
    setShown(false);
    setI((n) => n + 1);
  };
  const again = () => {
    const missed = order.filter((n) => !known.has(n));
    setRound(missed.length ? missed : null);
    if (!missed.length) setKnown(new Set());
    setI(0);
    setShown(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setI(0); setShown(false); setKnown(new Set()); setRound(null); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Practice cards</DialogTitle>
          <DialogDescription>{done ? "Round finished." : `Card ${i + 1} of ${order.length}. Tap the card to see the answer.`}</DialogDescription>
        </DialogHeader>
        {done ? (
          <div style={{ display: "grid", gap: 12 }}>
            <p style={{ margin: 0 }}>You knew {[...known].filter((n) => order.includes(n)).length} of {order.length}.</p>
            <Button onClick={again}>{order.every((n) => known.has(n)) ? "Start again" : "Practise the ones you missed"}</Button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            <button type="button" style={box} onClick={() => setShown((s) => !s)} aria-live="polite">
              {shown ? <span><strong>Answer</strong><br />{card.a}</span> : <span>{card.q}</span>}
            </button>
            {shown ? (
              <div style={{ display: "flex", gap: 10 }}>
                <Button variant="outline" style={{ flex: 1 }} onClick={() => next(false)}>Not yet</Button>
                <Button style={{ flex: 1 }} onClick={() => next(true)}>I knew it</Button>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setShown(true)}>Show answer</Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
