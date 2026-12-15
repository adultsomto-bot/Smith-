import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  MessageSquare,
  MessageSquareHeart,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  BookOpen,
  Smartphone,
  Trash2,
  X,
  Calculator,
  CalendarDays,
  LayoutGrid,
} from "lucide-react";
import type { Conversation } from "../helpers/useSmithStore";
import { SmithMark } from "./SmithMark";
import { useNavigate } from "react-router-dom";
import { useAppConfig } from "../helpers/useAppConfig";
import { Button } from "./Button";
import { Input } from "./Input";
import { ThemeModeSwitch } from "./ThemeModeSwitch";
import { AccountMenu } from "./AccountMenu";
import { IconButtonTip } from "./IconButtonTip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./DropdownMenu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./Dialog";
import styles from "./ChatSidebar.module.css";

interface ChatSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  streamingId: string | null;
  loading: boolean;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onExport: (id: string) => void;
  onOpenSettings: () => void;
  /** When given, shows an "Install app" row above the footer. */
  onInstall?: () => void;
  /** Called after the user picks something, so a mobile drawer can close itself. */
  onNavigate?: () => void;
  /** Shows a close button (used inside the mobile drawer). */
  onClose?: () => void;
  /** The signed-in person; shows the account row with Log out. */
  account?: { name: string; email: string; isAdmin: boolean };
  onLogout?: () => void;
  /** Opens the "Message the developer" window from the button above the account row. */
  onContact?: () => void;
  /** Draws attention to that button while the "where to find it" banner is showing. */
  highlightContact?: boolean;
  /** Morning notifications switch in the account menu. */
  pushSupported?: boolean;
  pushEnabled?: boolean;
  onTogglePush?: () => void;
  unreadReplies?: number;
}

type Group = { label: string; items: Conversation[] };

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** A short piece of the first message that contains the search words, with the match marked. */
function matchSnippet(c: Conversation, q: string): { before: string; hit: string; after: string } | null {
  if (!q || c.title.toLowerCase().includes(q)) return null;
  for (const m of c.messages) {
    const text = m.content.replace(/\s+/g, " ");
    const at = text.toLowerCase().indexOf(q);
    if (at < 0) continue;
    const from = Math.max(0, at - 24);
    return {
      before: (from > 0 ? "…" : "") + text.slice(from, at),
      hit: text.slice(at, at + q.length),
      after: text.slice(at + q.length, at + q.length + 44) + (at + q.length + 44 < text.length ? "…" : ""),
    };
  }
  return null;
}

function groupConversations(list: Conversation[]): Group[] {
  const today = startOfDay(Date.now());
  const DAY = 86_400_000;
  const buckets: Record<string, Conversation[]> = {
    Pinned: [],
    Today: [],
    Yesterday: [],
    "Previous 7 days": [],
    "Previous 30 days": [],
    Older: [],
  };
  for (const c of list) {
    if (c.pinned) {
      buckets.Pinned.push(c);
      continue;
    }
    const day = startOfDay(c.updatedAt);
    if (day >= today) buckets.Today.push(c);
    else if (day >= today - DAY) buckets.Yesterday.push(c);
    else if (day >= today - 7 * DAY) buckets["Previous 7 days"].push(c);
    else if (day >= today - 30 * DAY) buckets["Previous 30 days"].push(c);
    else buckets.Older.push(c);
  }
  return Object.entries(buckets)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

const RenameField = ({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (value: string | null) => void;
}) => {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <Input
      ref={ref}
      value={value}
      maxLength={80}
      aria-label="Chat name"
      className={styles.renameInput}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(value);
        if (e.key === "Escape") onDone(null);
      }}
    />
  );
};

