import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Camera,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  Mic,
  Phone,
  Paperclip,
  Sparkles,
  Square,
  Video,
  Zap,
} from "lucide-react";
import type { Attachment, SmithSettings } from "../helpers/useSmithStore";
import { processFile } from "../helpers/smithFiles";
import { isVideoFile, videoToFrames } from "../helpers/videoFrames";
import { useMediaQuery } from "../helpers/useMediaQuery";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { AttachmentChip } from "./AttachmentChip";
import { Spinner } from "./Spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./DropdownMenu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./Tooltip";
import styles from "./Composer.module.css";

const MODES = [
  { id: "fast", label: "Fast", hint: "Quick answers for everyday questions", icon: Zap },
  { id: "deep", label: "Deep", hint: "Slower, for hard problems and careful reasoning", icon: Sparkles },
  { id: "code", label: "Code", hint: "Best for programming. Smith writes, runs and tests Python", icon: Code2 },
] as const;

const MAX_ATTACHMENTS = 6;
const MAX_TEXT = 40_000;
const DRAFT_KEY = "smith:draft:v1";
const FILE_ACCEPT =
  "application/pdf,.pdf,text/*,.txt,.md,.csv,.tsv,.json,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.cs,.go,.rs,.rb,.php,.swift,.kt,.html,.css,.sql,.sh,.yaml,.yml,.xml,.log,.docx,.xlsx,.pptx";

function readDraft(): string {
  try {
    return (localStorage.getItem(DRAFT_KEY) ?? "").slice(0, MAX_TEXT);
  } catch {
    return "";
  }
}

function writeDraft(value: string) {
  try {
    if (value) localStorage.setItem(DRAFT_KEY, value);
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // storage can be unavailable; the draft just isn't kept
  }
}

export interface ComposerHandle {
  focus: () => void;
  addFiles: (files: File[]) => void;
  fill: (text: string) => void;
}

interface ComposerProps {
  settings: SmithSettings;
  onChangeSettings: (patch: Partial<SmithSettings>) => void;
  isStreaming: boolean;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  dictationSupported: boolean;
  listening: boolean;
  startDictation: (
    onTranscript: (finalText: string, interim: string) => void,
    onProblem?: (message: string) => void,
  ) => boolean;
  stopDictation: () => void;
  /** True while a finished phrase is being turned into text. */
  transcribing?: boolean;
  /** Opens the hands-free voice call. Left out when this device can't do voice. */
  onStartCall?: () => void;
  onOpenPrompts?: () => void;
  /** Messages the person can still send today, or null when the owner set no limit. */
  messagesLeft?: number | null;
}

