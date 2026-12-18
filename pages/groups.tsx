import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note, Row, Grow } from "../components/ToolUi";
import { splitGroups } from "../helpers/toolkit";

export default function GroupsPage() {
  return (
    <ToolPage title="Group maker">
      <Groups />
    </ToolPage>
  );
}

function Groups() {
  const [text, setText] = useState("");
  const [by, setBy] = useState<"count" | "size">("size");
  const [n, setN] = useState("4");
  const [groups, setGroups] = useState<string[][]>([]);
  const names = text.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
  const make = () => setGroups(splitGroups(names, by, Math.max(1, Number(n) || 1)));
  const copy = () => void navigator.clipboard?.writeText(groups.map((g, i) => `Group ${i + 1}: ${g.join(", ")}`).join("\n"));
  return (
    <>
      <Card title="Names">
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={"Paste names, one per line or separated by commas"} aria-label="Names" style={{ minHeight: 140 }} />
        <Note>{names.length} {names.length === 1 ? "name" : "names"}</Note>
        <Chips>
          <Chip on={by === "size"} onClick={() => setBy("size")}>People per group</Chip>
          <Chip on={by === "count"} onClick={() => setBy("count")}>Number of groups</Chip>
        </Chips>
        <Row>
          <Grow><input value={n} onChange={(e) => setN(e.target.value)} inputMode="numeric" aria-label="Number" /></Grow>
          <Btn primary onClick={make} disabled={names.length < 2}>{groups.length ? "Shuffle again" : "Make groups"}</Btn>
        </Row>
      </Card>
      {groups.map((g, i) => (
        <Card key={i} title={`Group ${i + 1} (${g.length})`}>
          <div>{g.join(", ")}</div>
        </Card>
      ))}
      {groups.length > 0 && <Btn onClick={copy}>Copy all groups</Btn>}
    </>
  );
}
