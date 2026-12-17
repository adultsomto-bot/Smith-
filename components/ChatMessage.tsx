import { stripChatMarkup } from "../helpers/chatMarkup";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  GitBranch,
  AlertTriangle,
  Brain,
  BookmarkPlus,
  BookOpen,
  ListTree,
  ScanSearch,
  Plus,
  Check,
  ChevronsRight,
  Code2,
  Copy,
  Globe,
  ChevronDown,
  Languages,
  Pencil,
  Radio,
  Terminal,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  GraduationCap,
  Download,
} from "lucide-react";
import { sendSupportMessage } from "../endpoints/support_POST.schema";
import { toast } from "../helpers/toast";
import { FlashcardsDialog, parseCards } from "./FlashcardsDialog";
import { openPhotoStudio } from "../helpers/photoStudioBus";
import { downloadCsv, downloadDocx, downloadMarkdown, downloadPdf, downloadText, downloadPptx, downloadXlsx, tablesIn, titleFor } from "../helpers/fileBuilders";
import type { Message } from "../helpers/useSmithStore";
import { copyToClipboard } from "../helpers/copyToClipboard";
import { SmithMark } from "./SmithMark";
import { MarkdownContent } from "./MarkdownContent";
import { AttachmentChip } from "./AttachmentChip";
import { IconButtonTip } from "./IconButtonTip";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./DropdownMenu";
import { useWorkspace, workspace } from "../helpers/workspace";
import styles from "./ChatMessage.module.css";

export type QuickActionId = "shorter" | "simpler" | "detailed" | "translate" | "factcheck" | "timeline" | "summary" | "flashcards";
export type FeedbackReason = "wrong" | "unhelpful" | "too_long" | "too_short" | "other";

const QUICK_ACTIONS: { id: Exclude<QuickActionId, "translate">; label: string; text: string }[] = [
  { id: "shorter", label: "Shorter", text: "Make your last answer shorter. Keep only the key points." },
  { id: "simpler", label: "Simpler", text: "Explain your last answer more simply, in plain everyday words." },
  { id: "detailed", label: "More detail", text: "Go into more detail on your last answer, with clear examples." },
];

const RESEARCH_ACTIONS: { id: "factcheck" | "timeline" | "summary"; label: string; text: string }[] = [
  {
    id: "factcheck",
    label: "Fact-check",
    text: "Fact-check your last answer. Search the web and compare at least three independent sources. Go through each important claim and mark it as Confirmed, Disputed or unclear, or Not supported, naming the source for each. Say which claims you are least sure about, finish with an overall confidence rating (high, medium or low), and list what I should double-check myself. If a claim was wrong, give the corrected version.",
  },
  {
    id: "timeline",
    label: "Timeline",
    text: "Turn this topic into a clean timeline. List events in order as '**date or period**: what happened', using only dates and facts already in this conversation or that you can confirm by searching. Mark any date you are unsure of with 'approx.'. Then add 'Key points' (at most five bullets) and 'Still unclear'.",
  },
  {
    id: "summary",
    label: "Summary",
    text: "Give a structured summary of this topic so far with these headings: Overview (two sentences), Key points (bullets), Important numbers and dates, Open questions, and Next steps.",
  },
];

const STUDY_ACTION = {
  id: "flashcards" as const,
  label: "Quiz me",
  text: "Turn your last answer into 6 study flashcards that test the most important ideas. Use exactly this format with no extra text between cards, and one blank line between cards:\nQ: the question\nA: the short answer",
};

const TRANSLATE_TO = ["English", "French", "Spanish", "Portuguese", "Yoruba", "Igbo", "Hausa", "Nigerian Pidgin", "Arabic"];

const REASONS: { id: FeedbackReason; label: string }[] = [
  { id: "wrong", label: "Wrong" },
  { id: "unhelpful", label: "Not helpful" },
  { id: "too_long", label: "Too long" },
  { id: "too_short", label: "Too short" },
  { id: "other", label: "Something else" },
];