export const Composer = forwardRef<ComposerHandle, ComposerProps>(
  (
    {
      settings,
      onChangeSettings,
      isStreaming,
      onSend,
      onStop,
      dictationSupported,
      listening,
      startDictation,
      stopDictation,
      transcribing,
      onStartCall,
      onOpenPrompts,
      messagesLeft,
    },
    ref,
  ) => {
    // An unsent message survives the phone closing the page while a photo is being picked.
    const [text, setText] = useState(readDraft);
    const [attachments, setAttachments] = useState<Attachment[]>([]);
    const [processing, setProcessing] = useState(0);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const dictationBaseRef = useRef("");
    const attachmentsRef = useRef(attachments);
    attachmentsRef.current = attachments;
    const touchFirst = useMediaQuery("(pointer: coarse)");

    const resize = useCallback(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
    }, []);

    useEffect(resize, [text, resize]);
    useEffect(() => writeDraft(text), [text]);

    const addFiles = useCallback(async (input: File[]) => {
      if (input.length === 0) return;
      let files = input;
      if (input.some(isVideoFile)) {
        // Smith looks at a few still frames of a video (no sound). They are cut on this device.
        const space = MAX_ATTACHMENTS - attachmentsRef.current.length;
        const videos = input.filter(isVideoFile);
        const others = input.filter((f) => !isVideoFile(f));
        const perVideo = Math.max(1, Math.min(6, Math.floor(Math.max(space - others.length, 1) / videos.length)));
        setProcessing((n) => n + 1);
        const out: File[] = [...others];
        try {
          for (const v of videos) {
            try {
              out.push(...(await videoToFrames(v, perVideo)));
              toast("Smith will look at key moments from your video (no sound).");
            } catch {
              toast.error("Couldn't read that video. Try a shorter clip, or send a photo instead.");
            }
          }
        } finally {
          setProcessing((n) => n - 1);
        }
        files = out;
        if (files.length === 0) return;
      }
      const room = MAX_ATTACHMENTS - attachmentsRef.current.length;
      if (room <= 0) {
        toast.error(`You can attach up to ${MAX_ATTACHMENTS} files at a time.`);
        return;
      }
      const accepted = files.slice(0, room);
      if (files.length > room) toast(`Only the first ${room} file${room === 1 ? "" : "s"} were added.`);
      setProcessing((n) => n + accepted.length);
      // One at a time: decoding several big photos together can run a phone out of memory.
      for (const file of accepted) {
        try {
          const attachment = await processFile(file);
          setAttachments((prev) => (prev.length >= MAX_ATTACHMENTS ? prev : [...prev, attachment]));
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't read that file.");
        } finally {
          setProcessing((n) => n - 1);
        }
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => textareaRef.current?.focus(),
        addFiles: (files) => void addFiles(files),
        fill: (value) => {
          setText(value);
          requestAnimationFrame(() => {
            const el = textareaRef.current;
            el?.focus();
            el?.setSelectionRange(value.length, value.length);
          });
        },
      }),
      [addFiles],
    );

    const canSend = !isStreaming && processing === 0 && (text.trim().length > 0 || attachments.length > 0);

    const submit = () => {
      if (!canSend) return;
      if (listening) stopDictation();
      onSend(text, attachments);
      setText("");
      setAttachments([]);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !touchFirst) {
        e.preventDefault();
        submit();
      }
    };

    const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        e.preventDefault();
        void addFiles(files);
      }
    };

    const toggleDictation = () => {
      if (listening) {
        stopDictation();
        return;
      }
      dictationBaseRef.current = text && !/\s$/.test(text) ? `${text} ` : text;
      const started = startDictation(
        (finalText, interim) => {
          setText((dictationBaseRef.current + finalText + interim).slice(0, MAX_TEXT));
        },
        (message) => toast.error(message),
      );
      if (!started) toast.error("Voice input isn't available in this browser.");
    };

    const activeMode = MODES.find((m) => m.id === settings.mode) ?? MODES[0];
    const ActiveIcon = activeMode.icon;

    return (
      <div className={styles.wrap}>
        <div className={`${styles.box} ${listening ? styles.boxListening : ""}`}>
          {(attachments.length > 0 || processing > 0) && (
            <div className={styles.attachments}>
              {attachments.map((a) => (
                <AttachmentChip
                  key={a.id}
                  attachment={a}
                  onRemove={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                />
              ))}
              {processing > 0 && (
                <div className={styles.processing} role="status">
                  <Spinner size="sm" />
                  <span>Reading…</span>
                </div>
              )}
            </div>
          )}

          {!isStreaming &&
            processing === 0 &&
            !text.trim() &&
            attachments.some((a) => a.kind === "pdf" || a.kind === "image") && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "0 12px 6px" }}>
                {(attachments.some((a) => a.kind === "pdf")
                  ? [
                      ["Summarise", "Summarise this document clearly."],
                      ["Key points", "List the key points, numbers, dates and names in this document."],
                      ["Explain simply", "Explain what this document says in very simple words."],
                      ["Quiz me", "Make 5 quiz questions with answers from this document."],
                    ]
                  : [
                      ["What is this?", "What does this image show? Explain it in detail."],
                      ["Extract text", "Read out all the text in this image exactly."],
                      ["Solve it", "Solve the problem in this image step by step."],
                      ["Translate", "Translate all the text in this image into English."],
                    ]
                ).map(([label, prompt]) => (
                  <button
                    key={label}
                    type="button"
                    className={styles.chip}
                    onClick={() => {
                      onSend(prompt, attachments);
                      setText("");
                      setAttachments([]);
                    }}
                  >
                    <span className={styles.chipLabel}>{label}</span>
                  </button>
                ))}
              </div>
            )}

          <Textarea
            ref={textareaRef}
            variant="clear"
            disableResize
            rows={1}
            value={text}
            maxLength={MAX_TEXT}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={listening ? (transcribing ? "Turning your voice into text…" : "Listening… speak now") : "Message Smith"}
            aria-label="Message Smith"
            className={styles.textarea}
          />

          <div className={styles.toolbar}>
            <div className={styles.tools}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-md" shape="pill" aria-label="Attach a photo or file">
                    <Paperclip />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top" className={styles.menu}>
                  <DropdownMenuItem onSelect={() => cameraInputRef.current?.click()} className={styles.modeItem}>
                    <Camera size={16} className={styles.modeIcon} />
                    <span className={styles.modeText}>
                      <strong>Camera</strong>
                      <small>Take a photo for Smith to read, solve or edit</small>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => videoInputRef.current?.click()} className={styles.modeItem}>
                    <Video size={16} className={styles.modeIcon} />
                    <span className={styles.modeText}>
                      <strong>Record video</strong>
                      <small>Smith looks at key moments (no sound)</small>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => imageInputRef.current?.click()} className={styles.modeItem}>
                    <ImageIcon size={16} className={styles.modeIcon} />
                    <span className={styles.modeText}>
                      <strong>Photo or image</strong>
                      <small>Smith reads text, solves problems and explains pictures</small>
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => fileInputRef.current?.click()} className={styles.modeItem}>
                    <FileText size={16} className={styles.modeIcon} />
                    <span className={styles.modeText}>
                      <strong>PDF or text file</strong>
                      <small>Documents, notes and code files</small>
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {/* Always in the page (not hidden with display:none), so phones open the picker reliably. */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                className={styles.fileInput}
                onChange={(e) => {
                  const input = e.currentTarget;
                  const files = Array.from(input.files ?? []);
                  void addFiles(files).finally(() => {
                    input.value = "";
                  });
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                tabIndex={-1}
                aria-hidden="true"
                className={styles.fileInput}
                onChange={(e) => {
                  const input = e.currentTarget;
                  const files = Array.from(input.files ?? []);
                  void addFiles(files).finally(() => {
                    input.value = "";
                  });
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                capture="environment"
                tabIndex={-1}
                aria-hidden="true"
                className={styles.fileInput}
                onChange={(e) => {
                  const input = e.currentTarget;
                  const files = Array.from(input.files ?? []);
                  void addFiles(files).finally(() => {
                    input.value = "";
                  });
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept={FILE_ACCEPT}
                multiple
                tabIndex={-1}
                aria-hidden="true"
                className={styles.fileInput}
                onChange={(e) => {
                  const input = e.currentTarget;
                  const files = Array.from(input.files ?? []);
                  void addFiles(files).finally(() => {
                    input.value = "";
                  });
                }}
              />

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-pressed={settings.webSearch}
                    onClick={() => onChangeSettings({ webSearch: !settings.webSearch })}
                    className={`${styles.chip} ${settings.webSearch ? styles.chipOn : ""}`}
                  >
                    <Globe size={15} />
                    <span className={styles.chipLabel}>Search</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  {settings.webSearch ? "Web search is on" : "Web search is off"}
                </TooltipContent>
              </Tooltip>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={`${styles.chip} ${settings.mode === "code" ? styles.chipOn : ""}`}
                    aria-label={`Mode: ${activeMode.label}`}
                  >
                    <ActiveIcon size={15} />
                    <span className={styles.chipLabel}>{activeMode.label}</span>
                    <ChevronDown size={13} className={styles.caret} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top" className={styles.menu}>
                  <DropdownMenuLabel>How hard should Smith think?</DropdownMenuLabel>
                  {MODES.map(({ id, label, hint, icon: Icon }) => (
                    <DropdownMenuItem key={id} onSelect={() => onChangeSettings({ mode: id })} className={styles.modeItem}>
                      <Icon size={16} className={styles.modeIcon} />
                      <span className={styles.modeText}>
                        <strong>{label}</strong>
                        <small>{hint}</small>
                      </span>
                      {settings.mode === id && <Check size={15} className={styles.modeCheck} />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {onOpenPrompts && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" className={styles.chip} onClick={onOpenPrompts} aria-label="Open prompt library">
                      <LayoutGrid size={15} />
                      <span className={styles.chipLabel}>Prompts</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Ready-made prompts</TooltipContent>
                </Tooltip>
              )}
            </div>

            <div className={styles.actions}>
              {onStartCall && !listening && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-md"
                      shape="pill"
                      aria-label="Start a hands-free voice call"
                      onClick={onStartCall}
                      disabled={isStreaming}
                    >
                      <Phone />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Voice call (hands-free)</TooltipContent>
                </Tooltip>
              )}
              {dictationSupported && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-md"
                      shape="pill"
                      aria-label={listening ? "Stop dictation" : "Dictate"}
                      aria-pressed={listening}
                      onClick={toggleDictation}
                      className={listening ? styles.micOn : ""}
                    >
                      <Mic />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{listening ? "Stop dictation" : "Dictate"}</TooltipContent>
                </Tooltip>
              )}

              {isStreaming ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="icon-md"
                      shape="pill"
                      variant="secondary"
                      aria-label="Stop generating"
                      onClick={onStop}
                      className={styles.stop}
                    >
                      <Square fill="currentColor" size={13} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Stop (Esc)</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  size="icon-md"
                  shape="pill"
                  aria-label="Send message"
                  disabled={!canSend}
                  onClick={submit}
                  className={styles.send}
                >
                  <ArrowUp />
                </Button>
              )}
            </div>
          </div>
        </div>
        <p className={styles.hint}>
          {messagesLeft !== null && messagesLeft !== undefined && (
            <span className={`${styles.left} ${messagesLeft <= 3 ? styles.leftLow : ""}`}>
              {messagesLeft === 0
                ? "No messages left today. Your limit resets at midnight UTC. "
                : `${messagesLeft} message${messagesLeft === 1 ? "" : "s"} left today. `}
            </span>
          )}
          Smith can make mistakes, so double-check anything important.
          {!touchFirst && <span className={styles.keys}> · Enter to send, Shift+Enter for a new line</span>}
        </p>
      </div>
    );
  },
);

Composer.displayName = "Composer";

