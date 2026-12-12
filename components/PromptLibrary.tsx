import { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { useWorkspace, workspace } from "../helpers/workspace";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { PROMPT_CATEGORIES, SMITH_PROMPTS, type PromptCategory, type SmithPrompt } from "../helpers/smithPrompts";
import styles from "./PromptLibrary.module.css";

interface PromptLibraryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (prompt: SmithPrompt) => void;
}

export const PromptLibrary = ({ open, onOpenChange, onPick }: PromptLibraryProps) => {
  const [category, setCategory] = useState<PromptCategory | "all" | "mine">("all");
  const [query, setQuery] = useState("");
  const { prompts: mine } = useWorkspace();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");

  const mineAsPrompts: SmithPrompt[] = useMemo(
    () => mine.map((p) => ({ id: p.id, category: "work" as PromptCategory, title: p.title, text: p.text })),
    [mine],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = category === "mine" ? mineAsPrompts : category === "all" ? [...mineAsPrompts, ...SMITH_PROMPTS] : SMITH_PROMPTS;
    return pool.filter((p) => {
      if (category !== "all" && category !== "mine" && p.category !== category) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || p.text.toLowerCase().includes(q);
    });
  }, [category, query, mineAsPrompts]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.head}>
          <DialogTitle className={styles.title}>Prompt library</DialogTitle>
          <DialogDescription className={styles.desc}>
            Pick a starting point. It lands in your message box so you can edit it before sending.
          </DialogDescription>
          <label className={styles.search}>
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search prompts"
              aria-label="Search prompts"
              className={styles.searchInput}
            />
          </label>
          <div className={styles.tabs} role="tablist" aria-label="Categories">
            {[{ id: "all" as const, label: "All" }, { id: "mine" as const, label: `My prompts${mine.length ? ` (${mine.length})` : ""}` }, ...PROMPT_CATEGORIES].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={`${styles.tab} ${category === c.id ? styles.tabOn : ""}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          {category === "mine" && (
            <form
              className={styles.saveForm}
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                workspace.addPrompt(title, text);
                setTitle("");
                setText("");
              }}
            >
              <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Name, e.g. Refactor React component" aria-label="Prompt name" className={styles.saveInput} />
              <textarea value={text} maxLength={4000} rows={3} onChange={(e) => setText(e.target.value)} placeholder="The prompt you use often. Tap it later to reuse it." aria-label="Prompt text" className={styles.saveInput} />
              <button type="submit" className={styles.saveButton} disabled={!text.trim()}>
                <Plus size={14} /> Save prompt
              </button>
            </form>
          )}
          {visible.length === 0 ? (
            <p className={styles.empty}>{category === "mine" ? "You have not saved any prompts yet. Add one above." : "No prompts match that search."}</p>
          ) : (
            <div className={styles.grid}>
              {visible.map((p) => (
                <button key={p.id} type="button" className={styles.card} onClick={() => onPick(p)}>
                  <span className={styles.cardTop}>
                    <span className={styles.cardTitle}>{p.title}</span>
                    {p.mode === "code" && <span className={styles.badge}>Code mode</span>}
                    {p.mode === "deep" && <span className={styles.badge}>Deep</span>}
                  </span>
                  <span className={styles.cardText}>{p.text.trim()}</span>
                  {mine.some((m) => m.id === p.id) && (
                    <span
                      role="button"
                      tabIndex={0}
                      className={styles.cardDelete}
                      aria-label={`Delete ${p.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        workspace.deletePrompt(p.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.stopPropagation();
                          workspace.deletePrompt(p.id);
                        }
                      }}
                    >
                      <Trash2 size={13} /> Delete
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

