import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../helpers/useAuth";
import { Share2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Chip, Chips, Grow, Item, Note, Row } from "../components/ToolUi";
import { postLive, type LiveState } from "../endpoints/live_POST.schema";
import { loadLibrary, type SavedSet } from "../helpers/studyGame";
import { toast } from "../helpers/toast";

export default function LivePage() {
  return (
    <ToolPage title="Live quiz room">
      <Live />
    </ToolPage>
  );
}

const LETTERS = ["A", "B", "C", "D"];

function Live() {
  const { authState } = useAuth();
  const userId = authState.type === "authenticated" ? authState.user.id : 0;
  const [code, setCode] = useState<string | null>(null);
  const [state, setState] = useState<LiveState | null>(null);
  const [busy, setBusy] = useState(false);
  const [lib] = useState<SavedSet[]>(() => loadLibrary(userId));
  const [qsec, setQsec] = useState(20);
  const [joinCode, setJoinCode] = useState(() => (new URLSearchParams(window.location.search).get("room") ?? "").toUpperCase().slice(0, 5));
  const alive = useRef(true);

  // Ask the server what is happening, over and over, while in a room.
  useEffect(() => {
    alive.current = true;
    if (!code) return;
    let timer: number | undefined;
    let delay = 1000;
    const tick = async () => {
      // Resting tabs and quiet moments poll slowly, to save the free request quota for everyone.
      if (document.hidden) { if (alive.current) timer = window.setTimeout(tick, 3000); return; }
      try {
        const s = await postLive<LiveState>({ op: "state", code });
        delay = s.status === "lobby" ? 2500 : s.status === "done" ? 8000 : 1000;
        if (alive.current) setState(s);
      } catch (e) {
        if (alive.current && e instanceof Error && /doesn't exist|not in this room/i.test(e.message)) {
          toast.error(e.message);
          setCode(null);
          setState(null);
          return;
        }
      }
      if (alive.current) timer = window.setTimeout(tick, delay);
    };
    void tick();
    return () => {
      alive.current = false;
      if (timer) clearTimeout(timer);
    };
  }, [code]);

  const run = useCallback(async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }, []);

  const host = (set: SavedSet) =>
    run(async () => {
      const r = await postLive<{ code: string }>({ op: "create", title: set.title, qsec, questions: set.questions.slice(0, 20).map((q) => ({ q: q.q, options: q.options, answer: q.answer, explanation: q.explanation, topic: q.topic })) });
      setCode(r.code);
    });

  const join = () =>
    run(async () => {
      const c = joinCode.trim().toUpperCase();
      const s = await postLive<LiveState>({ op: "join", code: c });
      setState(s);
      setCode(c);
    });

  const invite = async () => {
    if (!code) return;
    const url = `${window.location.origin}/live?room=${code}`;
    const text = `Join my Smith quiz! Room code ${code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Smith live quiz", text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast.success("Invite copied.");
      }
    } catch {
      /* cancelled */
    }
  };

  const pick = (idx: number, choice: number) => {
    if (!code || !state) return;
    setState({ ...state, myChoice: choice });
    postLive<LiveState>({ op: "answer", code, idx, choice }).then(setState).catch((e: Error) => toast.error(e.message));
  };

  // ---- Not in a room yet
  if (!code || !state) {
    return (
      <>
        <Card title="Join a room">
          <input placeholder="5-letter room code" value={joinCode} maxLength={5} autoCapitalize="characters" onChange={(e) => setJoinCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && joinCode.length === 5 && void join()} />
          <Btn primary disabled={busy || joinCode.length !== 5} onClick={() => void join()}>Join</Btn>
        </Card>
        <Card title="Host a room">
          <Note>Pick one of your Study sets. Everyone answers the same question at the same time, and faster correct answers score more.</Note>
          <Chips>{[15, 20, 30].map((n) => <Chip key={n} on={qsec === n} onClick={() => setQsec(n)}>{n}s per question</Chip>)}</Chips>
          {lib.length === 0 && <Note>You have no saved sets yet. Make one in Study mode first.</Note>}
          {lib.filter((s) => s.questions.length >= 3).map((s) => (
            <Btn key={s.id} disabled={busy} onClick={() => void host(s)}>{s.title} ({Math.min(20, s.questions.length)} questions)</Btn>
          ))}
        </Card>
      </>
    );
  }

  const top = state.players;

  // ---- Lobby
  if (state.status === "lobby") {
    return (
      <>
        <Card title={state.title}>
          <div style={{ textAlign: "center", fontSize: "2.4rem", fontWeight: 800, letterSpacing: "0.3em" }}>{state.code}</div>
          <Note>Friends open Smith → All tools → Live quiz room, and enter this code.</Note>
          <Btn onClick={() => void invite()}><Share2 size={15} /> Invite friends</Btn>
        </Card>
        <Card title={`In the room (${state.playerCount})`}>
          {top.map((p, i) => <Item key={i}><Grow>{p.name}{p.me ? " (you)" : ""}</Grow></Item>)}
        </Card>
        {state.host ? (
          <Btn primary disabled={busy || state.playerCount < 1} onClick={() => run(async () => setState(await postLive<LiveState>({ op: "start", code })))}>Start the quiz ({state.total} questions)</Btn>
        ) : (
          <Note>Waiting for the host to start…</Note>
        )}
        <Btn onClick={() => { setCode(null); setState(null); }}>Leave</Btn>
      </>
    );
  }

  // ---- Countdown
  if (state.status === "countdown") {
    return (
      <Card title="Get ready">
        <div style={{ textAlign: "center", fontSize: "4rem", fontWeight: 800 }}>{state.secondsLeft}</div>
      </Card>
    );
  }

  // ---- Question / reveal
  if (state.status === "question" || state.status === "reveal") {
    const q = state.question!;
    const rev = state.reveal;
    return (
      <>
        <Row>
          <Grow><Note>Question {state.index + 1} of {state.total}</Note></Grow>
          <b>{state.myPoints} pts</b>
        </Row>
        <Bar percent={state.status === "question" ? (state.secondsLeft / state.qsec) * 100 : 0} />
        <Card>
          <p style={{ margin: 0, fontWeight: 600, fontSize: "1.05rem", overflowWrap: "anywhere" }}>{q.q}</p>
          {q.options.map((o, i) => {
            const mine = state.myChoice === i;
            const right = rev && rev.answer === i;
            const wrongMine = rev && mine && rev.answer !== i;
            return (
              <Btn
                key={i}
                disabled={state.status !== "question" || state.myChoice !== null}
                onClick={() => pick(state.index, i)}
                style={{ justifyContent: "flex-start", textAlign: "left", borderColor: right ? "#15803d" : wrongMine ? "#b91c1c" : mine ? "#0b8bd1" : undefined, borderWidth: mine || right ? 2 : 1 }}
              >
                <b>{LETTERS[i]}.</b> <span style={{ overflowWrap: "anywhere" }}>{o}</span>{rev ? ` · ${rev.counts[i]}` : ""}
              </Btn>
            );
          })}
          {state.status === "question" && <Note>{state.myChoice !== null ? "Answer locked in. Waiting for the others…" : `${state.secondsLeft}s left`} · {state.answered} of {state.playerCount} answered</Note>}
          {rev && (
            <>
              <p style={{ margin: 0, fontWeight: 600 }} className={rev.myPoints > 0 ? "" : ""}>{state.myChoice === null ? "No answer." : rev.myPoints > 0 ? `Correct! +${rev.myPoints}` : "Not this time."}</p>
              {rev.explanation && <Note>{rev.explanation}</Note>}
            </>
          )}
        </Card>
        {rev && (
          <Card title="Top of the board">
            {top.slice(0, 5).map((p, i) => <Item key={i}><Grow>{i + 1}. {p.name}{p.me ? " (you)" : ""}</Grow><b>{p.points}</b></Item>)}
          </Card>
        )}
      </>
    );
  }

  // ---- Done
  return (
    <>
      <Card title="Final scores">
        <p style={{ margin: 0 }}>{state.myRank ? `You finished ${state.myRank}${state.myRank === 1 ? "st 🏆" : state.myRank === 2 ? "nd" : state.myRank === 3 ? "rd" : "th"} of ${state.playerCount} with ${state.myPoints} points.` : "Quiz finished."}</p>
        {top.map((p, i) => <Item key={i}><Grow>{i + 1}. {p.name}{p.me ? " (you)" : ""}</Grow><b>{p.points}</b></Item>)}
      </Card>
      <Btn primary onClick={() => { setCode(null); setState(null); }}>Back</Btn>
    </>
  );
}
