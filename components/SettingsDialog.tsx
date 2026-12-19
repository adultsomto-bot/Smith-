import { useState } from "react";
import { Brain, Download, Plus, Trash2, Upload } from "lucide-react";
import { applyBackupTools, downloadBackup, parseBackup, parseBackupTools } from "../helpers/chatBackup";
import { loadA11y, saveA11y, type A11y } from "../helpers/a11yPrefs";
import { StorageUsage } from "./StorageUsage";
import { SharedLinksList } from "./SharedLinksList";
import { toast } from "../helpers/toast";
import type { Conversation } from "../helpers/useSmithStore";
import { EXPLAIN_IN, PERSONAS, type SmithSettings } from "../helpers/useSmithStore";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { Switch } from "./Switch";
import { ToggleGroup, ToggleGroupItem } from "./ToggleGroup";
import { IconButtonTip } from "./IconButtonTip";
import { postDeleteAccount } from "../endpoints/auth/delete_account_POST.schema";
import styles from "./SettingsDialog.module.css";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: SmithSettings;
  onChange: (patch: Partial<SmithSettings>) => void;
  onAddMemory: (text: string) => void;
  onRemoveMemory: (id: string) => void;
  onClearChats: () => void;
  chatCount: number;
  conversations?: Conversation[];
  onRestoreChats?: (chats: Conversation[]) => void;
  speechSupported: boolean;
  onOpenNotebooks?: () => void;
  onOpenProjects?: () => void;
}

const MAX_INSTRUCTIONS = 2000;

const RULE_IDEAS = [
  "Always use TypeScript.",
  "Keep answers concise.",
  "Explain concepts with analogies.",
  "Show code first, then explain.",
  "Ask me a question if something is unclear.",
];

const Row = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <div className={styles.row}>
    <div className={styles.rowText}>
      <span className={styles.rowTitle}>{title}</span>
      {hint && <span className={styles.rowHint}>{hint}</span>}
    </div>
    <div className={styles.rowControl}>{children}</div>
  </div>
);

