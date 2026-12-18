import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Card, Grid2, Note } from "../components/ToolUi";
import { wordStats } from "../helpers/toolkit";

export default function CounterPage() {
  return (
    <ToolPage title="Word counter">
      <Counter />
    </ToolPage>
  );
}

function Counter() {
  const [text, setText] = useState("");
  const [limit, setLimit] = useState("");
  const st = wordStats(text);
  const lim = Number(limit);
  const stat = (n: string | number, l: string) => <div><strong style={{ fontSize: 22 }}>{n}</strong><Note>{l}</Note></div>;
  return (
    <>
      <Card>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste or type your essay, abstract or assignment" aria-label="Text" style={{ minHeight: 220 }} />
        <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" placeholder="Word limit (optional)" aria-label="Word limit" />
        {lim > 0 && <Note>{st.words <= lim ? `${lim - st.words} words left under the limit.` : `${st.words - lim} words over the limit.`}</Note>}
      </Card>
      <Card title="Count">
        <Grid2>
          {stat(st.words, "words")}
          {stat(st.chars, "characters")}
          {stat(st.noSpaces, "without spaces")}
          {stat(st.sentences, "sentences")}
          {stat(st.paragraphs, "paragraphs")}
          {stat(`${st.readMin} min`, "reading time")}
        </Grid2>
        <Note>Speaking time is about {st.speakMin} min, useful for a presentation.</Note>
      </Card>
    </>
  );
}
