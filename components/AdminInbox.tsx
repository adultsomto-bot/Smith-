import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bug, Check, CheckCheck, CornerDownRight, Heart, Lightbulb, MessageCircleQuestion, RotateCcw, Send, Trash2 } from "lucide-react";
import { adminInbox, adminInboxAction, type AdminInboxItem, INBOX_ACTIONS } from "../endpoints/admin_POST.schema";
import { fmtDateTime, nf, timeAgo } from "../helpers/adminFormat";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Textarea } from "./Textarea";
import { AdminCard, Avatar, Chip, EmptyNote, ErrorNote, LoadingBlock } from "./AdminUi";
import styles from "./AdminInbox.module.css";

type Filter = "all" | "new" | "resolved";
type Action = (typeof INBOX_ACTIONS)[number];

const CATEGORY: Record<string, { label: string; icon: React.ReactNode }> = {
  idea: { label: "Idea", icon: <Lightbulb size={14} /> },
  bug: { label: "Problem", icon: <Bug size={14} /> },
  question: { label: "Question", icon: <MessageCircleQuestion size={14} /> },
  praise: { label: "Praise", icon: <Heart size={14} /> },
};

export const AdminInbox = () => {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setPage(1), [filter]);

  const query = useQuery({
    queryKey: ["admin", "inbox", filter, page],
    queryFn: () => adminInbox({ filter, page }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const act = useMutation({
    mutationFn: (v: { id: number; action: Action; reply?: string }) => adminInboxAction(v.id, v.action, v.reply),
    onSuccess: (_d, v) => {
      setError(null);
      void qc.invalidateQueries({ queryKey: ["admin"] });
      if (v.action === "reply") {
        toast.success("Reply sent. The person sees it next time they open Smith.");
        setReplyingId(null);
        setReplyText("");
      }
      if (v.action === "delete") {
        toast.success("Message deleted");
        setConfirmDelete(null);
      }
    },
    onError: (err) => setError(err instanceof Error ? err.message : "That didn't work. Please try again."),
  });

  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const startReply = (m: AdminInboxItem) => {
    setReplyingId(m.id);
    setReplyText(m.adminReply ?? "");
    setConfirmDelete(null);
    if (m.status === "new") act.mutate({ id: m.id, action: "read" });
  };

  return (
    <AdminCard
      title="Messages from users"
      subtitle={data ? `${nf.format(data.counts.new)} new · ${nf.format(data.counts.all)} in total` : "Ideas, problems and questions sent from Smith"}
    >
      <div className={styles.chips} role="group" aria-label="Filter messages">
        <Chip active={filter === "all"} onClick={() => setFilter("all")}>
          All{data ? ` (${data.counts.all})` : ""}
        </Chip>
        <Chip active={filter === "new"} onClick={() => setFilter("new")}>
          New{data ? ` (${data.counts.new})` : ""}
        </Chip>
        <Chip active={filter === "resolved"} onClick={() => setFilter("resolved")}>
          Answered or done{data ? ` (${data.counts.resolved})` : ""}
        </Chip>
      </div>

      {error && <ErrorNote message={error} />}
      {query.isError && !data && <ErrorNote message="Couldn't load messages." onRetry={() => void query.refetch()} />}
      {!data && !query.isError && <LoadingBlock label="Loading messages…" />}
      {data && data.items.length === 0 && (
        <EmptyNote>
          {filter === "new" ? "No new messages. You're all caught up." : "No messages yet. They appear here when people use “Message the developer” in Smith."}
        </EmptyNote>
      )}

      {data && data.items.length > 0 && (
        <ul className={`${styles.list} ${query.isFetching ? styles.fetching : ""}`}>
          {data.items.map((m) => {
            const cat = CATEGORY[m.category] ?? CATEGORY.idea;
            const isNew = m.status === "new";
            return (
              <li key={m.id} className={`${styles.item} ${isNew ? styles.itemNew : ""}`}>
                <div className={styles.head}>
                  <Avatar name={m.name} size={38} />
                  <span className={styles.who}>
                    <strong>{m.name}</strong>
                    <small>{m.email || "Deleted account"}</small>
                  </span>
                  <span className={styles.when} title={fmtDateTime(m.createdAt)}>
                    {timeAgo(m.createdAt)}
                  </span>
                </div>
                <div className={styles.tags}>
                  <span className={styles.tag}>
                    {cat.icon} {cat.label}
                  </span>
                  {isNew && <span className={styles.tagNew}>New</span>}
                  {m.status === "resolved" && (
                    <span className={styles.tagDone}>
                      <CheckCheck size={13} /> {m.adminReply ? "Answered" : "Done"}
                    </span>
                  )}
                </div>
                <p className={styles.body}>{m.body}</p>

                {m.adminReply && replyingId !== m.id && (
                  <div className={styles.reply}>
                    <CornerDownRight size={15} aria-hidden="true" />
                    <div>
                      <strong>Your reply{m.repliedAt ? ` · ${timeAgo(m.repliedAt)}` : ""}</strong>
                      <p>{m.adminReply}</p>
                    </div>
                  </div>
                )}

                {replyingId === m.id && (
                  <div className={styles.compose}>
                    <Textarea
                      value={replyText}
                      maxLength={2000}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply to ${m.name.split(" ")[0]}…`}
                      aria-label={`Reply to ${m.name}`}
                      rows={3}
                      className={styles.textarea}
                    />
                    <div className={styles.composeButtons}>
                      <Button variant="ghost" size="sm" shape="pill" onClick={() => setReplyingId(null)}>
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        shape="pill"
                        disabled={replyText.trim().length < 2 || act.isPending}
                        onClick={() => act.mutate({ id: m.id, action: "reply", reply: replyText.trim() })}
                      >
                        <Send size={14} /> Send reply
                      </Button>
                    </div>
                  </div>
                )}

                <div className={styles.actions}>
                  {replyingId !== m.id && (
                    <Button variant="outline" size="sm" shape="pill" onClick={() => startReply(m)}>
                      <Send size={14} /> {m.adminReply ? "Edit reply" : "Reply"}
                    </Button>
                  )}
                  {isNew && (
                    <Button variant="ghost" size="sm" shape="pill" onClick={() => act.mutate({ id: m.id, action: "read" })}>
                      <Check size={14} /> Mark read
                    </Button>
                  )}
                  {m.status === "resolved" ? (
                    <Button variant="ghost" size="sm" shape="pill" onClick={() => act.mutate({ id: m.id, action: "reopen" })}>
                      <RotateCcw size={14} /> Reopen
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" shape="pill" onClick={() => act.mutate({ id: m.id, action: "resolve" })}>
                      <CheckCheck size={14} /> Mark done
                    </Button>
                  )}
                  {confirmDelete === m.id ? (
                    <Button
                      variant="destructive"
                      size="sm"
                      shape="pill"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ id: m.id, action: "delete" })}
                    >
                      <Trash2 size={14} /> Yes, delete
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      shape="pill"
                      className={styles.danger}
                      onClick={() => setConfirmDelete(m.id)}
                      aria-label="Delete message"
                    >
                      <Trash2 size={14} />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data && totalPages > 1 && (
        <div className={styles.pager}>
          <Button variant="outline" size="sm" shape="pill" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className={styles.pageInfo}>
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" size="sm" shape="pill" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </AdminCard>
  );
};

