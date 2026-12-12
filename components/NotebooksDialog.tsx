import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen, Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { Switch } from "./Switch";
import { copyToClipboard } from "../helpers/copyToClipboard";
import { toast } from "../helpers/toast";
import { notebookToMarkdown, useWorkspace, workspace } from "../helpers/workspace";
import styles from "./NotebooksDialog.module.css";

interface NotebooksDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const when = (t: number) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short" });

/** Research notebooks: saved answers, sources and notes that Smith can use in later chats. */
export const NotebooksDialog = ({ open, onOpenChange }: NotebooksDialogProps) => {
  const { notebooks } = useWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [note, setNote] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) {
      setOpenId(null);
      setConfirmDelete(false);
    }
  }, [open]);

  const book = notebooks.find((n) => n.id === openId) ?? null;

  const create = () => {
    const id = workspace.addNotebook(newName);
    setNewName("");
    setOpenId(id);
  };

  const addNote = () => {
    if (!book || !note.trim()) return;
    workspace.addEntry(book.id, { kind: "note", title: note.trim().split("\n")[0].slice(0, 80), text: note.trim() });
    setNote("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.head}>
          {book && (
            <button type="button" className={styles.back} onClick={() => { setOpenId(null); setConfirmDelete(false); }} aria-label="Back to all notebooks">
              <ArrowLeft size={18} />
            </button>
          )}
          <div className={styles.headText}>
            <DialogTitle className={styles.title}>{book ? book.name : "Research notebooks"}</DialogTitle>
            <DialogDescription className={styles.desc}>
              {book ? `${book.entries.length} saved ${book.entries.length === 1 ? "item" : "items"}. Kept on this device.` : "Save answers, sources and notes here. Notebooks you switch on are shared with Smith in every chat."}
            </DialogDescription>
          </div>
        </div>

        <div className={styles.body}>
          {!book && (
            <>
              <div className={styles.createRow}>
                <Input
                  value={newName}
                  maxLength={60}
                  placeholder="New notebook name"
                  aria-label="New notebook name"
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && create()}
                />
                <Button shape="pill" onClick={create}>
                  <Plus /> Create
                </Button>
              </div>
              {notebooks.length === 0 ? (
                <p className={styles.empty}>
                  <BookOpen size={22} />
                  No notebooks yet. Create one, or tap the bookmark under any Smith answer to save it here with its sources.
                </p>
              ) : (
                <ul className={styles.list}>
                  {notebooks.map((n) => (
                    <li key={n.id}>
                      <button type="button" className={styles.bookCard} onClick={() => setOpenId(n.id)}>
                        <span className={styles.bookName}>{n.name}</span>
                        <span className={styles.bookMeta}>
                          {n.entries.length} {n.entries.length === 1 ? "item" : "items"} · {n.useInChat ? "Smith can use it" : "Private"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {book && (
            <>
              <div className={styles.useRow}>
                <span>
                  <strong>Let Smith use this notebook</strong>
                  <span className={styles.hint}>Smith reads the saved items when they help with your question.</span>
                </span>
                <Switch checked={book.useInChat} onCheckedChange={(v) => workspace.setNotebookUse(book.id, v)} aria-label="Let Smith use this notebook" />
              </div>

              <div className={styles.noteBox}>
                <Textarea value={note} rows={3} maxLength={4000} placeholder="Write a note, idea or question to keep" aria-label="New note" onChange={(e) => setNote(e.target.value)} />
                <Button size="sm" shape="pill" disabled={!note.trim()} onClick={addNote}>
                  <Plus /> Add note
                </Button>
              </div>

              {book.entries.length === 0 ? (
                <p className={styles.empty}>Nothing saved yet. Tap the bookmark under an answer to add it.</p>
              ) : (
                <ul className={styles.list}>
                  {book.entries.map((e) => {
                    const isOpen = expanded === e.id;
                    return (
                      <li key={e.id} className={styles.entry}>
                        <button type="button" className={styles.entryHead} onClick={() => setExpanded(isOpen ? null : e.id)} aria-expanded={isOpen}>
                          <span className={styles.entryTitle}>{e.title}</span>
                          <span className={styles.bookMeta}>{e.kind === "note" ? "Note" : "Answer"} · {when(e.createdAt)}</span>
                        </button>
                        <p className={isOpen ? styles.entryText : `${styles.entryText} ${styles.clamp}`}>{e.text}</p>
                        {isOpen && e.sources && e.sources.length > 0 && (
                          <ul className={styles.sources}>
                            {e.sources.map((s) => (
                              <li key={s.url}>
                                <a href={s.url} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink size={12} /> {s.title}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className={styles.entryActions}>
                          <button type="button" onClick={async () => ((await copyToClipboard(e.text)) ? toast.success("Copied") : toast.error("Couldn't copy"))}>
                            <Copy size={13} /> Copy
                          </button>
                          <button type="button" onClick={() => workspace.deleteEntry(book.id, e.id)}>
                            <Trash2 size={13} /> Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className={styles.footer}>
                <Button
                  variant="outline"
                  size="sm"
                  shape="pill"
                  onClick={async () => ((await copyToClipboard(notebookToMarkdown(book))) ? toast.success("Notebook copied as text") : toast.error("Couldn't copy"))}
                >
                  <Copy /> Copy as text
                </Button>
                {confirmDelete ? (
                  <Button
                    size="sm"
                    shape="pill"
                    variant="destructive"
                    onClick={() => {
                      workspace.deleteNotebook(book.id);
                      setOpenId(null);
                      setConfirmDelete(false);
                    }}
                  >
                    Yes, delete it
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" shape="pill" onClick={() => setConfirmDelete(true)}>
                    <Trash2 /> Delete notebook
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
