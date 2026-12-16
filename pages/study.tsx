import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, BookOpen, Check, ChevronLeft, ChevronRight, Clock, Download, FileText, Flag, Flame, Grid3x3, Layers, Pause, Play, Plus, RotateCcw, Share2, Shuffle, Trash2, Trophy, Upload, X, Zap } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { useAppConfig } from "../helpers/useAppConfig";
import { SplashScreen } from "../components/AccessScreens";
import { postShare, type SharedSet, type WeeklyBoard } from "../endpoints/study/share_POST.schema";
import { postProgress } from "../endpoints/study/progress_POST.schema";
import { enablePush } from "../helpers/pushClient";
import { postStudy, COUNTS, LANGUAGES, type Difficulty, type StudyLanguage, type StudyQuestion } from "../endpoints/study_POST.schema";
import { downloadPdf } from "../helpers/fileBuilders";
import { toast } from "../helpers/toast";
import {
  clock, extendTime, finish, levelInfo, dueQuestions, loadReviews, reviewSummary, updateReviews, buildDaily, clearPile, daysUntil, loadExam, loadPile, recordTopics, saveExam, updatePile, weakTopics, DAILY_MINUTES, loadDaily, recordDaily, todayKey, loadLibrary, loadSession, loadStats, newSession, noteLibraryResult, pause, recordResult, removeFromLibrary, setShareCode, resume, retryMissed, reviewMarkdown, saveSession, saveToLibrary, scoreSession, shuffle, timeLeftMs, useFiftyFifty,
  LIFELINES, MAX_MINUTES, type Result, type SavedSet, type Session, type Stats,
} from "../helpers/studyGame";
import styles from "./study.module.css";

const MAX_FILES = 3;
const MAX_PDF_BYTES = 3_500_000;
import { isOfficeFile, officeText } from "../helpers/officeText";
import { track } from "../helpers/track";
import { buildPlan } from "../helpers/studyPlan";
import { imagesToPdf, isImageFile } from "../helpers/imagesToPdf";
const MAX_TOTAL_BYTES = 8_000_000;
const LETTERS = ["A", "B", "C", "D"];
const PRESETS: Record<number, number[]> = { 10: [8, 10, 15, 20], 20: [15, 20, 30, 45], 35: [20, 35, 45, 60, 90] };
const LEVELS: { id: Difficulty; label: string; hint: string }[] = [
  { id: "normal", label: "Normal", hint: "Medium, with some hard ones" },
  { id: "hard", label: "Hard", hint: "Mostly the tough parts of your notes" },
  { id: "brutal", label: "Brutal", hint: "Trick options, tiny details, multi-step" },
];

type FileRole = "auto" | "notes" | "past";
type UploadedFile = { name: string; dataUrl: string; size: number; role: FileRole; text?: string };

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(file);
  });

export default function StudyPage() {
  const { authState } = useAuth();
  const config = useAppConfig();
  if (authState.type === "loading") return <SplashScreen />;
  if (authState.type !== "authenticated") return <Navigate to="/" replace />;
  if (config && config.studyModeEnabled === false) {
    return (
      <div className={styles.page}>
        <title>Study mode · Smith</title>
        <div className={styles.center}>
          <BookOpen size={36} />
          <h1>Study mode is resting</h1>
          <p>It is switched off for now. Please check back soon.</p>
          <Link to="/" className={styles.primary}>Back to Smith</Link>
        </div>
      </div>
    );
  }
  return <StudyApp key={authState.user.id} userId={authState.user.id} />;
}

