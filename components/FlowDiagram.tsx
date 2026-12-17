import { ArrowDown, Activity, BookOpen, Brain, Calculator, Check, CircleDot, Clock, Cloud, Cog, Cpu, Database, Droplet, Eye, FileText, Flag, Gauge, Lightbulb, Lock, type LucideIcon, Radio, Search, Send, Settings, Sun, Target, Thermometer, Users, Wifi, Wind, Zap, Battery, Bell, Download, Upload } from "lucide-react";
import styles from "./FlowDiagram.module.css";

const ICONS: Record<string, LucideIcon> = { eye: Eye, activity: Activity, cpu: Cpu, thermometer: Thermometer, zap: Zap, gauge: Gauge, wifi: Wifi, database: Database, settings: Settings, check: Check, search: Search, sun: Sun, droplet: Droplet, wind: Wind, cloud: Cloud, battery: Battery, radio: Radio, cog: Cog, bell: Bell, lock: Lock, send: Send, upload: Upload, download: Download, calculator: Calculator, brain: Brain, book: BookOpen, lightbulb: Lightbulb, target: Target, flag: Flag, users: Users, clock: Clock, file: FileText };

export type FlowStep = { title: string; text: string; icon: string };

/** A flow block is lines of "Title | one-line description | icon". */
export function parseFlow(src: string): FlowStep[] | null {
  const steps = src
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .map((l) => {
      const [title, text = "", icon = ""] = l.split("|").map((x) => x.trim());
      return { title: title.slice(0, 60), text: text.slice(0, 160), icon: icon.toLowerCase() };
    })
    .filter((s) => s.title)
    .slice(0, 8);
  return steps.length >= 2 ? steps : null;
}

export function FlowDiagram({ steps }: { steps: FlowStep[] }) {
  return (
    <div className={styles.flow} role="list">
      {steps.map((s, i) => {
        const Icon = ICONS[s.icon] ?? CircleDot;
        return (
          <div key={i} className={styles.wrap} role="listitem">
            <div className={styles.step}>
              <span className={styles.icon}><Icon size={22} /></span>
              <strong className={styles.title}>{i + 1}. {s.title}</strong>
              {s.text && <span className={styles.text}>{s.text}</span>}
            </div>
            {i < steps.length - 1 && <ArrowDown size={20} className={styles.arrow} aria-hidden />}
          </div>
        );
      })}
    </div>
  );
}
