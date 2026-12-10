import { Flame, History, Sparkles } from "lucide-react";
import styles from "./DailyCard.module.css";

type Challenge = { tag: string; title: string; prompt: string };

/** One a day, rotating through the year. Each one is a small useful win, not busywork. */
const CHALLENGES: Challenge[] = [
  { tag: "Learn", title: "Learn one surprising fact", prompt: "Teach me one fascinating thing I probably don't know, in under 150 words. Then ask me one question to check I understood." },
  { tag: "Maths", title: "Solve a maths puzzle", prompt: "Give me one maths problem at secondary school level. Let me try first, then check my answer and explain the method step by step." },
  { tag: "Physics", title: "Physics in real life", prompt: "Explain one physics idea that I can see at home today, then give me a short calculation question about it with the full solution." },
  { tag: "Chemistry", title: "Chemistry in your kitchen", prompt: "Explain the chemistry behind something in a Nigerian kitchen (like frying, boiling or fermenting) and give me a quick quiz on it." },
  { tag: "Career", title: "Sharpen your CV line", prompt: "Help me write one strong CV bullet point. Ask me what I did, then turn it into a result-focused line with numbers." },
  { tag: "Money", title: "Make a mini budget", prompt: "Help me make a simple weekly budget in naira. Ask me my income and main expenses, then show where I can save." },
  { tag: "Language", title: "Practise English", prompt: "Give me 5 useful English words with meanings and example sentences. Then test me with a short fill-in-the-blank quiz." },
  { tag: "Focus", title: "Plan your top 3", prompt: "Help me choose my top 3 tasks for today. Ask me what is on my mind, then order them and give me a first small step for each." },
  { tag: "Health", title: "A 5-minute reset", prompt: "Give me a 5-minute routine to reset my mind and body right now. Keep it simple and use no equipment." },
  { tag: "Business", title: "Spot a business idea", prompt: "Give me 3 small business ideas I could start in Nigeria with low capital. Ask me my skills first, then rank them with first steps." },
  { tag: "Writing", title: "Write a powerful message", prompt: "Help me write a short, clear WhatsApp or email message. Ask who it is for and what I want, then give me two versions." },
  { tag: "Exams", title: "Exam question drill", prompt: "Give me 3 exam-style questions in a subject I choose (WAEC, JAMB or university level). Ask me the subject first, then mark my answers." },
  { tag: "Coding", title: "Learn one coding trick", prompt: "Teach me one useful coding trick for beginners with a tiny example I can run, then give me a small exercise." },
  { tag: "Think", title: "Decide with confidence", prompt: "I have a decision to make. Ask me about it, then compare my options clearly and tell me what you would choose and why." },
  { tag: "Biology", title: "Body facts", prompt: "Explain how one part of the human body works in simple words, then give me 3 quiz questions with answers." },
  { tag: "Creative", title: "Tell a 60-second story", prompt: "Write a gripping 60-second story set in Nigeria about a surprising choice. Then ask me how I would end it differently." },
  { tag: "Study", title: "Make a study plan", prompt: "Build me a realistic 7-day study plan. Ask me the subject, my exam date and the hours I can spare each day." },
  { tag: "Life", title: "Handle a hard conversation", prompt: "Help me prepare for a difficult conversation. Ask me about the situation, then give me calm, respectful words to use." },
  { tag: "Tech", title: "Understand your phone", prompt: "Give me 5 phone tricks that save data, battery or time, with exact steps for Android and iPhone." },
  { tag: "History", title: "A day in history", prompt: "Tell me about an important event in African history that I should know, why it matters today, and ask me one question about it." },
];

const MOODS = [
  { face: "😄", label: "Great", prompt: "I'm feeling great today. Help me make the most of it: ask me what I want to achieve and plan my day." },
  { face: "🙂", label: "Good", prompt: "I'm doing okay today. Help me plan a productive day." },
  { face: "😐", label: "Flat", prompt: "I feel a bit flat today. Give me a quick way to get some energy and focus." },
  { face: "😔", label: "Low", prompt: "I'm feeling low today. Please be kind, listen first, and then suggest one small helpful thing I can do." },
  { face: "😫", label: "Stressed", prompt: "I'm stressed and overwhelmed. Help me calm down and break my problems into small steps." },
] as const;

function dayOfYear(d = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86_400_000);
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

interface DailyCardProps {
  name: string;
  streak: number;
  today: number;
  goal: number;
  disabled?: boolean;
  lastChat?: { title: string; onResume: () => void } | null;
  onPick: (prompt: string) => void;
}

export const DailyCard = ({ name, streak, today, goal, disabled, lastChat, onPick }: DailyCardProps) => {
  const challenge = CHALLENGES[dayOfYear() % CHALLENGES.length];
  const first = name.trim().split(" ")[0];

  return (
    <section className={styles.card} aria-label="Your day with Smith">
      <div className={styles.top}>
        <h2 className={styles.hello}>
          {greeting()}
          {first ? `, ${first}` : ""}
        </h2>
        <span className={`${styles.streak} ${streak > 0 ? styles.lit : ""}`} title="Daily streak">
          <Flame size={14} /> {streak} · {Math.min(today, goal)}/{goal} today
        </span>
      </div>

      <div className={styles.block}>
        <span className={styles.label}>How are you feeling?</span>
        <div className={styles.moods}>
          {MOODS.map((m) => (
            <button key={m.label} type="button" disabled={disabled} onClick={() => onPick(m.prompt)} className={styles.mood}>
              <span aria-hidden="true">{m.face}</span>
              <small>{m.label}</small>
            </button>
          ))}
        </div>
      </div>

      <button type="button" disabled={disabled} className={styles.challenge} onClick={() => onPick(challenge.prompt)}>
        <Sparkles size={18} className={styles.spark} />
        <span className={styles.challengeText}>
          <small>Today's challenge · {challenge.tag}</small>
          <strong>{challenge.title}</strong>
        </span>
        <span className={styles.go}>Try it</span>
      </button>

      {lastChat && (
        <button type="button" className={styles.resume} onClick={lastChat.onResume}>
          <History size={15} />
          <span>
            Continue: <strong>{lastChat.title}</strong>
          </span>
        </button>
      )}
    </section>
  );
};