export const SettingsDialog = ({
  open,
  onOpenChange,
  settings,
  onChange,
  onAddMemory,
  onRemoveMemory,
  onClearChats,
  chatCount,
  conversations,
  onRestoreChats,
  speechSupported,
  onOpenNotebooks,
  onOpenProjects,
}: SettingsDialogProps) => {
  const [newMemory, setNewMemory] = useState("");
  const [a11y, setA11y] = useState<A11y>(() => loadA11y());
  const changeA11y = (p: Partial<A11y>) => {
    const next = { ...a11y, ...p };
    setA11y(next);
    saveA11y(next);
  };
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const addMemory = () => {
    const text = newMemory.trim();
    if (!text) return;
    onAddMemory(text);
    setNewMemory("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirmClear(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className={styles.dialog}>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Make Smith yours. Everything here is saved on this device.</DialogDescription>
        </DialogHeader>

        <div className={styles.sections}>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>About you</h3>
            <label className={styles.field}>
              <span className={styles.label}>What should Smith call you?</span>
              <Input
                value={settings.name}
                maxLength={60}
                placeholder="Your first name"
                onChange={(e) => onChange({ name: e.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Custom instructions</span>
              <Textarea
                value={settings.instructions}
                maxLength={MAX_INSTRUCTIONS}
                rows={4}
                placeholder="Anything Smith should always know or do, e.g. “I'm a nurse. Explain medical topics simply and use metric units.”"
                onChange={(e) => onChange({ instructions: e.target.value })}
                className={styles.instructions}
              />
              <span className={styles.counter}>
                {settings.instructions.length} / {MAX_INSTRUCTIONS}
              </span>
              <span className={styles.ruleChips} aria-label="Quick rules">
                {RULE_IDEAS.map((rule) => {
                  const has = settings.instructions.includes(rule);
                  return (
                    <button
                      key={rule}
                      type="button"
                      className={`${styles.ruleChip} ${has ? styles.ruleChipOn : ""}`}
                      disabled={has || settings.instructions.length + rule.length + 1 > MAX_INSTRUCTIONS}
                      onClick={() => onChange({ instructions: `${settings.instructions.trim()}${settings.instructions.trim() ? "\n" : ""}${rule}` })}
                    >
                      {has ? "✓ " : "+ "}
                      {rule}
                    </button>
                  );
                })}
              </span>
            </label>
            <div className={styles.workspaceRow}>
              <button type="button" className={styles.workspaceCard} onClick={onOpenProjects}>
                <strong>Projects</strong>
                <span>Your stack, folders and goals, remembered in every chat</span>
              </button>
              <button type="button" className={styles.workspaceCard} onClick={onOpenNotebooks}>
                <strong>Research notebooks</strong>
                <span>Saved answers, sources and notes Smith can use</span>
              </button>
            </div>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>How Smith replies</h3>
            <div className={styles.field}>
              <span className={styles.label}>Personality</span>
              <div className={styles.personas} role="radiogroup" aria-label="Personality">
                {PERSONAS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.persona === p.id}
                    className={`${styles.persona} ${settings.persona === p.id ? styles.personaOn : ""}`}
                    onClick={() => onChange({ persona: p.id })}
                  >
                    <strong>{p.label}</strong>
                    <small>{p.hint}</small>
                  </button>
                ))}
              </div>
            </div>
            <Row title="Response style" hint="How much detail Smith gives by default.">
              <ToggleGroup
                type="single"
                size="sm"
                value={settings.style}
                onValueChange={(v) => v && onChange({ style: v as SmithSettings["style"] })}
                aria-label="Response style"
              >
                <ToggleGroupItem value="concise">Concise</ToggleGroupItem>
                <ToggleGroupItem value="balanced">Balanced</ToggleGroupItem>
                <ToggleGroupItem value="detailed">Detailed</ToggleGroupItem>
              </ToggleGroup>
            </Row>
            <Row title="Explain in" hint="Smith answers in this language or level every time. Say 'explain in English' in a chat to switch back for one reply.">
              <ToggleGroup type="single" size="sm" value={settings.explainIn} onValueChange={(v) => v && onChange({ explainIn: v as SmithSettings["explainIn"] })} aria-label="Explain in" style={{ flexWrap: "wrap" }}>
                {EXPLAIN_IN.map((x) => <ToggleGroupItem key={x.id} value={x.id}>{x.label}</ToggleGroupItem>)}
              </ToggleGroup>
            </Row>
            <Row title="Mode" hint="Deep thinks harder. Code is built for programming and can run Python to test its work.">
              <ToggleGroup
                type="single"
                size="sm"
                value={settings.mode}
                onValueChange={(v) => v && onChange({ mode: v as SmithSettings["mode"] })}
                aria-label="Thinking mode"
              >
                <ToggleGroupItem value="fast">Fast</ToggleGroupItem>
                <ToggleGroupItem value="deep">Deep</ToggleGroupItem>
                <ToggleGroupItem value="code">Code</ToggleGroupItem>
              </ToggleGroup>
            </Row>
            <Row title="Search the web" hint="Lets Smith look up current information and cite sources.">
              <Switch
                checked={settings.webSearch}
                onCheckedChange={(checked) => onChange({ webSearch: checked })}
                aria-label="Search the web"
              />
            </Row>
            {speechSupported && (
              <Row title="Read replies aloud" hint="Smith speaks each reply when it finishes.">
                <Switch
                  checked={settings.autoSpeak}
                  onCheckedChange={(checked) => onChange({ autoSpeak: checked })}
                  aria-label="Read replies aloud"
                />
              </Row>
            )}
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Memory</h3>
            <p className={styles.sectionNote}>
              Smith uses these facts in every chat and on every device you sign in on. Ask it to “remember” something, or add it here. Delete anything you don’t want kept.
            </p>
            {settings.memories.length === 0 ? (
              <div className={styles.emptyMemory}>
                <Brain size={18} />
                <span>Nothing remembered yet.</span>
              </div>
            ) : (
              <ul className={styles.memories}>
                {settings.memories.map((m) => (
                  <li key={m.id} className={styles.memory}>
                    <span className={styles.memoryText}>{m.text}</span>
                    <IconButtonTip label="Forget this" onClick={() => onRemoveMemory(m.id)}>
                      <Trash2 />
                    </IconButtonTip>
                  </li>
                ))}
              </ul>
            )}
            <form
              className={styles.addMemory}
              onSubmit={(e) => {
                e.preventDefault();
                addMemory();
              }}
            >
              <Input
                value={newMemory}
                maxLength={200}
                placeholder="e.g. I prefer metric units"
                aria-label="Add a memory"
                onChange={(e) => setNewMemory(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={!newMemory.trim() || settings.memories.length >= 50}>
                <Plus /> Add
              </Button>
            </form>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Reading comfort</h3>
            <p className={styles.sectionNote}>Make Smith easier on your eyes. Saved on this phone.</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              {([100, 115, 130, 150] as const).map((n) => (
                <Button key={n} size="sm" variant={a11y.size === n ? "primary" : "outline"} onClick={() => changeA11y({ size: n })}>
                  {n === 100 ? "Normal text" : `${n}%`}
                </Button>
              ))}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" variant={a11y.easy ? "primary" : "outline"} onClick={() => changeA11y({ easy: !a11y.easy })}>Easy-read letters</Button>
              <Button size="sm" variant={a11y.contrast ? "primary" : "outline"} onClick={() => changeA11y({ contrast: !a11y.contrast })}>Stronger contrast</Button>
              <Button size="sm" variant={a11y.calm ? "primary" : "outline"} onClick={() => changeA11y({ calm: !a11y.calm })}>Less motion</Button>
            </div>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Your data</h3>
            <p className={styles.sectionNote}>
              Chats and settings are stored in this browser only. Messages are sent to Smith to get a reply and are not
              kept on a server.
            </p>
            <StorageUsage />
            <SharedLinksList />
            <div className={styles.confirmButtons} style={{ justifyContent: "flex-start", marginBottom: 8 }}>
              <Button variant="outline" size="sm" onClick={() => downloadBackup(conversations ?? [])}>
                <Download /> Download my chats and tools
              </Button>
              <Button variant="outline" size="sm" asChild>
                <label style={{ cursor: "pointer" }}>
                  <Upload /> Restore from file
                  <input
                    type="file"
                    accept="application/json,.json"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        if (f.size > 20_000_000) throw new Error("That file is too big.");
                        const text = await f.text();
                        const tools = parseBackupTools(text);
                        const toolCount = Object.keys(tools).length;
                        let chats: ReturnType<typeof parseBackup> = [];
                        try {
                          chats = parseBackup(text);
                        } catch (err) {
                          if (toolCount === 0) throw err; // a file with only tool data is fine
                        }
                        if (chats.length) onRestoreChats?.(chats);
                        if (toolCount) {
                          applyBackupTools(tools);
                          toast.success(`Restored ${chats.length} chat${chats.length === 1 ? "" : "s"} and your tool data. Reloading…`);
                          setTimeout(() => location.reload(), 1200);
                        } else {
                          toast.success(`Restored ${chats.length} chat${chats.length === 1 ? "" : "s"}.`);
                        }
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Couldn't read that file.");
                      }
                    }}
                  />
                </label>
              </Button>
            </div>
            {confirmClear ? (
              <div className={styles.confirm}>
                <span>Delete all {chatCount} chats from this device?</span>
                <div className={styles.confirmButtons}>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                    Keep them
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      onClearChats();
                      setConfirmClear(false);
                    }}
                  >
                    Delete all
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" disabled={chatCount === 0} onClick={() => setConfirmClear(true)} className={styles.clear}>
                <Trash2 /> Delete all chats
              </Button>
            )}
          </section>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>Privacy and account</h3>
            <p className={styles.sectionNote}>
              Read the <a href="/privacy" target="_blank" rel="noreferrer">privacy policy</a> and the <a href="/terms" target="_blank" rel="noreferrer">terms of use</a>.
            </p>
            {confirmDelete ? (
              <div className={styles.confirm}>
                <p>This permanently deletes your account, your saved memories and your synced chats from Smith's server. It cannot be undone. Enter your password to confirm.</p>
                <Input type="password" autoComplete="current-password" placeholder="Your password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} />
                {deleteError && <p role="alert" style={{ color: "var(--error, #c0392b)", margin: "6px 0 0" }}>{deleteError}</p>}
                <div className={styles.confirmRow}>
                  <Button variant="ghost" size="sm" onClick={() => { setConfirmDelete(false); setDeletePassword(""); setDeleteError(""); }}>Cancel</Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={!deletePassword || deleting}
                    onClick={async () => {
                      setDeleting(true);
                      setDeleteError("");
                      try {
                        await postDeleteAccount({ password: deletePassword });
                        try { localStorage.clear(); } catch { /* ignore */ }
                        window.location.href = "/login";
                      } catch (err) {
                        setDeleteError(err instanceof Error ? err.message : "Could not delete the account.");
                      } finally {
                        setDeleting(false);
                      }
                    }}
                  >
                    {deleting ? "Deleting..." : "Delete my account"}
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setConfirmDelete(true)} className={styles.clear}>
                <Trash2 /> Delete my account
              </Button>
            )}
          </section>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>About Smith</h3>
            <p className={styles.sectionNote}>
              Smith was designed and developed by <strong>Omoha Somtochuku Victor</strong>.
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
};

