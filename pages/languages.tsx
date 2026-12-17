import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Volume2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Chip, Chips, IconBtn, Item, Note, Grow } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { LANGS, PHRASES, SPEECH_CODE, makeQuiz, type Lang } from "../helpers/phrases";
import { useLocalState } from "../helpers/useLocalState";

export default function LanguagesPage() {
  return (
    <ToolPage title="Languages">
      <Languages />
    </ToolPage>
  );
}

function speak(text: string, lang: Lang) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(SPEECH_CODE[lang]));
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

function Quiz({ lang, known, reverse, onDone, onResult }: { lang: Lang; known: string[]; reverse: boolean; onDone: () => void; onResult: (en: string, ok: boolean) => void }) {
  const qs = useMemo(() => makeQuiz(lang, 8, known, reverse), [lang, reverse]); // eslint-disable-line react-hooks/exhaustive-deps
  const [missed, setMissed] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const q = qs[i];
  if (!q) {
    return (
      <Card title="Done">
        <p style={{ margin: 0 }}>You got {score} out of {qs.length}.{score === qs.length ? " Perfect!" : ""}</p>
        {missed.length > 0 && <Note>Practise these: {missed.join(" · ")}</Note>}
        <Btn primary onClick={onDone}>Back to phrases</Btn>
      </Card>
    );
  }
  return (
    <Card title={`Question ${i + 1} of ${qs.length}`}>
      <p style={{ margin: 0, fontWeight: 600 }}>{q.prompt}</p>
      {q.options.map((o) => (
        <Btn
          key={o}
          disabled={picked !== null}
          onClick={() => { setPicked(o); const ok = o === q.answer; if (ok) setScore((s) => s + 1); else setMissed((m) => [...m, `${q.en} = ${q.answer}`]); onResult(q.en, ok); }}
          style={picked ? { borderColor: o === q.answer ? "#15803d" : o === picked ? "#b91c1c" : undefined } : undefined}
        >
          {o}
        </Btn>
      ))}
      {picked && <Btn primary onClick={() => { setPicked(null); setI((x) => x + 1); }}>{i + 1 === qs.length ? "Finish" : "Next"}</Btn>}
    </Card>
  );
}

function Languages() {
  const navigate = useNavigate();
  const [lang, setLang] = useLocalState<Lang>("smith.lang", "Igbo", (r) => (LANGS.includes(r as Lang) ? (r as Lang) : "Igbo"));
  const [quiz, setQuiz] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [search, setSearch] = useState("");
  const [allKnown, setAllKnown] = useLocalState<Record<string, string[]>>("smith.lang.known", {}, (r) => (r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, string[]>) : {}));
  const known = allKnown[lang] ?? [];
  const setKnown = (fn: (k: string[]) => string[]) => setAllKnown((a) => ({ ...a, [lang]: fn(a[lang] ?? []) }));
  const hasVoice = typeof window !== "undefined" && "speechSynthesis" in window;

  return (
    <>
      <Chips>{LANGS.map((l) => <Chip key={l} on={lang === l} onClick={() => { setLang(l); setQuiz(false); }}>{l}</Chip>)}</Chips>
      {quiz ? (
        <Quiz lang={lang} known={known} reverse={reverse} onDone={() => setQuiz(false)} onResult={(en, ok) => setKnown((k) => (ok ? [...new Set([...k, en])] : k.filter((x) => x !== en)))} />
      ) : (
        <>
          <Card title={`Everyday ${lang}: ${known.length} of ${PHRASES.length} learned`}>
            <Bar percent={(known.length / PHRASES.length) * 100} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search English or ${lang}…`} aria-label="Search phrases" />
            {PHRASES.filter((p) => { const q = search.trim().toLowerCase(); return !q || p.en.toLowerCase().includes(q) || p[lang].toLowerCase().includes(q); }).map((p) => (
              <Item key={p.en}>
                <Grow><div style={{ fontWeight: 600 }}>{p[lang]}</div><Note>{p.en}</Note></Grow>
                <IconBtn aria-label={known.includes(p.en) ? "Mark as not learned" : "Mark as learned"} onClick={() => setKnown((k) => (k.includes(p.en) ? k.filter((x) => x !== p.en) : [...k, p.en]))}>{known.includes(p.en) ? "✓" : "○"}</IconBtn>
                {hasVoice && <IconBtn aria-label={`Hear ${p[lang]}`} onClick={() => speak(p[lang], lang)}><Volume2 size={16} /></IconBtn>}
              </Item>
            ))}
          </Card>
          <Chips><Chip on={!reverse} onClick={() => setReverse(false)}>English → {lang}</Chip><Chip on={reverse} onClick={() => setReverse(true)}>{lang} → English</Chip></Chips>
          <Btn primary onClick={() => setQuiz(true)}>Quiz me (8 questions, new phrases first)</Btn>
          <Btn onClick={() => askSmith(`Please speak ${lang} with me. Start with a short everyday dialogue at beginner level with the English meaning under each line, then ask me to reply in ${lang} and correct me kindly.`, navigate)}>Practise a conversation with Smith</Btn>
          <Note>Spelling and tone marks follow the standard writing of each language. Your phone may not have a {lang} voice, so the Hear button can sound like English. For anything important, check with a native speaker.</Note>
        </>
      )}
    </>
  );
}
