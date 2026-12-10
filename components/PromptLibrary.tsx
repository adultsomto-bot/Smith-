import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { PROMPT_CATEGORIES, SMITH_PROMPTS, type PromptCategory, type SmithPrompt } from "../helpers/smithPrompts";
import styles from "./PromptLibrary.module.css";

interface PromptLibraryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (prompt: SmithPrompt) => void;
}

export const PromptLibrary = ({ open, onOpenChange, onPick }: PromptLibraryProps) => {
  const [category, setCategory] = useState<PromptCategory | "all">("all");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SMITH_PROMPTS.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || p.text.toLowerCase().includes(q);
    });
  }, [category, query]);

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
            {[{ id: "all" as const, label: "All" }, ...PROMPT_CATEGORIES].map((c) => (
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
          {visible.length === 0 ? (
            <p className={styles.empty}>No prompts match that search.</p>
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
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

