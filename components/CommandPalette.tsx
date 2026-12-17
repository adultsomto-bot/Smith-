import type { ComponentType } from "react";
import {
  Image as ImageIcon,
  Code2,
  Download,
  Globe,
  LayoutGrid,
  MessageSquare,
  Moon,
  Settings,
  Smartphone,
  Sparkles,
  SquarePen,
  Sun,
  Zap,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "./Command";
import { DialogDescription, DialogTitle } from "./Dialog";
import { openPhotoStudio } from "../helpers/photoStudioBus";
import { openLectureRecorder } from "../helpers/lectureBus";
import { startSlideshow } from "../helpers/slideshowVideo";
import type { Conversation } from "../helpers/useSmithStore";
import styles from "./CommandPalette.module.css";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversations: Conversation[];
  webSearch: boolean;
  canExport: boolean;
  canInstall: boolean;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onOpenPrompts: () => void;
  onSetMode: (mode: "fast" | "deep" | "code") => void;
  onToggleSearch: () => void;
  onTheme: (theme: "light" | "dark") => void;
  onExport: () => void;
  onInstall: () => void;
  onSelectChat: (id: string) => void;
}

type Action = {
  id: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
  run: () => void;
  shortcut?: string;
  keywords?: string[];
};

export const CommandPalette = (props: CommandPaletteProps) => {
  const { open, onOpenChange, conversations } = props;

  const close = (fn: () => void) => () => {
    onOpenChange(false);
    // Let the palette finish closing before something else takes focus.
    setTimeout(fn, 60);
  };

  const actions: Action[] = [
    { id: "write", label: "Writing coach: check my essay", icon: ImageIcon, run: () => { window.location.assign("/write"); }, keywords: ["writing", "essay", "proofread", "grammar", "assignment", "mark", "feedback"] },
    { id: "teach", label: "Teach Me: learn any topic", icon: ImageIcon, run: () => { window.location.assign("/teach"); }, keywords: ["teach me", "teach", "learn", "lesson", "course", "topic", "explain"] },
    { id: "timetable", label: "Timetable and class reminders", icon: ImageIcon, run: () => { window.location.assign("/timetable"); }, keywords: ["timetable", "classes", "lectures", "schedule", "reminder"] },
    { id: "tools", label: "All tools", icon: ImageIcon, run: () => { window.location.assign("/tools"); }, keywords: ["tools", "budget", "references", "citation", "languages", "calm", "project", "notes", "scan", "opportunities", "live"] },
    { id: "gpa", label: "CGPA calculator", icon: ImageIcon, run: () => { window.location.assign("/gpa"); }, keywords: ["gpa", "cgpa", "grade", "result", "class of degree"] },
    { id: "study", label: "Study mode: quiz from my PDFs", icon: ImageIcon, run: () => { window.location.assign("/study"); }, keywords: ["quiz", "exam", "pdf", "questions", "revise", "past questions"] },
    { id: "lecture", label: "Record a lecture or meeting", icon: ImageIcon, run: () => openLectureRecorder(), keywords: ["notes", "transcribe", "class", "audio"] },
    { id: "video", label: "Make a video from photos", icon: ImageIcon, run: () => startSlideshow(), keywords: ["slideshow", "movie", "clip"] },
    { id: "photo", label: "Open Photo studio", icon: ImageIcon, run: () => openPhotoStudio(), keywords: ["edit", "enhance", "sharpen", "crop", "picture"] },
    { id: "new", label: "New chat", icon: SquarePen, run: props.onNewChat, shortcut: "Ctrl Shift O" },
    { id: "prompts", label: "Open prompt library", icon: LayoutGrid, run: props.onOpenPrompts, keywords: ["templates", "ideas"] },
    { id: "mode-fast", label: "Switch to Fast mode", icon: Zap, run: () => props.onSetMode("fast") },
    { id: "mode-deep", label: "Switch to Deep mode", icon: Sparkles, run: () => props.onSetMode("deep"), keywords: ["think", "reasoning"] },
    { id: "mode-code", label: "Switch to Code mode", icon: Code2, run: () => props.onSetMode("code"), keywords: ["programming", "developer"] },
    {
      id: "search",
      label: props.webSearch ? "Turn web search off" : "Turn web search on",
      icon: Globe,
      run: props.onToggleSearch,
      keywords: ["internet", "browse"],
    },
    { id: "light", label: "Light theme", icon: Sun, run: () => props.onTheme("light") },
    { id: "dark", label: "Dark theme", icon: Moon, run: () => props.onTheme("dark") },
    { id: "settings", label: "Settings", icon: Settings, run: props.onOpenSettings, keywords: ["memory", "preferences", "about"] },
  ];
  if (props.canExport) {
    actions.push({ id: "export", label: "Export this chat", icon: Download, run: props.onExport, keywords: ["download", "save"] });
  }
  if (props.canInstall) {
    actions.push({ id: "install", label: "Install Smith on this device", icon: Smartphone, run: props.onInstall, keywords: ["app", "phone"] });
  }

  const recent = conversations.slice(0, 8);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <DialogTitle className={styles.srOnly}>Command palette</DialogTitle>
      <DialogDescription className={styles.srOnly}>Search for an action or jump to a chat</DialogDescription>
      <CommandInput placeholder="Type a command or search your chats" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Actions">
          {actions.map((a) => (
            <CommandItem key={a.id} value={`${a.label} ${(a.keywords ?? []).join(" ")}`} onSelect={close(a.run)}>
              <a.icon size={16} />
              <span className={styles.label}>{a.label}</span>
              {a.shortcut && <CommandShortcut>{a.shortcut}</CommandShortcut>}
            </CommandItem>
          ))}
        </CommandGroup>
        {recent.length > 0 && (
          <CommandGroup heading="Recent chats">
            {recent.map((c) => (
              <CommandItem
                key={c.id}
                value={`chat ${c.title} ${c.id}`}
                onSelect={close(() => props.onSelectChat(c.id))}
              >
                <MessageSquare size={16} />
                <span className={styles.label}>{c.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
};

