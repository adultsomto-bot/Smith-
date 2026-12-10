import { useState } from "react";
import { Bell, Flame, MessageSquareHeart, Paperclip, Phone, Sparkles, Zap } from "lucide-react";
import { SmithMark } from "./SmithMark";
import styles from "./WelcomeTour.module.css";

const STEPS = [
  {
    icon: Sparkles,
    title: "Ask Smith anything",
    body: "Write, code, plan, translate, research or solve a problem. Smith searches the web, checks live weather, news and prices, and thinks hard problems through step by step.",
  },
  {
    icon: Paperclip,
    title: "Attach photos and PDFs",
    body: "Tap the paperclip, pick a photo or document and Smith reads it in full. One-tap buttons like Summarise, Key points or Solve it appear right away.",
  },
  {
    icon: Phone,
    title: "Talk hands-free",
    body: "Tap the phone button in the message box for a voice call. Just talk and Smith answers out loud, then listens again. The mic button next to it turns speech into text.",
  },
  {
    icon: Zap,
    title: "Pick the right mode",
    body: "Fast is quick for everyday questions. Deep thinks longer for hard problems. Code runs and tests programs. Open Prompts for ready-made ideas.",
  },
  {
    icon: Flame,
    title: "Build a daily streak",
    body: "Ask Smith a few things every day to grow your streak. Tap the flame at the top to see your goal and change it.",
  },
  {
    icon: Bell,
    title: "Install Smith and stay in touch",
    body: "Install Smith on your home screen and turn on daily notifications from your account menu. There you can also switch on Data saver and Sync chats across your devices.",
  },
  {
    icon: MessageSquareHeart,
    title: "Tell the developer",
    body: "Found a bug or have an idea? Use Message the developer in your account menu. Omoha Somtochuku Victor reads every message.",
  },
] as const;

interface WelcomeTourProps {
  onClose: () => void;
}

export const WelcomeTour = ({ onClose }: WelcomeTourProps) => {
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const Icon = step.icon;
  const last = index === STEPS.length - 1;

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Quick tour of Smith">
      <div className={styles.card}>
        <button type="button" className={styles.skip} onClick={onClose}>
          Skip
        </button>
        <div className={styles.hero}>
          {index === 0 ? <SmithMark size={44} thinking /> : <Icon size={40} strokeWidth={1.8} />}
        </div>
        <h2 className={styles.title}>{step.title}</h2>
        <p className={styles.body}>{step.body}</p>
        <div className={styles.dots} aria-hidden="true">
          {STEPS.map((_, i) => (
            <i key={i} className={i === index ? styles.dotOn : ""} />
          ))}
        </div>
        <div className={styles.actions}>
          {index > 0 ? (
            <button type="button" className={styles.ghost} onClick={() => setIndex(index - 1)}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button type="button" className={styles.primary} onClick={() => (last ? onClose() : setIndex(index + 1))}>
            {last ? "Start using Smith" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
};