function StudyApp({ userId }: { userId: number }) {
  useEffect(() => track("study-mode"), []);
  const navigate = useNavigate();
  const [view, setView] = useState<"setup" | "making" | "play" | "result" | "cards" | "challenge">("setup");
  const [weekly, setWeekly] = useState<WeeklyBoard | null>(null);
  const [challenge, setChallenge] = useState<SharedSet | null>(null);
  const [cardSet, setCardSet] = useState<SavedSet | null>(null);
  const [count, setCount] = useState<10 | 20 | 35>(35);
  const [difficulty, setDifficulty] = useState<Difficulty>("hard");
  const [language, setLanguage] = useState<StudyLanguage>("auto");
  const [reviews, setReviews] = useState(() => loadReviews(userId));
  const [pile, setPile] = useState<StudyQuestion[]>(() => loadPile(userId));
  const [weak, setWeak] = useState(() => weakTopics(userId));
  const [exam, setExam] = useState(() => loadExam(userId));
  const [remind, setRemind] = useState<boolean | null>(null);
  const [daily, setDaily] = useState(() => loadDaily(userId));
  const [library, setLibrary] = useState<SavedSet[]>(() => loadLibrary(userId));
  const [session, setSession] = useState<Session | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [focus, setFocus] = useState("");
  const [minutes, setMinutes] = useState(35);
  const [instant, setInstant] = useState(false);
  const [stats, setStats] = useState<Stats>(() => loadStats(userId));
  const [saved, setSaved] = useState<Session | null>(() => {
    const s = loadSession(userId);
    return s && s.phase === "playing" ? s : null;
  });
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    postShare<WeeklyBoard>({ op: "weekly" }).then(setWeekly).catch(() => undefined);
  }, [challenge]);

  // A friend's challenge link (?join=CODE) opens that challenge.
  useEffect(() => {
    let code = "";
    try { code = new URLSearchParams(window.location.search).get("join") ?? ""; } catch { /* ignore */ }
    if (!code) return;
    window.history.replaceState(null, "", "/study");
    postShare<SharedSet>({ op: "get", code })
      .then((c) => { setChallenge(c); setView("challenge"); })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Couldn't open that challenge."));
  }, []);

  const shareSet = async (x: SavedSet) => {
    try {
      let code = x.shareCode;
      if (!code) {
        const r = await postShare<{ code: string }>({ op: "create", title: x.title, kind: x.kind, questions: x.questions });
        code = r.code;
        setLibrary(setShareCode(userId, x.id, code));
      }
      await shareLink(x.title, code);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make a link.");
    }
  };
  const unshareSet = async (x: SavedSet) => {
    if (!x.shareCode) return;
    try {
      await postShare({ op: "remove", code: x.shareCode });
      setLibrary(setShareCode(userId, x.id, undefined));
      toast.success("Stopped sharing. The old link no longer works.");
    } catch {
      toast.error("Couldn't stop sharing. Try again.");
    }
  };
  const playChallenge = (c: SharedSet) =>
    begin({ ...newSession({ title: c.title, kind: c.kind, questions: c.questions }, Math.max(5, Math.ceil(c.questions.length * 0.9)), false), challenge: c.code });

  // Tell the server where the streak stands (for the study reminders) and read the reminder choice.
  useEffect(() => {
    const st = loadStats(userId);
    const call = st.sessions > 0 ? postProgress({ op: "sync", streak: st.dayStreak, lastDay: st.lastDay }) : postProgress({ op: "get" });
    call.then((p) => setRemind(p.remind)).catch(() => setRemind(null));
  }, [userId]);

  const toggleRemind = async () => {
    const turnOn = !(remind ?? true);
    try {
      if (turnOn && typeof Notification !== "undefined" && Notification.permission !== "granted") {
        await enablePush();
        if (Notification.permission !== "granted") {
          toast.error("Notifications are blocked for Smith. Allow them in your browser's site settings, then try again.");
          return;
        }
      }
      const p = await postProgress({ op: "remind", on: turnOn });
      setRemind(p.remind);
      toast.success(turnOn ? "Study reminders are on." : "Study reminders are off.");
    } catch {
      toast.error("Couldn't change that. Try again.");
    }
  };

  // Keep a session in progress safe if the page is closed.
  useEffect(() => {
    if (session && session.phase === "playing") saveSession(userId, session);
  }, [session, userId]);

  const addFiles = useCallback(
    async (list: FileList | File[]) => {
      let incoming = Array.from(list);
      const next = [...files];
      const pics = incoming.filter(isImageFile);
      if (pics.length) {
        try {
          const pdf = await imagesToPdf(pics.slice(0, 12));
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "");
          incoming = [...incoming.filter((f) => !isImageFile(f)), new File([pdf], `Photos of notes ${stamp}.pdf`, { type: "application/pdf" })];
          toast.success(`Turned ${Math.min(pics.length, 12)} picture${pics.length > 1 ? "s" : ""} into a PDF.`);
        } catch {
          toast.error("Couldn't read that picture. Try a JPG or PNG.");
          incoming = incoming.filter((f) => !isImageFile(f));
        }
      }
      for (const f of incoming) {
        if (next.length >= MAX_FILES) {
          toast.error(`You can add up to ${MAX_FILES} files.`);
          break;
        }
        if (isOfficeFile(f)) {
          if (f.size > 10_000_000) {
            toast.error(`"${f.name}" is bigger than 10 MB.`);
            continue;
          }
          try {
            const text = (await officeText(f)).trim();
            if (text.length < 50) throw new Error("empty");
            next.push({ name: f.name, size: f.size, dataUrl: "", text: text.slice(0, 40_000), role: /past|question|exam|test|quiz/i.test(f.name) ? "past" : "auto" });
            toast.success(`Read the text from "${f.name}".`);
          } catch {
            toast.error(`Couldn't read any text in "${f.name}". Try saving it as a PDF.`);
          }
          continue;
        }
        if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) {
          toast.error(`"${f.name}" is not a PDF, Word or PowerPoint file.`);
          continue;
        }
        if (f.size > MAX_PDF_BYTES) {
          toast.error(`"${f.name}" is bigger than 3.5 MB. Split it into smaller PDFs.`);
          continue;
        }
        if (next.some((x) => x.name === f.name && x.size === f.size)) continue;
        if (next.reduce((n, x) => n + (x.text ? 0 : x.size), 0) + f.size > MAX_TOTAL_BYTES) {
          toast.error("Those PDFs add up to more than 8 MB. Use fewer or smaller files.");
          continue;
        }
        try {
          next.push({ name: f.name, size: f.size, dataUrl: await readAsDataUrl(f), role: /^Photos of notes/.test(f.name) ? "notes" : /past|question|exam|test|quiz/i.test(f.name) ? "past" : "auto" });
        } catch {
          toast.error(`Couldn't read "${f.name}".`);
        }
      }
      setFiles(next);
    },
    [files],
  );

  const begin = (s: Session) => {
    setSession(s);
    setSaved(null);
    setView("play");
  };

  const generate = async () => {
    if (files.length === 0 && notes.trim().length < 200) {
      toast.error("Drop a PDF first, or paste at least a few lines of notes.");
      return;
    }
    setView("making");
    try {
      // Word and PowerPoint files go as text, labelled so Smith knows which is the past paper and which is notes.
      const textBlocks = files
        .filter((f) => f.text)
        .map((f) => `File: ${f.name}${f.role === "past" ? " (PAST QUESTION PAPER)" : f.role === "notes" ? " (STUDY NOTES)" : ""}\n${f.text}`);
      const allNotes = [...textBlocks, notes.trim()].filter(Boolean).join("\n\n").slice(0, 60_000);
      const set = await postStudy({ files: files.filter((f) => !f.text).map((f) => ({ name: f.name, dataUrl: f.dataUrl, role: f.role })), notes: allNotes || undefined, focus: focus.trim() || undefined, count, difficulty, language });
      const saved = saveToLibrary(userId, set);
      setLibrary(saved.lib);
      begin({ ...newSession(set, minutes, instant), libId: saved.id });
    } catch (e) {
      setView("setup");
      toast.error(e instanceof Error ? e.message : "Couldn't make the questions. Try again.");
    }
  };

  const finishSession = (s: Session) => {
    const done = finish(s);
    saveSession(userId, null);
    const res = scoreSession(done);
    setPile(updatePile(userId, done));
    setReviews(updateReviews(userId, done));
    recordTopics(userId, res.byTopic);
    setWeak(weakTopics(userId));
    const newStats = recordResult(userId, res);
    setStats(newStats);
    postProgress({ op: "sync", streak: newStats.dayStreak, lastDay: newStats.lastDay }).then((p) => setRemind(p.remind)).catch(() => undefined);
    if (done.libId) setLibrary(noteLibraryResult(userId, done.libId, res.percent));
    if (done.daily) setDaily(recordDaily(userId, res.percent));
    if (done.challenge) {
      postShare<SharedSet>({ op: "score", code: done.challenge, correct: res.correct, total: res.total, points: res.points, seconds: Math.round(res.timeUsedMs / 1000) })
        .then(setChallenge)
        .catch(() => undefined);
    }
    setSession(done);
    setView("result");
  };

  if (view === "making") return <Making />;
  if (view === "challenge" && challenge) {
    return (
      <ChallengeScreen
        data={challenge}
        onBack={() => setView(session && session.phase === "finished" ? "result" : "setup")}
        onPlay={() => playChallenge(challenge)}
        onSave={() => { setLibrary(saveToLibrary(userId, { title: challenge.title, kind: challenge.kind, questions: challenge.questions }).lib); toast.success("Saved to your sets."); }}
        onShare={() => void shareLink(challenge.title, challenge.code)}
      />
    );
  }
  if (view === "cards" && cardSet) return <FlashCards title={cardSet.title} questions={cardSet.questions} onDone={() => { setView("setup"); setCardSet(null); }} />;
  if (view === "play" && session) return <PlayScreen key={session.startedAt} session={session} setSession={setSession} onFinish={finishSession} onQuit={() => { saveSession(userId, null); setSession(null); setView("setup"); }} />;
  if (view === "result" && session) {
    return (
      <Results
        session={session}
        stats={stats}
        onAgain={() => begin({ ...newSession({ title: session.title, kind: session.kind, questions: session.questions }, minutes, session.instant), libId: session.libId })}
        onMissed={() => {
          const s = retryMissed(session, Math.max(5, Math.ceil(minutes / 3)));
          if (s) begin(s);
        }}
        onBoard={session.challenge && challenge ? () => setView("challenge") : undefined}
        onNew={() => { setSession(null); setFiles([]); setNotes(""); setView("setup"); }}
        onAsk={(text) => {
          try { sessionStorage.setItem("smith:prefill", text); } catch { /* ignore */ }
          navigate("/");
        }}
      />
    );
  }

  const accuracy = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0;
  return (
    <div className={styles.page}>
      <title>Study mode · Smith</title>
      <header className={styles.top}>
        <Link to="/" className={styles.back} aria-label="Back to Smith"><ArrowLeft size={20} /></Link>
        <h1 className={styles.brand}><BookOpen size={20} /> Study mode</h1>
        <span className={styles.spacer} />
      </header>

      <main className={styles.setup}>
        <section className={styles.hero}>
          <h2>Turn your notes into a game</h2>
          <p>Drop your notes or a past question paper. Smith writes up to {count} shuffled questions, you race the clock, and at the end you see every answer with how it is solved.</p>
        </section>

        {stats.sessions > 0 && (() => {
          const lv = levelInfo(stats.xp);
          return (
            <section className={styles.level} aria-label="Your level">
              <div className={styles.levelBadge}>{lv.level}</div>
              <div className={styles.levelBody}>
                <strong>Level {lv.level} · {lv.title}</strong>
                <div className={styles.bar}><i style={{ width: `${(lv.into / lv.need) * 100}%` }} /></div>
                <small>{lv.need - lv.into} points to level {lv.level + 1}</small>
              </div>
            </section>
          );
        })()}

        {stats.sessions > 0 && (
          <section className={styles.statRow} aria-label="Your progress">
            <div><strong>{stats.sessions}</strong><span>games</span></div>
            <div><strong>{stats.bestPoints}</strong><span>best score</span></div>
            <div><strong>{accuracy}%</strong><span>accuracy</span></div>
            <div><strong>{stats.dayStreak}</strong><span>day streak</span></div>
          </section>
        )}

        {stats.sessions > 0 && remind !== null && (
          <button className={styles.remind} onClick={() => void toggleRemind()} aria-pressed={remind}>
            <Bell size={16} /> Study reminders: <b>{remind ? "On" : "Off"}</b>
            <small>{remind ? "A nudge at 5:30pm, and a last-chance one at 8:30pm if your streak is at risk." : "Tap to get streak reminders."}</small>
          </button>
        )}

        {weekly && (weekly.board.length > 0 || library.length > 0) && (
          <section className={styles.weekBoard}>
            <h3><Trophy size={16} /> Weekly leaderboard</h3>
            {weekly.board.length === 0 ? (
              <p className={styles.tip}>No one is on the board yet. Share a challenge, or play a friend's, to start it.</p>
            ) : (
              <ol>
                {weekly.board.slice(0, 5).map((b, i) => (
                  <li key={i} className={b.me ? styles.boardMe : undefined}>
                    <span className={styles.boardRank}>{i + 1}</span>
                    <strong>{b.name}{b.me ? " (you)" : ""}</strong>
                    <span>{b.points} pts · {b.games} {b.games === 1 ? "challenge" : "challenges"}</span>
                  </li>
                ))}
              </ol>
            )}
            <small className={styles.tip}>
              {weekly.me && !weekly.board.slice(0, 5).some((b) => b.me) ? `You are #${weekly.me.rank} with ${weekly.me.points} pts. ` : ""}
              Points from challenges, restarting every Monday.
            </small>
          </section>
        )}

        {(() => {
          const left = exam ? daysUntil(exam.date) : null;
          return (
            <section className={styles.exam}>
              {exam && left !== null && left >= 0 ? (
                <>
                  <div className={styles.examNum}><b>{left}</b><span>{left === 1 ? "day" : "days"}</span></div>
                  <div className={styles.examBody}>
                    <strong>{exam.name || "Your exam"}{left === 0 ? " is today. Good luck!" : ""}</strong>
                    <small>{left > 0 && pile.length > 0 ? `About ${Math.max(1, Math.ceil(pile.length / left))} revision question${Math.ceil(pile.length / left) === 1 ? "" : "s"} a day clears your pile in time.` : "Play a little every day and keep the streak alive."}</small>
                  </div>
                  <button className={styles.ghost} aria-label="Remove exam date" onClick={() => { saveExam(userId, null); setExam(null); }}><X size={14} /></button>
                </>
              ) : (
                <>
                  <div className={styles.examBody}>
                    <strong>Exam countdown</strong>
                    <small>Pick your exam date and Study mode counts the days down for you.</small>
                  </div>
                  <input type="date" aria-label="Exam date" className={styles.examDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => { if (e.target.value) { const x = { name: exam?.name ?? "", date: e.target.value }; saveExam(userId, x); setExam(x); } }} />
                </>
              )}
            </section>
          );
        })()}

        {(() => {
          const left = exam ? daysUntil(exam.date) : null;
          if (!exam || left === null || left < 0) return null;
          const plan = buildPlan({ daysLeft: left, weak: weak.map((w) => w.topic), due: reviewSummary(reviews).due, pile: pile.length });
          return (
            <section className={styles.exam} style={{ flexDirection: "column", alignItems: "stretch" }}>
              <div className={styles.examBody}>
                <strong>Your plan to {exam.name || "your exam"}</strong>
                <small>Built from your exam date, weak topics and revision pile. It updates as you play.</small>
              </div>
              {plan.map((d) => (
                <div key={d.date} style={{ display: "flex", flexDirection: "column", gap: 2, paddingTop: 6 }}>
                  <b style={{ fontSize: "0.85rem" }}>{d.label}{d.mock ? " · mock day" : ""}</b>
                  {d.tasks.map((t) => <small key={t}>• {t}</small>)}
                </div>
              ))}
            </section>
          );
        })()}

        {(() => {
          const rs = reviewSummary(reviews);
          if (rs.total === 0) return null;
          return (
            <section className={styles.resume}>
              <div>
                <strong>Smart review: {rs.due} due today</strong>
                <span>
                  {rs.due > 0
                    ? `Questions come back after 1, 3, 7, 14 and 30 days so they stick for good. ${rs.total} in your schedule.`
                    : `Nothing due today. ${rs.nextIn !== null ? `Next review in ${rs.nextIn} day${rs.nextIn === 1 ? "" : "s"}.` : ""} ${rs.total} in your schedule.`}
                </span>
              </div>
              {rs.due > 0 && (
                <button className={styles.primary} onClick={() => { const qs = dueQuestions(reviews); begin(newSession({ title: "Smart review", kind: "notes", questions: qs }, Math.max(5, Math.ceil(qs.length * 0.9)), false)); }}>Start</button>
              )}
            </section>
          );
        })()}

        {pile.length > 0 && (
          <section className={styles.resume}>
            <div>
              <strong>Revision pile: {pile.length} question{pile.length === 1 ? "" : "s"}</strong>
              <span>
                {weak.length > 0 ? `Weakest: ${weak.map((w) => `${w.topic} (${w.percent}%)`).join(", ")}. ` : ""}
                Questions you missed or flagged come back until you get them right.
              </span>
            </div>
            <button className={styles.primary} onClick={() => begin(newSession({ title: "Revision pile", kind: "notes", questions: pile.slice(-20) }, Math.max(5, Math.ceil(Math.min(20, pile.length) * 0.8)), false))}>Practise</button>
            <button className={styles.ghost} onClick={() => { clearPile(userId); setPile([]); }}>Clear</button>
          </section>
        )}

        {(() => {
          const today = buildDaily(library);
          if (!today) return null;
          const doneToday = daily.lastDay === todayKey();
          return (
            <section className={styles.daily}>
              <div className={styles.dailyIcon}><Flame size={22} /></div>
              <div className={styles.dailyBody}>
                <strong>Daily challenge</strong>
                <small>
                  {doneToday
                    ? `Done today: ${daily.lastPercent}%. ${daily.streak} day${daily.streak === 1 ? "" : "s"} in a row. Come back tomorrow.`
                    : `${today.questions.length} questions from your saved sets, ${DAILY_MINUTES} minutes. One try a day keeps the streak going.${daily.streak > 0 ? ` Streak: ${daily.streak}.` : ""}`}
                </small>
              </div>
              {!doneToday && <button className={styles.primary} onClick={() => begin({ ...newSession(today, DAILY_MINUTES, false), daily: true })}>Start</button>}
            </section>
          );
        })()}

        {saved && (
          <section className={styles.resume}>
            <div>
              <strong>Game in progress</strong>
              <span>{saved.title} · {saved.answers.filter((a) => a !== null).length}/{saved.questions.length} answered · {clock(timeLeftMs(saved))} left</span>
            </div>
            <button className={styles.primary} onClick={() => begin(pause(saved))}>Continue</button>
            <button className={styles.ghost} onClick={() => { saveSession(userId, null); setSaved(null); }}>Discard</button>
          </section>
        )}

        <section
          className={`${styles.drop} ${dragging ? styles.dropActive : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files); }}
        >
          <Upload size={30} />
          <p><strong>Drop PDFs here</strong> or</p>
          <button className={styles.primary} onClick={() => inputRef.current?.click()}>Choose PDFs</button>
          <small>Tip: add a past question paper and your notes together, label each one, and Smith blends them into one set. Up to {MAX_FILES} files, 3.5 MB each (8 MB in all). PDFs, Word or PowerPoint files, or photos of notes, textbook pages, or past questions (pictures become a PDF).</small>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf,.docx,.pptx,image/*" multiple className={styles.hidden} tabIndex={-1} aria-hidden="true" onChange={(e) => { void addFiles(e.currentTarget.files ?? []); e.currentTarget.value = ""; }} />
        </section>

        {files.length > 0 && (
          <ul className={styles.files}>
            {files.map((f) => (
              <li key={f.name + f.size}>
                <FileText size={18} />
                <span>{f.name}</span>
                <select className={styles.roleSel} value={f.role} aria-label={`What is ${f.name}?`} onChange={(e) => setFiles(files.map((x) => (x === f ? { ...x, role: e.target.value as FileRole } : x)))}>
                  <option value="auto">Smith decides</option>
                  <option value="notes">My notes</option>
                  <option value="past">Past questions</option>
                </select>
                <button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X size={16} /></button>
              </li>
            ))}
          </ul>
        )}

        <button className={styles.linkBtn} onClick={() => setShowNotes((v) => !v)}>{showNotes ? "Hide pasted notes" : "Or paste notes instead"}</button>
        {showNotes && <textarea className={styles.textarea} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paste your notes here (at least a few lines)…" maxLength={60000} />}

        <label className={styles.field}>
          <span>Focus (optional)</span>
          <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="For example: chapter 3 only, or harder calculations" maxLength={300} />
        </label>

        <section className={styles.field}>
          <span>How many questions</span>
          <div className={styles.chips}>
            {COUNTS.map((c) => (
              <button key={c} className={`${styles.chip} ${count === c ? styles.chipOn : ""}`} onClick={() => { setCount(c); setMinutes(c); }}>{c}</button>
            ))}
          </div>
        </section>

        <section className={styles.field}>
          <span>Language of the questions</span>
          <div className={styles.chips}>
            {LANGUAGES.map((l) => (
              <button key={l} className={`${styles.chip} ${language === l ? styles.chipOn : ""}`} onClick={() => setLanguage(l)}>{l === "auto" ? "Same as my notes" : l}</button>
            ))}
          </div>
          {language !== "auto" && language !== "English" && <small>Smith writes well in {language}, but check technical terms against your textbook.</small>}
        </section>

        <section className={styles.field}>
          <span>Difficulty</span>
          <div className={styles.chips}>
            {LEVELS.map((l) => (
              <button key={l.id} className={`${styles.chip} ${difficulty === l.id ? styles.chipOn : ""}`} onClick={() => setDifficulty(l.id)}>{l.label}</button>
            ))}
          </div>
          <small>{LEVELS.find((l) => l.id === difficulty)?.hint}</small>
        </section>

        <section className={styles.field}>
          <span>Time for {count} questions</span>
          <div className={styles.chips}>
            {PRESETS[count].map((m) => (
              <button key={m} className={`${styles.chip} ${minutes === m ? styles.chipOn : ""}`} onClick={() => setMinutes(m)}>{m} min</button>
            ))}
            <label className={styles.custom}>
              <input type="number" inputMode="numeric" min={1} max={MAX_MINUTES} value={minutes} onChange={(e) => setMinutes(Math.max(1, Math.min(MAX_MINUTES, Number(e.target.value) || 1)))} aria-label="Custom minutes" />
              <span>min</span>
            </label>
          </div>
          <small>You can add more time during the game whenever you need it.</small>
        </section>

        <section className={styles.field}>
          <span>Style</span>
          <div className={styles.chips}>
            <button className={`${styles.chip} ${!instant ? styles.chipOn : ""}`} onClick={() => setInstant(false)}><Clock size={14} /> Exam: answers at the end</button>
            <button className={`${styles.chip} ${instant ? styles.chipOn : ""}`} onClick={() => setInstant(true)}><Zap size={14} /> Quick fire: see each answer now</button>
          </div>
        </section>

        <button className={`${styles.primary} ${styles.big}`} onClick={() => void generate()} disabled={files.length === 0 && notes.trim().length < 200}>
          <Play size={18} /> Make my {count} questions
        </button>

        {library.length > 0 && (
          <section className={styles.library}>
            <h3>Your saved sets</h3>
            {library.map((x) => (
              <div key={x.id} className={styles.libRow}>
                <div className={styles.libInfo}>
                  <strong>{x.title}</strong>
                  <small>{x.questions.length} questions{x.plays > 0 ? ` · played ${x.plays}x · best ${x.bestPercent}%` : ""}</small>
                </div>
                <button className={styles.primary} onClick={() => begin({ ...newSession(x, minutes, instant), libId: x.id })}><Shuffle size={14} /> Play</button>
                <button className={styles.ghost} onClick={() => { setCardSet(x); setView("cards"); }}><Layers size={14} /> Cards</button>
                <button className={styles.ghost} onClick={() => void shareSet(x)}><Share2 size={14} /> {x.shareCode ? "Link" : "Challenge"}</button>
                {x.shareCode && <button className={styles.ghost} onClick={() => void unshareSet(x)}>Unshare</button>}
                <button className={styles.ghost} aria-label={`Delete ${x.title}`} onClick={() => setLibrary(removeFromLibrary(userId, x.id))}><Trash2 size={14} /></button>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}

const MAKING_LINES = ["Reading your material", "Spotting what matters", "Writing the questions", "Checking the answers", "Working out the solutions"];

function Making() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % MAKING_LINES.length), 3500);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className={styles.page}>
      <div className={styles.center}>
        <div className={styles.orb} aria-hidden="true" />
        <h1 className={styles.thinking}>SMITH IS THINKING</h1>
        <p>{MAKING_LINES[i]}…</p>
        <small>This takes about 30 to 60 seconds.</small>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- playing

function useNow(active: boolean) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setN((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, [active]);
  return Date.now();
}

interface PlayProps {
  session: Session;
  setSession: (s: Session) => void;
  onFinish: (s: Session) => void;
  onQuit: () => void;
}

function PlayScreen({ session: s, setSession, onFinish, onQuit }: PlayProps) {
  const running = s.endAt !== null;
  const now = useNow(running);
  const left = timeLeftMs(s, now);
  const q = s.questions[s.idx];
  const answered = s.answers.filter((a) => a !== null).length;
  const [panel, setPanel] = useState<"none" | "grid" | "time" | "confirm" | "quit">("none");
  const [custom, setCustom] = useState(10);
  const timeUp = running && left <= 0;
  const picked = s.answers[s.idx];
  const locked = s.instant && picked !== null;
  const live = useMemo(() => (s.instant ? scoreSession(s) : null), [s]);
  const streakNow = useMemo(() => {
    let n = 0;
    for (let i = s.idx; i >= 0; i--) {
      if (s.answers[i] !== null && s.answers[i] === s.questions[i].answer) n++;
      else break;
    }
    return n;
  }, [s]);

  const update = (patch: Partial<Session>) => setSession({ ...s, ...patch });
  const choose = useCallback(
    (k: number) => {
      if (timeUp || s.endAt === null || s.removed[s.idx].includes(k) || (s.instant && s.answers[s.idx] !== null)) return;
      const answers = s.answers.slice();
      answers[s.idx] = s.answers[s.idx] === k && !s.instant ? null : k;
      setSession({ ...s, answers });
    },
    [s, setSession, timeUp],
  );
  const go = useCallback((i: number) => setSession({ ...s, idx: Math.max(0, Math.min(s.questions.length - 1, i)) }), [s, setSession]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (panel !== "none" || (e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = "abcd1234".indexOf(e.key.toLowerCase());
      if (k >= 0) choose(k % 4);
      else if (e.key === "ArrowRight" || e.key === "Enter") go(s.idx + 1);
      else if (e.key === "ArrowLeft") go(s.idx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, go, panel, s.idx]);

  const low = left < 60_000 && left > 0;
  const addTime = (m: number) => {
    setSession(extendTime(s, m));
    setPanel("none");
    toast.success(`Added ${m} minute${m === 1 ? "" : "s"}.`);
  };
  const isLast = s.idx === s.questions.length - 1;

  return (
    <div className={styles.page}>
      <title>Study mode · Smith</title>
      <header className={styles.playTop}>
        <button className={styles.iconBtn} aria-label="Leave the game" onClick={() => setPanel("quit")}><X size={20} /></button>
        <div className={`${styles.timer} ${low ? styles.timerLow : ""}`} role="timer" aria-label="Time left">
          <Clock size={16} /> {clock(left)}
        </div>
        <button className={styles.addTime} onClick={() => setPanel("time")} aria-label="Add time"><Plus size={14} /> Time</button>
        <button className={styles.iconBtn} aria-label={running ? "Pause" : "Resume"} onClick={() => setSession(running ? pause(s) : resume(s))}>{running ? <Pause size={18} /> : <Play size={18} />}</button>
      </header>
      <div className={styles.progress} aria-hidden="true"><i style={{ width: `${(answered / s.questions.length) * 100}%` }} /></div>
      <div className={styles.metaRow}>
        <span>Question {s.idx + 1} of {s.questions.length}</span>
        {live ? <span className={styles.points}>{streakNow >= 2 && <><Flame size={14} /> x{streakNow} </>}{live.points} pts</span> : <span>{answered} answered</span>}
      </div>

      <main className={styles.qWrap}>
        {!running && !timeUp ? (
          <div className={styles.paused}><Pause size={28} /><p>Paused. The questions are hidden until you continue.</p><button className={styles.primary} onClick={() => setSession(resume(s))}>Continue</button></div>
        ) : (
          <>
            <p className={styles.topic}>{q.topic}</p>
            <h2 className={styles.question}>{q.q}</h2>
            <div className={styles.options} role="radiogroup" aria-label="Answers">
              {q.options.map((o, k) => {
                const removed = s.removed[s.idx].includes(k);
                const isPicked = picked === k;
                const reveal = locked;
                const cls = [styles.option, isPicked ? styles.optionPicked : "", removed ? styles.optionGone : "", reveal && k === q.answer ? styles.optionRight : "", reveal && isPicked && k !== q.answer ? styles.optionWrong : ""].join(" ");
                return (
                  <button key={k} role="radio" aria-checked={isPicked} className={cls} disabled={removed || timeUp} onClick={() => choose(k)}>
                    <b>{LETTERS[k]}</b>
                    <span>{o}</span>
                    {reveal && k === q.answer && <Check size={18} />}
                  </button>
                );
              })}
            </div>
            {locked && (
              <div className={`${styles.explain} ${picked === q.answer ? styles.explainRight : styles.explainWrong}`}>
                <strong>{picked === q.answer ? "Correct!" : `Not quite. The answer is ${LETTERS[q.answer]}.`}</strong>
                <p>{q.explanation}</p>
              </div>
            )}
            <div className={styles.tools}>
              <button className={`${styles.tool} ${s.flags[s.idx] ? styles.toolOn : ""}`} onClick={() => update({ flags: s.flags.map((f, i) => (i === s.idx ? !f : f)) })}><Flag size={15} /> {s.flags[s.idx] ? "Flagged" : "Flag"}</button>
              <button className={styles.tool} disabled={s.lifelines <= 0 || s.removed[s.idx].length > 0 || locked} onClick={() => setSession(useFiftyFifty(s))} title="Remove two wrong answers for half the points"><Zap size={15} /> 50/50 ({s.lifelines}/{LIFELINES})</button>
              <button className={styles.tool} onClick={() => setPanel("grid")}><Grid3x3 size={15} /> All questions</button>
            </div>
          </>
        )}
      </main>

      <footer className={styles.nav}>
        <button className={styles.ghost} onClick={() => go(s.idx - 1)} disabled={s.idx === 0}><ChevronLeft size={18} /> Back</button>
        {isLast ? (
          <button className={styles.primary} onClick={() => (answered < s.questions.length ? setPanel("confirm") : onFinish(s))}>Finish</button>
        ) : (
          <button className={styles.primary} onClick={() => go(s.idx + 1)}>Next <ChevronRight size={18} /></button>
        )}
      </footer>

      {panel === "grid" && (
        <Sheet title="All questions" onClose={() => setPanel("none")}>
          <div className={styles.grid}>
            {s.questions.map((_, i) => (
              <button key={i} className={`${styles.cell} ${s.answers[i] !== null ? styles.cellDone : ""} ${s.flags[i] ? styles.cellFlag : ""} ${i === s.idx ? styles.cellNow : ""}`} onClick={() => { go(i); setPanel("none"); }}>{i + 1}</button>
            ))}
          </div>
          <p className={styles.legend}>Filled = answered · Orange = flagged</p>
          <button className={styles.primary} onClick={() => setPanel("confirm")}>Finish the game</button>
        </Sheet>
      )}
      {panel === "confirm" && (
        <Sheet title="Finish now?" onClose={() => setPanel("none")}>
          <p>{answered < s.questions.length ? `You have ${s.questions.length - answered} unanswered question${s.questions.length - answered === 1 ? "" : "s"}.` : "You answered every question."} Time left: {clock(left)}.</p>
          <div className={styles.row}>
            <button className={styles.ghost} onClick={() => setPanel("none")}>Keep going</button>
            <button className={styles.primary} onClick={() => onFinish(s)}>Finish and see answers</button>
          </div>
        </Sheet>
      )}
      {panel === "quit" && (
        <Sheet title="Leave this game?" onClose={() => setPanel("none")}>
          <p>Your progress will be lost. You can also finish now to see your answers instead.</p>
          <div className={styles.row}>
            <button className={styles.ghost} onClick={() => setPanel("none")}>Stay</button>
            <button className={styles.ghost} onClick={onQuit}>Leave</button>
            <button className={styles.primary} onClick={() => onFinish(s)}>Finish now</button>
          </div>
        </Sheet>
      )}
      {(panel === "time" || (timeUp && panel === "none")) && (
        <Sheet title={timeUp ? "Time is up!" : "Add more time"} onClose={timeUp ? undefined : () => setPanel("none")}>
          {timeUp && <p>Add more time to keep going, or see your answers now.</p>}
          <div className={styles.chips}>
            {[5, 10, 15, 30].map((m) => <button key={m} className={styles.chip} onClick={() => addTime(m)}>+{m} min</button>)}
          </div>
          <div className={styles.row}>
            <label className={styles.custom}>
              <input type="number" inputMode="numeric" min={1} max={MAX_MINUTES} value={custom} onChange={(e) => setCustom(Math.max(1, Math.min(MAX_MINUTES, Number(e.target.value) || 1)))} aria-label="Minutes to add" />
              <span>min</span>
            </label>
            <button className={styles.primary} onClick={() => addTime(custom)}>Add {custom} min</button>
          </div>
          {timeUp && <button className={styles.ghost} onClick={() => onFinish(s)}>See my answers</button>}
        </Sheet>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose?: () => void; children: React.ReactNode }) {
  return (
    <div className={styles.sheetBack} onClick={onClose} role="presentation">
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className={styles.sheetHead}><h3>{title}</h3>{onClose && <button className={styles.iconBtn} aria-label="Close" onClick={onClose}><X size={18} /></button>}</div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- results

interface ResultsProps {
  session: Session;
  stats: Stats;
  onAgain: () => void;
  onMissed: () => void;
  onNew: () => void;
  onAsk: (text: string) => void;
  onBoard?: () => void;
}

function Results({ session: s, stats, onAgain, onMissed, onNew, onAsk, onBoard }: ResultsProps) {
  const r: Result = useMemo(() => scoreSession(s), [s]);
  const [filter, setFilter] = useState<"all" | "wrong" | "flagged" | "skipped">("all");
  const rows = s.questions
    .map((q, i) => ({ q, i, a: s.answers[i] }))
    .filter(({ q, i, a }) => filter === "all" || (filter === "wrong" && a !== null && a !== q.answer) || (filter === "flagged" && s.flags[i]) || (filter === "skipped" && a === null));
  const ring = `conic-gradient(var(--primary) ${r.percent * 3.6}deg, var(--muted) 0)`;
  const isBest = r.points >= stats.bestPoints && r.points > 0;

  return (
    <div className={styles.page}>
      <title>Your results · Smith</title>
      <header className={styles.top}>
        <Link to="/" className={styles.back} aria-label="Back to Smith"><ArrowLeft size={20} /></Link>
        <h1 className={styles.brand}><Trophy size={20} /> Results</h1>
        <span className={styles.spacer} />
      </header>
      <main className={styles.results}>
        <section className={styles.scoreCard}>
          <div className={styles.ring} style={{ background: ring }}><div><strong>{r.percent}%</strong><span>{r.correct}/{r.total}</span></div></div>
          <h2>{r.grade.emoji} {r.grade.title}</h2>
          <p className={styles.bigPts}>{r.points} points{isBest && stats.sessions > 1 ? " · new best!" : ""}</p>
          <div className={styles.miniStats}>
            <span><b>{r.correct}</b> right</span><span><b>{r.wrong}</b> wrong</span><span><b>{r.skipped}</b> skipped</span>
            <span><b>{r.bestStreak}</b> best streak</span><span><b>{clock(r.timeUsedMs)}</b> used</span>
          </div>
        </section>

        {r.byTopic.length > 1 && (
          <section className={styles.topics}>
            <h3>By topic</h3>
            {r.byTopic.slice(0, 8).map((t) => (
              <div key={t.topic} className={styles.topicRow}>
                <span>{t.topic}</span>
                <div className={styles.bar}><i style={{ width: `${(t.correct / t.total) * 100}%` }} /></div>
                <small>{t.correct}/{t.total}</small>
              </div>
            ))}
            {r.byTopic[0] && r.byTopic[0].correct / r.byTopic[0].total < 0.7 && <p className={styles.tip}>Revise <strong>{r.byTopic[0].topic}</strong> first. It was your weakest topic.</p>}
          </section>
        )}

        <section className={styles.actions}>
          {(() => {
            const weakTop = r.byTopic.filter((t) => t.total > 0 && t.correct / t.total < 0.7).slice(0, 4).map((t) => t.topic);
            if (weakTop.length === 0) return null;
            const list = weakTop.join(", ");
            return (
              <>
                <button className={styles.primary} onClick={() => onAsk(`I just did a quiz called "${s.title}" and struggled with: ${list}. Teach me these topics like a patient tutor. For each one give the core idea in plain words, one worked example, and the usual mistakes. End with 2 quick practice questions for me to try.`)}>Teach me my weak topics</button>
                <button className={styles.ghost} onClick={() => onAsk(`Make me a one-page cheat sheet for last-minute revision on: ${list}. Keep it short: key definitions, formulas, and 3 memory tricks. Use a clean list I can screenshot.`)}>Cheat sheet</button>
              </>
            );
          })()}
          {r.wrong + r.skipped > 0 && <button className={styles.primary} onClick={onMissed}><RotateCcw size={16} /> Retry the {r.wrong + r.skipped} I missed</button>}
          <button className={styles.ghost} onClick={onAgain}><Shuffle size={16} /> Reshuffle and play again</button>
          <button className={styles.ghost} onClick={() => void downloadPdf(`${s.title} answers`, reviewMarkdown(s, r)).catch(() => toast.error("Couldn't make the PDF."))}><Download size={16} /> Save answers as PDF</button>
          {onBoard && <button className={styles.primary} onClick={onBoard}><Trophy size={16} /> Leaderboard</button>}
          <button className={styles.ghost} onClick={() => void shareScore(s.title, r)}><Share2 size={16} /> Share my score</button>
          <button className={styles.ghost} onClick={onNew}><Upload size={16} /> New PDFs</button>
        </section>

        <section className={styles.review}>
          <h3>Answers and how they are solved</h3>
          <div className={styles.chips}>
            {(["all", "wrong", "skipped", "flagged"] as const).map((f) => (
              <button key={f} className={`${styles.chip} ${filter === f ? styles.chipOn : ""}`} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "wrong" ? "Wrong" : f === "skipped" ? "Skipped" : "Flagged"}</button>
            ))}
          </div>
          {rows.length === 0 && <p className={styles.tip}>Nothing here.</p>}
          {rows.map(({ q, i, a }) => (
            <article key={i} className={`${styles.card} ${a === q.answer ? styles.cardRight : a === null ? styles.cardSkip : styles.cardWrong}`}>
              <header><span>Question {i + 1} · {q.topic}</span><span>{a === q.answer ? "Correct" : a === null ? "Skipped" : "Wrong"}</span></header>
              <h4>{q.q}</h4>
              <ul>
                {q.options.map((o, k) => (
                  <li key={k} className={k === q.answer ? styles.liRight : k === a ? styles.liWrong : ""}>
                    <b>{LETTERS[k]}</b> {o} {k === q.answer && "✓"} {k === a && k !== q.answer && "(your answer)"}
                  </li>
                ))}
              </ul>
              <div className={styles.how}><strong>How it is solved</strong><p>{q.explanation}</p></div>
              <button className={styles.linkBtn} onClick={() => onAsk(`Explain this question in more detail, step by step, as if I'm struggling with it:\n\n${q.q}\n${q.options.map((o, k) => `${LETTERS[k]}. ${o}`).join("\n")}\n\nThe correct answer is ${LETTERS[q.answer]}.`)}>Ask Smith to explain more</button>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}

async function shareScore(title: string, r: Result) {
  const text = `I scored ${r.percent}% (${r.correct}/${r.total}) on "${title}" in Smith Study mode ${r.grade.emoji}. Can you beat it? https://smith.adultsomto.workers.dev`;
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}

function FlashCards({ title, questions, onDone }: { title: string; questions: StudyQuestion[]; onDone: () => void }) {
  const [deck, setDeck] = useState<StudyQuestion[]>(() => shuffle(questions));
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [again, setAgain] = useState(0);
  const card = deck[0];
  const next = (gotIt: boolean) => {
    if (!card) return;
    setFlipped(false);
    if (gotIt) setKnown((n) => n + 1);
    else setAgain((n) => n + 1);
    setDeck((d) => (gotIt ? d.slice(1) : [...d.slice(1), d[0]]));
  };
  const restart = () => { setDeck(shuffle(questions)); setKnown(0); setAgain(0); setFlipped(false); };
  return (
    <div className={styles.page}>
      <title>Flashcards · Smith</title>
      <header className={styles.top}>
        <button className={styles.back} onClick={onDone} aria-label="Back to Study mode"><ArrowLeft size={20} /></button>
        <h1 className={styles.brand}><Layers size={20} /> Flashcards</h1>
        <span className={styles.spacer} />
      </header>
      <main className={styles.cardsMain}>
        <p className={styles.cardsTitle}>{title}</p>
        {card ? (
          <>
            <small className={styles.cardsCount}>{known} learned · {deck.length} left</small>
            <button className={`${styles.flash} ${flipped ? styles.flashBack : ""}`} onClick={() => setFlipped((f) => !f)} aria-label={flipped ? "Show the question" : "Show the answer"}>
              {!flipped ? (
                <>
                  <span className={styles.flashTag}>{card.topic}</span>
                  <p>{card.q}</p>
                  <small>Tap to see the answer</small>
                </>
              ) : (
                <>
                  <span className={styles.flashTag}>Answer</span>
                  <p><b>{LETTERS[card.answer]}. {card.options[card.answer]}</b></p>
                  <p className={styles.flashWhy}>{card.explanation}</p>
                </>
              )}
            </button>
            <div className={styles.flashBtns}>
              <button className={styles.ghost} onClick={() => next(false)} disabled={!flipped}><RotateCcw size={16} /> Still learning</button>
              <button className={styles.primary} onClick={() => next(true)} disabled={!flipped}><Check size={16} /> Got it</button>
            </div>
            {!flipped && <small className={styles.cardsCount}>Flip the card first, then say how you did.</small>}
          </>
        ) : (
          <section className={styles.scoreCard}>
            <h2>All {questions.length} cards learned 🎉</h2>
            <p className={styles.tip}>You needed {again} extra look{again === 1 ? "" : "s"} at the hard ones.</p>
            <div className={styles.actions}>
              <button className={styles.primary} onClick={restart}><Shuffle size={16} /> Go again</button>
              <button className={styles.ghost} onClick={onDone}>Back to Study mode</button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

async function shareLink(title: string, code: string) {
  const url = `${window.location.origin}/study?join=${code}`;
  const text = `Can you beat me? Try this Smith Study challenge: "${title}"`;
  try {
    if (navigator.share) {
      await navigator.share({ title: "Smith Study challenge", text, url });
      return;
    }
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
}

function ChallengeScreen({ data, onBack, onPlay, onSave, onShare }: { data: SharedSet; onBack: () => void; onPlay: () => void; onSave: () => void; onShare: () => void }) {
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className={styles.page}>
      <title>Challenge · Smith</title>
      <header className={styles.top}>
        <button className={styles.back} onClick={onBack} aria-label="Back"><ArrowLeft size={20} /></button>
        <h1 className={styles.brand}><Trophy size={20} /> Challenge</h1>
        <span className={styles.spacer} />
      </header>
      <main className={styles.cardsMain}>
        <section className={styles.scoreCard}>
          <h2>{data.title}</h2>
          <p className={styles.tip}>
            {data.questions.length} questions{data.mine ? " · your challenge" : ` · from ${data.by}`} · {data.plays} {data.plays === 1 ? "person has" : "people have"} played
          </p>
          <div className={styles.actions}>
            <button className={styles.primary} onClick={onPlay}><Play size={16} /> Play challenge</button>
            <button className={styles.ghost} onClick={onShare}><Share2 size={16} /> Invite friends</button>
            {!data.mine && <button className={styles.ghost} onClick={onSave}>Save to my sets</button>}
          </div>
        </section>
        <section className={styles.board}>
          <h3>Leaderboard</h3>
          {data.board.length === 0 ? (
            <p className={styles.tip}>Nobody has played yet. Be the first on the board.</p>
          ) : (
            <ol>
              {data.board.map((b, i) => (
                <li key={i} className={b.me ? styles.boardMe : undefined}>
                  <span className={styles.boardRank}>{i + 1}</span>
                  <strong>{b.name}{b.me ? " (you)" : ""}</strong>
                  <span>{b.percent}% · {b.points} pts · {mmss(b.seconds)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </div>
  );
}
