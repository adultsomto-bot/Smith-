import { Code2, Compass, Lightbulb, ListChecks, PenLine, Puzzle } from "lucide-react";
import { SmithMark } from "./SmithMark";
import styles from "./WelcomeScreen.module.css";

interface WelcomeScreenProps {
  name: string;
  onPick: (prompt: string) => void;
  disabled?: boolean;
}

const SUGGESTIONS = [
  {
    icon: Lightbulb,
    label: "Understand something",
    prompt: "Explain how large language models work, in plain English with a simple analogy.",
  },
  {
    icon: PenLine,
    label: "Write it for me",
    prompt: "Help me write a warm, professional email asking my landlord to fix a leaking tap.",
  },
  {
    icon: Code2,
    label: "Build something",
    prompt: "Build a clean, responsive habit tracker as a single HTML file that saves to the browser, and show me a live preview.",
  },
  {
    icon: Compass,
    label: "Plan and decide",
    prompt: "Plan a relaxed 3-day trip to Lisbon on a mid-range budget, with a day-by-day outline.",
  },
  {
    icon: ListChecks,
    label: "Plan my day",
    prompt:
      "Plan my day. Ask me what I need to get done and how much time I have, then give me a realistic schedule with the most important task first.",
  },
  {
    icon: Puzzle,
    label: "Solve a problem",
    prompt:
      "Help me solve a problem step by step. Ask me what's going wrong, find the real cause, compare my options and tell me exactly what to do first.",
  },
];

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

export const WelcomeScreen = ({ name, onPick, disabled }: WelcomeScreenProps) => {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div className={styles.root}>
      <SmithMark size={58} className={styles.mark} />
      <h1 className={styles.heading}>
        {greeting(new Date())}
        {first ? `, ${first}` : ""}.
      </h1>
      <p className={styles.sub}>I'm Smith. Ask me anything, hand me a file, or think something through together.</p>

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
