import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bug, CornerDownRight, Heart, Lightbulb, MessageCircleQuestion, Send } from "lucide-react";
import {
  getMySupportMessages,
  sendSupportMessage,
  SUPPORT_CATEGORIES,
  type SupportCategory,
} from "../endpoints/support_POST.schema";
import { toast } from "../helpers/toast";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { Spinner } from "./Spinner";
import styles from "./SupportDialog.module.css";

const CATEGORY_INFO: Record<SupportCategory, { label: string; hint: string; icon: React.ReactNode }> = {
  idea: { label: "Idea", hint: "Something Smith should do", icon: <Lightbulb size={15} /> },
  bug: { label: "Problem", hint: "Something isn't working", icon: <Bug size={15} /> },
  question: { label: "Question", hint: "Ask the developer", icon: <MessageCircleQuestion size={15} /> },
  praise: { label: "Praise", hint: "Say what you like", icon: <Heart size={15} /> },
};

const MAX = 2000;

interface SupportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the person has seen the developer's replies, so the unread badge can clear. */
  onRepliesRead: () => void;
}

export const SupportDialog = ({ open, onOpenChange, onRepliesRead }: SupportDialogProps) => {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<SupportCategory>("idea");
  const [text, setText] = useState("");

  const mine = useQuery({
    queryKey: ["support", "mine"],
    queryFn: getMySupportMessages,
    enabled: open,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  // Opening the list is what marks replies as read on the server.
  useEffect(() => {
    if (open && mine.isSuccess) onRepliesRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mine.isSuccess, mine.dataUpdatedAt]);

  const send = useMutation({
    mutationFn: () => sendSupportMessage(category, text.trim()),
    onSuccess: () => {
      setText("");
      toast.success("Sent. Thank you, the developer will read it.");
      void queryClient.invalidateQueries({ queryKey: ["support", "mine"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Couldn't send your message."),
  });

  const canSend = text.trim().length >= 5 && !send.isPending;
  const items = mine.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.dialog}>
        <DialogHeader>
          <DialogTitle>Message the developer</DialogTitle>
          <DialogDescription>
            Share an idea, report a problem or ask a question. Smith's developer, Omoha Somtochuku Victor, reads every
            message and replies here.
          </DialogDescription>
        </DialogHeader>

        <div className={styles.body}>
          <div className={styles.cats} role="radiogroup" aria-label="What is this about?">
            {SUPPORT_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                className={`${styles.cat} ${category === c ? styles.catOn : ""}`}
                onClick={() => setCategory(c)}
              >
                {CATEGORY_INFO[c].icon}
                <span>
                  <strong>{CATEGORY_INFO[c].label}</strong>
                  <small>{CATEGORY_INFO[c].hint}</small>
                </span>
              </button>
            ))}
          </div>

          <div className={styles.field}>
            <Textarea
              value={text}
              maxLength={MAX}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write your message…"
              aria-label="Your message to the developer"
              className={styles.textarea}
              rows={4}
            />
            <div className={styles.fieldFoot}>
              <span className={styles.counter}>
                {text.length}/{MAX}
              </span>
              <Button shape="pill" disabled={!canSend} onClick={() => send.mutate()}>
                {send.isPending ? <Spinner size="sm" /> : <Send size={15} />} Send
              </Button>
            </div>
          </div>

          <section className={styles.history} aria-label="Your messages">
            <h3 className={styles.historyTitle}>Your messages</h3>
            {mine.isPending ? (
              <div className={styles.note}>
                <Spinner size="sm" /> Loading…
              </div>
            ) : mine.isError ? (
              <p className={styles.note}>Couldn't load your messages. Close this and open it again to retry.</p>
            ) : items.length === 0 ? (
              <p className={styles.note}>Nothing yet. Your messages and the developer's replies will appear here.</p>
            ) : (
              <ul className={styles.list}>
                {items.map((m) => (
                  <li key={m.id} className={styles.item}>
                    <div className={styles.itemHead}>
                      <span className={styles.tag}>
                        {CATEGORY_INFO[m.category].icon} {CATEGORY_INFO[m.category].label}
                      </span>
                      <time dateTime={new Date(m.createdAt).toISOString()}>
                        {new Date(m.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </time>
                    </div>
                    <p className={styles.itemBody}>{m.body}</p>
                    {m.adminReply && (
                      <div className={styles.reply}>
                        <CornerDownRight size={15} aria-hidden="true" />
                        <div>
                          <strong>Reply from the developer</strong>
                          <p>{m.adminReply}</p>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
};

