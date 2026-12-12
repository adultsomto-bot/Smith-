import { Camera, Code2, FileText, GraduationCap, Lightbulb, ListChecks, Puzzle } from "lucide-react";
import { SmithMark } from "./SmithMark";
import { daysUntil } from "../helpers/studySpace";
import styles from "./WelcomeScreen.module.css";

interface WelcomeScreenProps {
  name: string;
  onPick: (prompt: string) => void;
  disabled?: boolean;
  /** Opens the camera so a photo of a question can be sent. */
  onSnap?: () => void;
  /** This week at a glance, when there is something to show. */
  weekly?: { questions: number; days: number } | null;
  onOpenStudy?: () => void;
  nextExam?: { title: string; date: string } | null;
}

const studyDays = (date: string) => {
  const d = daysUntil(date);
  return d === 0 ? "today!" : d === 1 ? "tomorrow" : `${d} days to go`;
};

const SUGGESTIONS = [
  {
    icon: GraduationCap,
    label: "Past questions",
    prompt: "Give me 5 WAEC/JAMB-style questions on a topic I choose, then check my answers one by one. Ask me the subject and topic first.",
  },
  {
    icon: Lightbulb,
    label: "Explain it simply",
    prompt: "Explain a topic from my course in simple words with an everyday Nigerian example. Ask me which topic.",
  },
  {
    icon: FileText,
    label: "CV and applications",
    prompt: "Help me write a strong CV and cover letter for an internship or job. Ask me about my course, skills and the role.",
  },
  {
    icon: Code2,
    label: "Fix or build code",
    prompt: "Help me with my code. I will paste it or describe what I want to build, and you find the bug or write it step by step.",
  },
  {
    icon: ListChecks,
    label: "Plan my study week",
    prompt: "Make me a realistic study plan for the week. Ask what I have to study, my exam or deadline dates, and how many hours I have each day.",
  },
  {
    icon: Puzzle,
    label: "Project and assignment help",
    prompt: "Help me plan my project or assignment: break it into steps, suggest a structure and tell me what to do first. Ask me what it is about.",
  },
];

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

export const WelcomeScreen = ({ name, onPick, disabled, onSnap, weekly, onOpenStudy, nextExam }: WelcomeScreenProps) => {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div className={styles.root}>
      <SmithMark size={58} className={styles.mark} />
      <h1 className={styles.heading}>
        {greeting(new Date())}
        {first ? `, ${first}` : ""}.
      </h1>
      <p className={styles.sub}>I'm Smith. Ask me anything, hand me a file, or think something through together.</p>

      {weekly && weekly.questions > 0 && (
        <p className={styles.sub} style={{ fontWeight: 600 }}>
          This week: {weekly.questions} question{weekly.questions === 1 ? "" : "s"} asked on {weekly.days} day{weekly.days === 1 ? "" : "s"}. Keep it going!
        </p>
      )}
      {onOpenStudy && (
        <button type="button" className={styles.card} style={{ width: "100%", marginBottom: 10 }} onClick={onOpenStudy}>
          <span className={styles.cardIcon}><GraduationCap size={17} /></span>
          <span className={styles.cardText}>
            <span className={styles.cardLabel}>
              {nextExam ? `${nextExam.title}: ${studyDays(nextExam.date)}` : "Study space"}
            </span>
            <span className={styles.cardPrompt}>Exam countdowns, a focus timer and badges to earn.</span>
          </span>
        </button>
      )}
      {onSnap && (
        <button type="button" className={styles.card} style={{ width: "100%", marginBottom: 10 }} onClick={onSnap} disabled={disabled}>
          <span className={styles.cardIcon}><Camera size={17} /></span>
          <span className={styles.cardText}>
            <span className={styles.cardLabel}>Snap a question</span>
            <span className={styles.cardPrompt}>Take a photo of a homework or exam question and Smith solves it step by step.</span>
          </span>
        </button>
      )}

      <div className={styles.grid}>
        {SUGGESTIONS.map(({ icon: Icon, label, prompt }, i) => (
          <button
            key={label}
            type="button"
            className={styles.card}
            style={{ animationDelay: `${120 + i * 70}ms` }}
            onClick={() => onPick(prompt)}
            disabled={disabled}
          >
            <span className={styles.cardIcon}>
              <Icon size={17} />
            </span>
            <span className={styles.cardText}>
              <span className={styles.cardLabel}>{label}</span>
              <span className={styles.cardPrompt}>{prompt}</span>
            </span>
          </button>
        ))}
      </div>

      <ul className={styles.abilities} aria-label="What Smith can do">
        <li>Searches the web</li>
        <li>Writes and runs code</li>
        <li>Previews web pages live</li>
        <li>Reads images, PDFs and code</li>
        <li>Listens and speaks</li>
        <li>Remembers what matters</li>
      </ul>

      <p className={styles.credit}>
        Designed and developed by <strong>Omoha Somtochuku Victor</strong>
      </p>
    </div>
  );
};
