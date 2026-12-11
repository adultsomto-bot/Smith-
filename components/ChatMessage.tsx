import { memo, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Brain,
  BookmarkPlus,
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
} from "lucide-react";
import type { Message } from "../helpers/useSmithStore";
import { copyToClipboard } from "../helpers/copyToClipboard";
import { toast } from "../helpers/toast";
import { SmithMark } from "./SmithMark";
import { MarkdownContent } from "./MarkdownContent";
import { AttachmentChip } from "./AttachmentChip";
import { IconButtonTip } from "./IconButtonTip";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./DropdownMenu";
import styles from "./ChatMessage.module.css";

export type QuickActionId = "shorter" | "simpler" | "detailed" | "translate";
export type FeedbackReason = "wrong" | "unhelpful" | "too_long" | "too_short" | "other";

const QUICK_ACTIONS: { id: Exclude<QuickActionId, "translate">; label: string; text: string }[] = [
  { id: "shorter", label: "Shorter", text: "Make your last answer shorter. Keep only the key points." },
  { id: "simpler", label: "Simpler", text: "Explain your last answer more simply, in plain everyday words." },
  { id: "detailed", label: "More detail", text: "Go into more detail on your last answer, with clear examples." },
];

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
  /** True while any reply is being written. */
  busy: boolean;
  speaking: boolean;
  speechSupported: boolean;
  onRegenerate: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onStopSpeaking: () => void;
  onRemember: (text: string) => void;
  onContinue: () => void;
  /** Thumbs up or down for a finished reply. */
  onRate: (id: string, rating: "up" | "down", reason?: FeedbackReason) => void;
  /** One-tap follow-ups under the latest reply (shorter, simpler, more detail, translate). */
  onQuickAction: (action: QuickActionId, text: string) => void;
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
    if (await copyToClipboard(message.content)) {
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
  busy,
  speaking,
  speechSupported,
  onRegenerate,
  onSpeak,
  onStopSpeaking,
  onContinue,
  onRate,
  onQuickAction,
}: Omit<ChatMessageProps, "onEdit" | "onRemember">) => {
  const [copied, setCopied] = useState(false);
  const [askReason, setAskReason] = useState(false);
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
    if (await copyToClipboard(message.content)) {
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

        {message.sources && message.sources.length > 0 && (
          <div className={styles.sources}>
            <span className={styles.sourcesLabel}>Sources</span>
            <div className={styles.sourceList}>
              {message.sources.map((s, i) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className={styles.sourceChip} title={s.title}>
                  <span className={styles.sourceIndex}>{i + 1}</span>
                  <span className={styles.sourceHost}>{hostnameOf(s.url)}</span>
                </a>
              ))}
            </div>
          </div>
        )}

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
            {speechSupported && (
              <IconButtonTip
                label={speaking ? "Stop reading" : "Read aloud"}
                pressed={speaking}
                onClick={() => (speaking ? onStopSpeaking() : onSpeak(message.id, message.content))}
              >
                {speaking ? <VolumeX /> : <Volume2 />}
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


const ShotCard = ({ img }: { img: { id: string; dataUrl: string; caption: string } }) => {
  const [open, setOpen] = useState(false);
  return (
    <figure className={`${styles.shot} ${open ? styles.shotOpen : ""}`}>
      <button type="button" className={styles.shotButton} onClick={() => setOpen((v) => !v)} aria-label={open ? "Show smaller" : `Show the screenshot of ${img.caption} larger`}>
        <img src={img.dataUrl} alt={`Screenshot of ${img.caption}`} className={styles.shotImg} />
      </button>
      <figcaption className={styles.shotCaption}>
        <span>{img.caption}</span>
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
