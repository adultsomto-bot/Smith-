import { useState } from "react";
import { Brain, Plus, Trash2 } from "lucide-react";
import { PERSONAS, type SmithSettings } from "../helpers/useSmithStore";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { Switch } from "./Switch";
import { ToggleGroup, ToggleGroupItem } from "./ToggleGroup";
import { IconButtonTip } from "./IconButtonTip";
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
  speechSupported,
  onOpenNotebooks,
  onOpenProjects,
}: SettingsDialogProps) => {
  const [newMemory, setNewMemory] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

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
            <h3 className={styles.sectionTitle}>Your data</h3>
            <p className={styles.sectionNote}>
              Chats and settings are stored in this browser only. Messages are sent to Smith to get a reply and are not
              kept on a server.
            </p>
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

