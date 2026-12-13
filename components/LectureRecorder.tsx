import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { postTranscribe } from "../endpoints/transcribe_POST.schema";
import { saveBlob } from "../helpers/fileBuilders";
import { toast } from "../helpers/toast";
import styles from "./LectureRecorder.module.css";

const SEGMENT_MS = 40_000;
const MAX_SECONDS = 40 * 60;

const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(blob);
  });

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sends the finished transcript to Smith as a chat message. */
  onSend: (text: string) => void;
}

/** Records a class or meeting in short pieces, turns each into text as it goes, then asks Smith for notes. */
export const LectureRecorder = ({ open, onOpenChange, onSend }: Props) => {
  const [phase, setPhase] = useState<"idle" | "recording" | "finishing" | "done">("idle");
  const [seconds, setSeconds] = useState(0);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(0);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const segTimer = useRef<number | null>(null);
  const activeRef = useRef(false);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (segTimer.current) window.clearTimeout(segTimer.current);
    try {
      recRef.current?.state !== "inactive" && recRef.current?.stop();
    } catch {
      // already stopped
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void wakeRef.current?.release().catch(() => undefined);
    wakeRef.current = null;
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const transcribe = useCallback((blob: Blob, mime: string) => {
    setPending((n) => n + 1);
    chainRef.current = chainRef.current.then(async () => {
      try {
        if (blob.size < 1500) return;
        const audio = await toBase64(blob);
        const { text: heard } = await postTranscribe({ audio, mime: mime || "audio/webm" });
        const clean = heard.trim();
        if (clean) setText((t) => (t ? `${t} ${clean}` : clean));
      } catch {
        setText((t) => `${t}${t ? " " : ""}[a few seconds could not be heard]`);
      } finally {
        setPending((n) => n - 1);
      }
    });
  }, []);

  const startSegment = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || !activeRef.current) return;
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = () => {
      transcribe(new Blob(parts, { type: rec.mimeType || mime }), rec.mimeType || mime);
      if (activeRef.current) startSegment();
    };
    recRef.current = rec;
    rec.start();
    segTimer.current = window.setTimeout(() => rec.state === "recording" && rec.stop(), SEGMENT_MS);
  }, [transcribe]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      activeRef.current = true;
      setText("");
      setSeconds(0);
      setPhase("recording");
      try {
        wakeRef.current = await (navigator as any).wakeLock?.request("screen");
      } catch {
        // screen may sleep; recording continues in most browsers
      }
      startSegment();
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) void stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      toast.error("Smith needs microphone permission to record.");
    }
  };

  const stop = async () => {
    setPhase("finishing");
    cleanup();
    await chainRef.current;
    await new Promise((r) => setTimeout(r, 300));
    await chainRef.current;
    setPhase("done");
  };

  const close = (o: boolean) => {
    if (!o) {
      cleanup();
      setPhase("idle");
      setText("");
      setSeconds(0);
    }
    onOpenChange(o);
  };

  const makeNotes = () => {
    const t = text.trim();
    if (!t) return;
    onSend(
      `Here is the transcript of a recording (a lecture, class or meeting, ${clock(seconds)} long). Make clear, well-organised notes from it: a one-line summary, the key points under headings, definitions and formulas, examples, any action items or deadlines, and 5 likely exam or follow-up questions. Fix obvious speech-to-text mistakes, and say where something sounded unclear instead of guessing.\n\n"""\n${t.slice(0, 50000)}\n"""`,
    );
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={styles.content}>
        <DialogTitle>Lecture recorder</DialogTitle>
        <DialogDescription>Record a class or meeting. Smith writes it out as you go, then turns it into notes. Keep this screen open while recording.</DialogDescription>
        <div className={styles.body}>
          <div className={styles.timer} aria-live="off">{clock(seconds)}</div>
          {phase === "recording" ? (
            <Button onClick={() => void stop()}><Square size={16} /> Stop</Button>
          ) : phase === "finishing" ? (
            <Button disabled>Writing it out…</Button>
          ) : (
            <Button onClick={() => void start()}><Mic size={16} /> {phase === "done" ? "Record again" : "Start recording"}</Button>
          )}
          {pending > 0 && phase === "recording" && <p className={styles.hint}>Writing out the last part…</p>}
          <textarea
            className={styles.text}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What was said will appear here. You can fix it before making notes."
            aria-label="Transcript"
          />
          <div className={styles.row}>
            <Button onClick={makeNotes} disabled={!text.trim() || phase === "recording" || phase === "finishing"}>Make notes with Smith</Button>
            <Button variant="outline" disabled={!text.trim()} onClick={() => saveBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), "recording-transcript.txt")}>Save transcript</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