interface ChatMessageProps {
  message: Message;
  isLast: boolean;
  /** The question that led to this answer is schoolwork, so study helpers (Timeline, Quiz me, cards) make sense. */
  educational?: boolean;
  /** True while any reply is being written. */
  busy: boolean;
  speaking: boolean;
  speechSupported: boolean;
  onRegenerate: (id: string) => void;
  /** Start a new chat that continues from this answer. */
  onBranch?: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onStopSpeaking: () => void;
  onRemember: (text: string) => void;
  onContinue: () => void;
  /** Thumbs up or down for a finished reply. */
  onRate: (id: string, rating: "up" | "down", reason?: FeedbackReason) => void;
  /** One-tap follow-ups under the latest reply (shorter, simpler, more detail, translate). */
  onQuickAction: (action: QuickActionId, text: string) => void;
  /** Opens the research notebooks screen. */
  onOpenNotebooks?: () => void;
}

const NO_REPLY = "[[NO_REPLY]]";
const NO_RETRY_CODES = ["OUT_OF_CREDITS", "DAILY_LIMIT", "MAINTENANCE", "SUSPENDED", "AUTH_REQUIRED"];

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const UserMessage = ({
  message,
  busy,
  onEdit,
  onRemember,
}: Pick<ChatMessageProps, "message" | "busy" | "onEdit" | "onRemember">) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [copied, setCopied] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      const el = editRef.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  const submitEdit = () => {
    const text = draft.trim();
    if (!text && !message.attachments?.length) return;
    setEditing(false);
    onEdit(message.id, text);
  };

  const handleCopy = async () => {
    if (await copyToClipboard(stripChatMarkup(message.content))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const canRemember = message.content.trim().length > 0 && message.content.length <= 300;

  return (
    <div className={styles.userRow}>
      <div className={styles.userCol}>
        {message.attachments && message.attachments.length > 0 && (
          <div className={styles.userAttachments}>
            {message.attachments.map((a) => (
              <AttachmentChip key={a.id} attachment={a} variant="message" />
            ))}
          </div>
        )}
        {editing ? (
          <div className={styles.editBox}>
            <Textarea
              ref={editRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setEditing(false);
                  setDraft(message.content);
                } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  submitEdit();
                }
              }}
              className={styles.editArea}
              rows={3}
              aria-label="Edit your message"
            />
            <div className={styles.editButtons}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditing(false);
                  setDraft(message.content);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={submitEdit}>
                Save and resend
              </Button>
            </div>
          </div>
        ) : (
          message.content && <div className={styles.userBubble}>{message.content}</div>
        )}
        {!editing && (
          <div className={styles.userActions}>
            <IconButtonTip label={copied ? "Copied" : "Copy"} onClick={handleCopy}>
              {copied ? <Check /> : <Copy />}
            </IconButtonTip>
            {message.content && (
              <IconButtonTip
                label="Edit and resend"
                disabled={busy}
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
              >
                <Pencil />
              </IconButtonTip>
            )}
            {canRemember && (
              <IconButtonTip
                label="Remember this"
                onClick={() => {
                  onRemember(message.content);
                  toast.success("Saved to memory");
                }}
              >
                <BookmarkPlus />
              </IconButtonTip>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const AssistantMessage = ({
  message,
  isLast,
  educational = false,
  busy,
  speaking,
  speechSupported,
  onRegenerate,
  onBranch,
  onSpeak,
  onStopSpeaking,
  onContinue,
  onRate,
  onQuickAction,
  onOpenNotebooks,
}: Omit<ChatMessageProps, "onEdit" | "onRemember">) => {
  const [copied, setCopied] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const cards = useMemo(() => (message.role === "assistant" && message.status === "done" ? parseCards(message.content) : []), [message.role, message.status, message.content]);
  const rated = message.feedback !== undefined;
  const streaming = message.status === "streaming";
  // "Do not reply": Smith answers with a hidden marker and the reply space stays completely blank.
  const raw = message.content.trim();
  const isSilent = raw === NO_REPLY || (streaming && raw.length > 0 && NO_REPLY.startsWith(raw));
  const text = isSilent ? "" : message.content;
  const hasContent = text.length > 0;
  const showIndicator =
    streaming &&
    (!hasContent || message.phase === "searching" || message.phase === "running" || message.phase === "fetching");
  const finished = !streaming;

  const handleCopy = async () => {
    if (await copyToClipboard(stripChatMarkup(message.content))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  if (
    message.status === "done" &&
    !hasContent &&
    !message.remembered?.length &&
    !message.sources?.length
  ) {
    return null;
  }

  return (
    <div className={styles.assistantRow}>
      <SmithMark size={28} thinking={streaming && message.phase !== "writing"} className={styles.avatar} />
      <div className={styles.assistantCol}>
        {hasContent && <MarkdownContent content={text} className={streaming ? styles.streaming : ""} />}

        {showIndicator && (
          <div className={styles.indicator} role="status" aria-live="polite">
            {message.phase === "searching" ? (
              <>
                <Globe size={15} className={styles.spin} />
                <span>
                  Searching the web
                  {message.searchQuery ? (
                    <>
                      {" "}for <em>{message.searchQuery}</em>
                    </>
                  ) : (
                    "…"
                  )}
                </span>
              </>
            ) : message.phase === "running" ? (
              <>
                <Terminal size={15} className={styles.pulse} />
                <span>Running code to check the answer…</span>
              </>
            ) : message.phase === "fetching" ? (
              <>
                <Radio size={15} className={styles.pulse} />
                <span>{message.statusLabel ? `${message.statusLabel}…` : "Getting live information…"}</span>
              </>
            ) : (
              <>
                <span className={styles.dots} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className={styles.thinking}>Smith is thinking</span>
              </>
            )}
          </div>
        )}

        {message.remembered?.map((fact, i) => (
          <div key={`${i}-${fact}`} className={styles.memoryChip}>
            <Brain size={14} />
            <span>
              Saved to memory: <strong>{fact}</strong>
            </span>
          </div>
        ))}

        {message.images && message.images.length > 0 && (
          <div className={styles.shots}>
            {message.images.map((img) => (
              <ShotCard key={img.id} img={img} />
            ))}
          </div>
        )}

        {message.sources && message.sources.length > 0 && <SourceCards sources={message.sources} fallbackDate={message.createdAt} />}

        {message.status === "stopped" && <div className={styles.stopped}>Stopped</div>}

        {message.status === "error" && (
          <div className={styles.errorBox} role="alert">
            <AlertTriangle size={17} className={styles.errorIcon} />
            <div className={styles.errorText}>
              <strong>
                {message.errorCode === "OUT_OF_CREDITS"
                  ? "Smith is resting"
                  : message.errorCode === "DAILY_LIMIT"
                    ? "Daily limit reached"
                    : message.errorCode === "MAINTENANCE"
                      ? "Smith is updating"
                      : "That didn't go through"}
              </strong>
              <span>{message.error}</span>
            </div>
            {!NO_RETRY_CODES.includes(message.errorCode ?? "") && isLast && !busy && (
              <Button size="sm" variant="outline" onClick={() => onRegenerate(message.id)}>
                <RefreshCw /> Try again
              </Button>
            )}
          </div>
        )}

        {cards.length >= 2 && <FlashcardsDialog open={cardsOpen} onOpenChange={setCardsOpen} cards={cards} />}

        {finished && message.incomplete && isLast && !busy && message.status !== "error" && (
          <div className={styles.continueRow}>
            <Button size="sm" variant="outline" shape="pill" onClick={onContinue}>
              <ChevronsRight /> Continue writing
            </Button>
            <span className={styles.continueNote}>This reply hit the length limit.</span>
          </div>
        )}

        {finished && hasContent && (
          <div className={`${styles.actions} ${isLast ? styles.actionsPersist : ""}`}>
            <IconButtonTip label={copied ? "Copied" : "Copy"} onClick={handleCopy}>
              {copied ? <Check /> : <Copy />}
            </IconButtonTip>
            <SaveToNotebook message={message} onOpenNotebooks={onOpenNotebooks} />
            <SaveAsFile content={message.content} />
            {speechSupported && (
              <IconButtonTip
                label={speaking ? "Stop reading" : "Read aloud"}
                pressed={speaking}
                onClick={() => (speaking ? onStopSpeaking() : onSpeak(message.id, message.content))}
              >
                {speaking ? <VolumeX /> : <Volume2 />}
              </IconButtonTip>
            )}
            {onBranch && !busy && (
              <IconButtonTip label="Branch into a new chat" onClick={() => onBranch(message.id)}>
                <GitBranch />
              </IconButtonTip>
            )}
            {isLast && !busy && (
              <IconButtonTip label="Regenerate" onClick={() => onRegenerate(message.id)}>
                <RefreshCw />
              </IconButtonTip>
            )}
            <IconButtonTip
              label={rated ? "Thanks for the feedback" : "Good answer"}
              pressed={message.feedback === "up"}
              disabled={rated}
              onClick={() => {
                setAskReason(false);
                onRate(message.id, "up");
              }}
            >
              <ThumbsUp />
            </IconButtonTip>
            <IconButtonTip
              label={rated ? "Thanks for the feedback" : "Not a good answer"}
              pressed={message.feedback === "down" || askReason}
              disabled={rated}
              onClick={() => setAskReason((v) => !v)}
            >
              <ThumbsDown />
            </IconButtonTip>
            {message.mode === "deep" && (
              <span className={styles.modeTag}>
                <Sparkles size={12} /> Deep
              </span>
            )}
            {message.mode === "code" && (
              <span className={styles.modeTag}>
                <Code2 size={12} /> Code
              </span>
            )}
          </div>
        )}

        {finished && hasContent && askReason && !rated && (
          <div className={styles.reasonRow} role="group" aria-label="What went wrong?">
            <span className={styles.reasonLabel}>What went wrong?</span>
            {REASONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className={styles.quickChip}
                onClick={() => {
                  setAskReason(false);
                  onRate(message.id, "down", r.id);
                }}
              >
                {r.label}
              </button>
            ))}
            <button
              type="button"
              className={styles.quickChip}
              onClick={() => {
                setAskReason(false);
                onRate(message.id, "down", "wrong");
                void sendSupportMessage("bug", `[Reported answer]\nSmith replied:\n${message.content.slice(0, 1500)}`)
                  .then(() => toast.success("Reported. The Smith team will look at this answer."))
                  .catch(() => toast.error("Couldn't send the report."));
              }}
            >
              Report this answer to the team
            </button>
            <button
              type="button"
              className={`${styles.quickChip} ${styles.quickChipQuiet}`}
              onClick={() => {
                setAskReason(false);
                onRate(message.id, "down");
              }}
            >
              Skip
            </button>
          </div>
        )}

        {finished && hasContent && isLast && !busy && message.status === "done" && !message.incomplete && (
          <div className={styles.quickRow} role="group" aria-label="Change this answer">
            {QUICK_ACTIONS.map((a) => (
              <button key={a.id} type="button" className={styles.quickChip} onClick={() => onQuickAction(a.id, a.text)}>
                {a.label}
              </button>
            ))}
            {RESEARCH_ACTIONS.filter((a) => educational || a.id !== "timeline").map((a) => (
              <button key={a.id} type="button" className={styles.quickChip} onClick={() => onQuickAction(a.id, a.text)}>
                {a.id === "factcheck" ? <ScanSearch size={13} /> : a.id === "timeline" ? <ListTree size={13} /> : <BookOpen size={13} />} {a.label}
              </button>
            ))}
            {educational && (
              <button type="button" className={styles.quickChip} onClick={() => onQuickAction(STUDY_ACTION.id, STUDY_ACTION.text)}>
                <GraduationCap size={13} /> {STUDY_ACTION.label}
              </button>
            )}
            {educational && cards.length >= 2 && (
              <button type="button" className={styles.quickChip} onClick={() => setCardsOpen(true)}>
                <GraduationCap size={13} /> Practise {cards.length} cards
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={styles.quickChip}>
                  <Languages size={13} /> Translate <ChevronDown size={12} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top">
                {TRANSLATE_TO.map((lang) => (
                  <DropdownMenuItem
                    key={lang}
                    onSelect={() => onQuickAction("translate", `Translate your last answer into ${lang}.`)}
                  >
                    {lang}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </div>
  );
};


const shortDate = (value: string | number) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
};

/** Clickable cards for the pages Smith used: where it came from, what it said, and when Smith checked it. */
const SourceCards = ({ sources, fallbackDate }: { sources: NonNullable<Message["sources"]>; fallbackDate: number }) => {
  const [all, setAll] = useState(false);
  const shown = all ? sources : sources.slice(0, 3);
  return (
    <div className={styles.sources}>
      <span className={styles.sourcesLabel}>Sources</span>
      <div className={styles.sourceCards}>
        {shown.map((s, i) => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className={styles.sourceCard} title={s.title}>
            <span className={styles.sourceCardTop}>
              <span className={styles.sourceIndex}>{i + 1}</span>
              <span className={styles.sourceHost}>{hostnameOf(s.url)}</span>
            </span>
            <strong className={styles.sourceTitle}>{s.title}</strong>
            {s.snippet && <span className={styles.sourceSnippet}>{s.snippet}</span>}
            <span className={styles.sourceDate}>Checked {shortDate(s.checked ?? fallbackDate)}</span>
          </a>
        ))}
      </div>
      {sources.length > 3 && (
        <button type="button" className={styles.sourceMore} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${sources.length} sources`}
        </button>
      )}
    </div>
  );
};

const firstLine = (text: string) => text.replace(/[#*_`>\[\]]/g, "").split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 80) ?? "Saved answer";

/** Saves a reply, with its sources, into one of the person's research notebooks. */
const SaveToNotebook = ({ message, onOpenNotebooks }: { message: Message; onOpenNotebooks?: () => void }) => {
  const { notebooks } = useWorkspace();
  const save = (notebookId: string, name: string) => {
    workspace.addEntry(notebookId, {
      kind: "answer",
      title: firstLine(message.content),
      text: message.content,
      sources: message.sources?.map((x) => ({ url: x.url, title: x.title, snippet: x.snippet })),
    });
    toast.success(`Saved to ${name}`);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Save to a notebook" title="Save to a notebook">
          <BookmarkPlus />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top">
        {notebooks.slice(0, 8).map((n) => (
          <DropdownMenuItem key={n.id} onSelect={() => save(n.id, n.name)}>
            {n.name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onSelect={() => {
            const name = firstLine(message.content).slice(0, 40);
            save(workspace.addNotebook(name), name);
          }}
        >
          <Plus size={14} /> New notebook
        </DropdownMenuItem>
        {onOpenNotebooks && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenNotebooks}>
              <BookOpen size={14} /> Open notebooks
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const SaveAsFile = ({ content }: { content: string }) => {
  const hasTable = useMemo(() => tablesIn(content).length > 0, [content]);
  const run = (fn: () => unknown) => {
    try {
      Promise.resolve(fn()).catch(() => toast.error("Couldn't make that file."));
    } catch {
      toast.error("Couldn't make that file.");
    }
  };
  const title = titleFor(content);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Download this answer as a file" title="Download as a file">
          <Download />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top">
        <DropdownMenuItem onSelect={() => run(() => downloadPdf(title, content))}>PDF document (.pdf)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadPdf(title, content))}>PDF document (.pdf)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadDocx(title, content))}>Word document (.docx)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadXlsx(title, content))}>Excel sheet (.xlsx){hasTable ? "" : " · lines"}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadPptx(title, content))}>PowerPoint (.pptx)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadMarkdown(title, content))}>Markdown (.md)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run(() => downloadText(title, content))}>Plain text (.txt)</DropdownMenuItem>
        {hasTable && <DropdownMenuItem onSelect={() => run(() => downloadCsv(title, content))}>CSV table (.csv)</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const ShotCard = ({ img }: { img: { id: string; dataUrl: string; caption: string } }) => {
  const [open, setOpen] = useState(false);
  const drawn = img.caption.startsWith("Drawn by Smith");
  return (
    <figure className={`${styles.shot} ${open ? styles.shotOpen : ""}`}>
      <button type="button" className={styles.shotButton} onClick={() => setOpen((v) => !v)} aria-label={open ? "Show smaller" : (drawn ? "Show the picture larger" : `Show the screenshot of ${img.caption} larger`)}>
        <img src={img.dataUrl} alt={drawn ? img.caption : `Screenshot of ${img.caption}`} className={styles.shotImg} />
      </button>
      <figcaption className={styles.shotCaption}>
        <span>{img.caption}</span>
        {drawn && (
          <button type="button" className={styles.shotEdit} onClick={() => openPhotoStudio(img.dataUrl)}>
            Edit
          </button>
        )}
        <a href={img.dataUrl} download={`${img.caption.replace(/[^a-z0-9]+/gi, "-").slice(0, 40) || "screenshot"}.jpg`}>
          Save
        </a>
      </figcaption>
    </figure>
  );
};

export const ChatMessage = memo((props: ChatMessageProps) =>
  props.message.role === "user" ? (
    <UserMessage message={props.message} busy={props.busy} onEdit={props.onEdit} onRemember={props.onRemember} />
  ) : (
    <AssistantMessage {...props} />
  ),
);

ChatMessage.displayName = "ChatMessage";