export const ChatSidebar = ({
  conversations,
  activeId,
  streamingId,
  loading,
  onNewChat,
  onSelect,
  onRename,
  onTogglePin,
  onDelete,
  onExport,
  onOpenSettings,
  onInstall,
  onNavigate,
  onClose,
  account,
  onLogout,
  onContact,
  highlightContact,
  unreadReplies,
  pushSupported,
  pushEnabled,
  onTogglePush,
}: ChatSidebarProps) => {
  const navigate = useNavigate();
  const studyOn = useAppConfig()?.studyModeEnabled !== false;
  const [query, setQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  const finishRename = (id: string, value: string | null) => {
    setRenamingId(null);
    if (value != null) onRename(id, value);
  };

  return (
    <div className={styles.root}>
      <div className={styles.top}>
        <div className={styles.brand}>
          <SmithMark size={30} />
          <span className={styles.wordmark}>Smith</span>
          {onClose && (
            <IconButtonTip label="Close menu" onClick={onClose} className={styles.close}>
              <X />
            </IconButtonTip>
          )}
        </div>

        <Button
          variant="outline"
          shape="pill"
          className={styles.newChat}
          onClick={() => {
            onNewChat();
            onNavigate?.();
          }}
        >
          <Plus /> New chat
        </Button>
        {studyOn && (
          <Button variant="outline" shape="pill" className={styles.newChat} onClick={() => { navigate("/study"); onNavigate?.(); }}>
            <BookOpen /> Study mode
          </Button>
        )}
        <Button variant="outline" shape="pill" className={styles.newChat} onClick={() => { navigate("/gpa"); onNavigate?.(); }}>
          <Calculator /> CGPA calculator
        </Button>
        <Button variant="outline" shape="pill" className={styles.newChat} onClick={() => { navigate("/timetable"); onNavigate?.(); }}>
          <CalendarDays /> Timetable
        </Button>
        <Button variant="outline" shape="pill" className={styles.newChat} onClick={() => { navigate("/tools"); onNavigate?.(); }}>
          <LayoutGrid /> All tools
        </Button>

        {conversations.length > 2 && (
          <div className={styles.search}>
            <Search size={15} className={styles.searchIcon} />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className={styles.searchInput}
            />
            {query && (
              <button type="button" className={styles.clearSearch} aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      <nav className={styles.list} aria-label="Chats">
        {loading ? (
          <div className={styles.skeletons} aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className={styles.skeleton} style={{ width: `${62 + ((i * 17) % 30)}%` }} />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className={styles.empty}>
            <MessageSquare size={20} />
            <p>Your chats will appear here.</p>
          </div>
        ) : groups.length === 0 ? (
          <div className={styles.empty}>
            <Search size={20} />
            <p>No chats match “{query}”.</p>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.label} className={styles.group}>
              <h2 className={styles.groupLabel}>{group.label}</h2>
              <ul className={styles.items}>
                {group.items.map((c) => {
                  const active = c.id === activeId;
                  return (
                    <li key={c.id} className={`${styles.item} ${active ? styles.itemActive : ""}`}>
                      {renamingId === c.id ? (
                        <RenameField initial={c.title} onDone={(v) => finishRename(c.id, v)} />
                      ) : (
                        <>
                          <button
                            type="button"
                            className={styles.itemButton}
                            aria-current={active ? "page" : undefined}
                            onClick={() => {
                              onSelect(c.id);
                              onNavigate?.();
                            }}
                          >
                            {c.pinned && <Pin size={12} className={styles.pinned} />}
                            <span className={styles.itemText}>
                              <span className={styles.itemTitle}>{c.title}</span>
                              {(() => {
                                const sn = matchSnippet(c, query.trim().toLowerCase());
                                return sn ? (
                                  <span className={styles.snippet}>
                                    {sn.before}
                                    <mark>{sn.hit}</mark>
                                    {sn.after}
                                  </span>
                                ) : null;
                              })()}
                            </span>
                            {streamingId === c.id && <span className={styles.live} title="Smith is writing" />}
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" className={styles.more} aria-label={`Options for ${c.title}`}>
                                <MoreHorizontal size={16} />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                              <DropdownMenuItem onSelect={() => setRenamingId(c.id)}>
                                <Pencil size={15} /> Rename
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => onTogglePin(c.id)}>
                                {c.pinned ? <PinOff size={15} /> : <Pin size={15} />} {c.pinned ? "Unpin" : "Pin to top"}
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => onExport(c.id)} disabled={c.messages.length === 0}>
                                <Download size={15} /> Export as Markdown
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className={styles.danger} onSelect={() => setDeleting(c)}>
                                <Trash2 size={15} /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </nav>

      {onInstall && (
        <button
          type="button"
          className={styles.install}
          onClick={() => {
            onInstall();
          }}
        >
          <span className={styles.installIcon}>
            <Smartphone size={16} />
          </span>
          <span className={styles.installText}>
            <strong>Install Smith</strong>
            <small>Add it to your home screen</small>
          </span>
        </button>
      )}

      {onContact && (
        <button
          type="button"
          className={`${styles.contact} ${highlightContact ? styles.contactHighlight : ""}`}
          onClick={() => {
            onContact();
            onNavigate?.();
          }}
        >
          <span className={styles.contactIcon}>
            <MessageSquareHeart size={16} />
            {(unreadReplies ?? 0) > 0 && <i className={styles.contactDot} />}
          </span>
          <span className={styles.contactText}>
            <strong>Message the developer</strong>
            <small>{(unreadReplies ?? 0) > 0 ? `${unreadReplies} new ${unreadReplies === 1 ? "reply" : "replies"}` : "Share an idea or report a problem"}</small>
          </span>
        </button>
      )}

      {account && onLogout && (
        <AccountMenu
          name={account.name}
          email={account.email}
          isAdmin={account.isAdmin}
          onLogout={onLogout}
          unreadReplies={unreadReplies}
          pushSupported={pushSupported}
          pushEnabled={pushEnabled}
          onTogglePush={onTogglePush}
        />
      )}

      <div className={styles.footer}>
        <Button
          variant="ghost"
          className={styles.settings}
          onClick={() => {
            onOpenSettings();
            onNavigate?.();
          }}
        >
          <Settings /> Settings
        </Button>
        <ThemeModeSwitch />
      </div>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this chat?</DialogTitle>
            <DialogDescription>
              “{deleting?.title}” will be removed from this device. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) onDelete(deleting.id);
                setDeleting(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

