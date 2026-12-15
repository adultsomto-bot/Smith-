import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Volume2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, IconBtn, Item, Note, Grow } from "../components/ToolUi";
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

function Quiz({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const qs = useMemo(() => makeQuiz(lang), [lang]);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const q = qs[i];
  if (!q) {
    return (
      <Card title="Done">
        <p style={{ margin: 0 }}>You got {score} out of {qs.length}.</p>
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
          onClick={() => { setPicked(o); if (o === q.answer) setScore((s) => s + 1); }}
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
  const hasVoice = typeof window !== "undefined" && "speechSynthesis" in window;

  return (
    <>
      <Chips>{LANGS.map((l) => <Chip key={l} on={lang === l} onClick={() => { setLang(l); setQuiz(false); }}>{l}</Chip>)}</Chips>
      {quiz ? (
        <Quiz lang={lang} onDone={() => setQuiz(false)} />
      ) : (
        <>
          <Card title={`Everyday ${lang}`}>
            {PHRASES.map((p) => (
              <Item key={p.en}>
                <Grow><div style={{ fontWeight: 600 }}>{p[lang]}</div><Note>{p.en}</Note></Grow>
                {hasVoice && <IconBtn aria-label={`Hear ${p[lang]}`} onClick={() => speak(p[lang], lang)}><Volume2 size={16} /></IconBtn>}
              </Item>
            ))}
          </Card>
          <Btn primary onClick={() => setQuiz(true)}>Quiz me (8 questions)</Btn>
          <Btn onClick={() => askSmith(`Please speak ${lang} with me. Start with a short everyday dialogue at beginner level with the English meaning under each line, then ask me to reply in ${lang} and correct me kindly.`, navigate)}>Practise a conversation with Smith</Btn>
          <Note>Spelling and tone marks follow the standard writing of each language. Your phone may not have a {lang} voice, so the Hear button can sound like English. For anything important, check with a native speaker.</Note>
        </>
      )}
    </>
  );
}
