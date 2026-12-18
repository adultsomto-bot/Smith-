import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, BookOpen, GraduationCap, Download, FileText, Menu, PanelLeft, PanelLeftClose, SquarePen, UploadCloud } from "lucide-react";
import { StreakChip } from "../components/StreakChip";
import { WelcomeTour } from "../components/WelcomeTour";
import { WhatsNew, WHATSNEW_KEY, WHATSNEW_VERSION } from "../components/WhatsNew";
import { OfflineBar } from "../components/OfflineBar";
import { useStreak } from "../helpers/useStreak";
import { useCloudSync } from "../helpers/useCloudSync";
import { useToolSync } from "../helpers/useToolSync";
import { useMemorySync } from "../helpers/useMemorySync";
import { MenuExtrasContext } from "../helpers/menuExtras";
import { useSmithStore } from "../helpers/useSmithStore";
import { useSmithChat } from "../helpers/useSmithChat";
import { useSmithVoice } from "../helpers/useSmithVoice";
import { useIsMobile } from "../helpers/useIsMobile";
import { exportConversation } from "../helpers/exportConversation";
import { switchToAutoMode, switchToDarkMode, switchToLightMode } from "../helpers/themeMode";
import { ChatSidebar } from "../components/ChatSidebar";
import { ChatMessage } from "../components/ChatMessage";
import { Composer, type ComposerHandle } from "../components/Composer";
import { SettingsDialog } from "../components/SettingsDialog";
import { PromptLibrary } from "../components/PromptLibrary";
import { NotebooksDialog } from "../components/NotebooksDialog";
import { ProjectsDialog } from "../components/ProjectsDialog";
import { CommandPalette } from "../components/CommandPalette";
import type { SmithPrompt } from "../helpers/smithPrompts";
import { InstallDialog } from "../components/InstallDialog";
import { useInstallApp } from "../helpers/useInstallApp";
import { toast } from "../helpers/toast";
import { StudySpaceDialog } from "../components/StudySpaceDialog";
import { daysUntil, nextExam, study, useBadgeToasts, useStudy } from "../helpers/studySpace";
import { useWorkspace } from "../helpers/workspace";
import { useMaintenance } from "../helpers/useMaintenance";
import { track } from "../helpers/track";
import { takePendingFiles } from "../helpers/pendingFiles";
import { ShareMenu } from "../components/ShareMenu";
import { WelcomeScreen } from "../components/WelcomeScreen";
import { SmithMark } from "../components/SmithMark";
import { IconButtonTip } from "../components/IconButtonTip";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../components/Sheet";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth, AUTH_QUERY_KEY } from "../helpers/useAuth";
import { useAppConfig, useAppExtras } from "../helpers/useAppConfig";
import { postFeedback } from "../endpoints/feedback_POST.schema";
import { SupportDialog } from "../components/SupportDialog";
import { ContactTipBanner } from "../components/ContactTipBanner";
import { useContactTip } from "../helpers/useContactTip";
import { useDailyNotifications } from "../helpers/useDailyNotifications";
import { useReminders } from "../helpers/useReminders";
import { usePhotoStudioRequests } from "../helpers/photoStudioBus";
import { PhotoStudio } from "../components/PhotoStudio";
import { isEducationalQuestion } from "../helpers/eduDetect";
import { StudyBanner } from "../components/StudyBanner";
import { LectureRecorder } from "../components/LectureRecorder";
import { useLectureRequests } from "../helpers/lectureBus";
import { PushPrompt } from "../components/PushPrompt";
import { InstallGate } from "../components/InstallGate";
import { VoiceCall } from "../components/VoiceCall";
import { primeSpeech } from "../helpers/speechUtils";
import type { FeedbackReason, QuickActionId } from "../components/ChatMessage";
import type { User } from "../helpers/User";
import { AuthScreen } from "../components/AuthScreen";
import { AnnouncementBar, MaintenanceScreen, RetryScreen, SplashScreen } from "../components/AccessScreens";
import styles from "./_index.module.css";

const SIDEBAR_KEY = "smith:sidebar:v1";
// v2: older versions saved "auto" for everyone, which made phones set to dark mode open Smith in dark navy.
const THEME_KEY = "smith:theme:v2";

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

interface SmithAppProps {
  user: User;
  announcement: { text: string; tone: "info" | "success" | "warning"; link: string; linkLabel: string } | null;
  onLogout: () => void;
}

function SmithApp({ user, announcement, onLogout }: SmithAppProps) {
  const store = useSmithStore();
  const appConfig = useAppConfig();

  // The first time someone opens Smith signed in, Smith learns their name from the account.
  const { ready: storeReady, settings: storeSettings, updateSettings: storeUpdateSettings } = store;
  useEffect(() => {
    if (!storeReady) return;
    const flag = `smith:nameFilled:${user.id}`;
    try {
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, "1");
    } catch {
      // storage blocked: skip
    }
    if (!storeSettings.name.trim() && user.displayName.trim()) {
      storeUpdateSettings({ name: user.displayName.trim().slice(0, 60) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeReady, user.id]);
  const voice = useSmithVoice();
  const isMobile = useIsMobile();
  const install = useInstallApp();
  const [installOpen, setInstallOpen] = useState(false);

  const handleInstall = useCallback(async () => {
    if (install.canPrompt) {
      const outcome = await install.promptInstall();
      if (outcome === "accepted") toast.success("Smith is installing on your device");
      if (outcome !== "unavailable") return;
    }
    setInstallOpen(true);
  }, [install]);

  const extras = useAppExtras();
  const [supportOpen, setSupportOpen] = useState(false);
  // Phones and computers still using Smith in the browser are asked to install it, once per visit.
  const [gateDismissed, setGateDismissed] = useState(() => {
    try {
      return sessionStorage.getItem("smith:installGate:v1") === "1";
    } catch {
      return false;
    }
  });
  const installRequested =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("install") === "1";
  const contactTip = useContactTip(true);
  const push = useDailyNotifications(true);
  useReminders(true);
  const openSupport = () => {
    setSupportOpen(true);
    contactTip.markFound();
  };
  // The "messages left today" counter only shows when the owner set a daily limit (admins have none).
  const messagesLeft =
    user.role !== "admin" && extras.dailyLimit > 0 ? Math.max(0, extras.dailyLimit - extras.messagesToday) : null;

  const [callOpen, setCallOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const streak = useStreak(
    useCallback((days: number) => toast.success(days > 1 ? `Daily goal reached. ${days}-day streak!` : "Daily goal reached. Nice start!"), []),
  );
  const sync = useCloudSync(store);
  useMemorySync(store);
  useToolSync(store.ready);
  const chat = useSmithChat(store, (messageId, text) => {
    // During a voice call the call screen speaks the reply itself.
    if (store.settings.autoSpeak && !callOpen) voice.speak(messageId, text);
    extras.countOneMessage();
  });

  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [notebooksOpen, setNotebooksOpen] = useState(false);
  const [studyOpen, setStudyOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioSource, setStudioSource] = useState<string | File | null>(null);
  // Study mode can hand a question over to Smith ("Ask Smith to explain more").
  useEffect(() => {
    let text: string | null = null;
    try {
      text = sessionStorage.getItem("smith:prefill");
      if (text) sessionStorage.removeItem("smith:prefill");
    } catch {
      // ignore
    }
    if (!text) return;
    const t = window.setTimeout(() => composerRef.current?.fill(text!), 500);
    return () => window.clearTimeout(t);
  }, []);
  // Photos handed over by a tool page (Scan to notes).
  useEffect(() => {
    const p = takePendingFiles();
    if (!p) return;
    const t = window.setTimeout(() => {
      composerRef.current?.addFiles(p.files);
      setTimeout(() => composerRef.current?.fill(p.prompt), 150);
    }, 600);
    return () => window.clearTimeout(t);
  }, []);
  const [lectureOpen, setLectureOpen] = useState(false);
  useLectureRequests(useCallback(() => setLectureOpen(true), []));
  usePhotoStudioRequests(useCallback((src: string | File | null) => {
    setStudioSource(src);
    setStudioOpen(true);
  }, []));
  const studyState = useStudy();
  const workspaceState = useWorkspace();
  const studyStats = useMemo(
    () => ({
      questions: store.conversations.reduce((n, c) => n + c.messages.filter((m) => m.role === "user").length, 0),
      bestStreak: Math.max(streak.best, streak.streak),
      notebookEntries: workspaceState.notebooks.reduce((n, nb) => n + nb.entries.length, 0),
      chats: store.conversations.length,
    }),
    [store.conversations, streak.best, streak.streak, workspaceState.notebooks],
  );
  useBadgeToasts(studyStats, store.ready);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showJump, setShowJump] = useState(false);

  const composerRef = useRef<ComposerHandle>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const dragDepthRef = useRef(0);

  const conversation = store.activeConversation;
  const messages = conversation?.messages ?? [];

  // Smith opens in its light sky blue. It only goes dark or follows the system when the visitor chose that.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      // ignore
    }
    if (saved === "dark") switchToDarkMode();
    else if (saved === "auto") switchToAutoMode();
    else document.body.classList.remove("dark");
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? "open" : "closed");
    } catch {
      // ignore
    }
  }, [sidebarOpen]);

  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

  const focusComposer = useCallback(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    requestAnimationFrame(() => composerRef.current?.focus());
  }, []);

  // ---------- scrolling ----------
  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickRef.current = distance < 100;
    setShowJump(distance > 260);
  }, []);

  const hasMessages = messages.length > 0;

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    if (!hasMessages) el.scrollTop = 0;
    else if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, hasMessages]);

  useLayoutEffect(() => {
    stickRef.current = true;
    const el = scrollerRef.current;
    if (el) el.scrollTop = hasMessages ? el.scrollHeight : 0;
    setShowJump(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.activeId, store.ready]);

  const jumpToLatest = () => {
    const el = scrollerRef.current;
    if (!el) return;
    stickRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  // ---------- actions ----------
  const handleNewChat = useCallback(() => {
    store.startNewChat();
    focusComposer();
  }, [store, focusComposer]);

  const handleSelect = useCallback(
    (id: string) => {
      store.selectConversation(id);
      focusComposer();
    },
    [store, focusComposer],
  );

  const queueRef = useRef<string[]>([]);
  const handleSend = useCallback(
    (text: string, attachments: Parameters<typeof chat.send>[1]) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false && attachments.length === 0) {
        queueRef.current.push(text);
        toast.success("Saved. Smith will send it when you are back online.");
        return;
      }
      stickRef.current = true;
      streak.record();
      void chat.send(text, attachments);
    },
    [chat, streak.record],
  );

  // Messages typed with no internet wait here and go out by themselves when the connection is back.
  const sendNowRef = useRef(handleSend);
  sendNowRef.current = handleSend;
  useEffect(() => {
    const flush = () => {
      const next = queueRef.current.shift();
      if (!next) return;
      toast.success("Back online. Sending your message.");
      sendNowRef.current(next, []);
      if (queueRef.current.length) setTimeout(flush, 4000);
    };
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  // A shared link like smith.../?q=question opens Smith with that question ready to send.
  useEffect(() => {
    if (!store.ready) return;
    try {
      const url = new URL(window.location.href);
      const q = url.searchParams.get("q");
      if (!q) return;
      url.searchParams.delete("q");
      window.history.replaceState({}, "", url.pathname + (url.search || "") + url.hash);
      setTimeout(() => composerRef.current?.fill(q.slice(0, 500)), 400);
    } catch {
      // ignore
    }
  }, [store.ready]);

  const handleSnap = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.setAttribute("capture", "environment");
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) return;
      composerRef.current?.addFiles(files);
      setTimeout(() => composerRef.current?.fill("Solve this question step by step. Show your working and give the final answer."), 120);
    };
    input.click();
  }, []);

  const weekly = useMemo(() => {
    const since = Date.now() - 7 * 86_400_000;
    const days = new Set<string>();
    let questions = 0;
    for (const c of store.conversations)
      for (const m of c.messages)
        if (m.role === "user" && m.createdAt >= since) {
          questions += 1;
          days.add(new Date(m.createdAt).toDateString());
        }
    return questions > 0 ? { questions, days: days.size } : null;
  }, [store.conversations]);

  const handleSummarise = useCallback(() => {
    handleSend("Summarise our conversation so far: the key points, any decisions, and what I still need to do.", []);
  }, [handleSend]);

  const startCall = useCallback(() => {
    track("voice-call");
    primeSpeech();
    voice.stopSpeaking();
    if (voice.listening) voice.stopDictation();
    setDrawerOpen(false);
    study.mark("voice");
    setCallOpen(true);
  }, [voice]);

  const callSend = useCallback(
    (text: string) => {
      stickRef.current = true;
      streak.record();
      void chat.send(text, [], "voice");
    },
    [chat, streak.record],
  );
  const callStop = useCallback(() => chat.stop(), [chat]);
  const endCall = useCallback(() => setCallOpen(false), []);

  const handleDelete = useCallback(
    (id: string) => {
      if (chat.streamingConversationId === id) chat.stop();
      store.deleteConversation(id);
    },
    [chat, store],
  );

  const handleClearAll = useCallback(() => {
    chat.stop();
    store.clearAllConversations();
    setSettingsOpen(false);
  }, [chat, store]);

  const handleExport = useCallback(
    (id: string) => {
      const target = store.conversationsRef.current.find((c) => c.id === id);
      if (target) exportConversation(target);
    },
    [store.conversationsRef],
  );

  const handleContinue = useCallback(() => {
    stickRef.current = true;
    void chat.send("Continue exactly where you stopped. Do not repeat what you already wrote.", [], "continue");
  }, [chat]);

  const handleQuickAction = useCallback(
    (action: QuickActionId, text: string) => {
      stickRef.current = true;
      void chat.send(text, [], action);
    },
    [chat],
  );

  const activeId = store.activeId;
  const updateMessage = store.updateMessage;
  const handleRate = useCallback(
    (id: string, rating: "up" | "down", reason?: FeedbackReason) => {
      if (!activeId) return;
      const reply = store.conversationsRef.current.find((c) => c.id === activeId)?.messages.find((m) => m.id === id);
      updateMessage(activeId, id, (m) => ({ ...m, feedback: rating }));
      toast.success(rating === "up" ? "Thanks for the feedback" : "Thanks. Smith will try to do better");
      void postFeedback({ rating: rating === "up" ? 1 : -1, reason, mode: reply?.mode }).catch(() => {
        // the thumb stays on screen even if the note could not be sent
      });
    },
    [activeId, updateMessage, store.conversationsRef],
  );

  const handlePickPrompt = useCallback(
    (prompt: SmithPrompt) => {
      setPromptsOpen(false);
      if (prompt.mode) store.updateSettings({ mode: prompt.mode });
      setTimeout(() => composerRef.current?.fill(prompt.text), 80);
    },
    [store],
  );

  const handleTheme = useCallback((theme: "light" | "dark") => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    if (theme === "dark") switchToDarkMode();
    else switchToLightMode();
  }, []);

  // ---------- keyboard shortcuts ----------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === "Escape" && chat.isStreaming && !settingsOpen && !drawerOpen && !paletteOpen && !promptsOpen) {
        chat.stop();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleNewChat();
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target) && !settingsOpen) {
        e.preventDefault();
        composerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chat, handleNewChat, settingsOpen, drawerOpen, paletteOpen, promptsOpen]);

  // ---------- drag and drop ----------
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    composerRef.current?.addFiles(Array.from(e.dataTransfer.files));
  };

  const sidebar = (
    <ChatSidebar
      conversations={store.conversations}
      activeId={store.activeId}
      streamingId={chat.streamingConversationId}
      loading={!store.ready}
      onNewChat={handleNewChat}
      onSelect={handleSelect}
      onRename={store.renameConversation}
      onTogglePin={store.togglePin}
      onDelete={handleDelete}
      onExport={handleExport}
      onOpenSettings={() => setSettingsOpen(true)}
      onInstall={install.installed ? undefined : () => void handleInstall()}
      onNavigate={isMobile ? () => setDrawerOpen(false) : undefined}
      account={{ name: user.displayName, email: user.email, isAdmin: user.role === "admin" }}
      onLogout={onLogout}
      onContact={openSupport}
      highlightContact={contactTip.active}
      pushSupported={push.supported}
      pushEnabled={push.enabled}
      onTogglePush={() => void (push.enabled ? push.disable() : push.enable())}
      unreadReplies={extras.unreadReplies}
    />
  );

  const showSidebarColumn = !isMobile && sidebarOpen;

  const gateVisible =
    store.ready &&
    !install.installed &&
    (installRequested || (!gateDismissed && (install.canPrompt || install.platform === "ios"))) &&
    !(gateDismissed && installRequested);

  // First visit: a short tour, once the install prompt is out of the way.
  useEffect(() => {
    if (!store.ready || gateVisible) return;
    try {
      if (localStorage.getItem("smith:tour:v1")) return;
    } catch {
      return;
    }
    const t = setTimeout(() => setTourOpen(true), 600);
    return () => clearTimeout(t);
  }, [store.ready, gateVisible]);

  const closeTour = useCallback(() => {
    try {
      localStorage.setItem("smith:tour:v1", "1");
      // Someone who has just seen the tour does not need the "what's new" card for the same release.
      localStorage.setItem(WHATSNEW_KEY, WHATSNEW_VERSION);
    } catch {
      // the tour may show again next visit
    }
    setTourOpen(false);
  }, []);

  const menuExtras = {
    onTour: () => setTourOpen(true),
    dataSaver: store.settings.lowData,
    onToggleDataSaver: () => {
      const next = !store.settings.lowData;
      store.updateSettings({ lowData: next });
      toast.success(
        next ? "Data saver is on: shorter history, no web search, smaller files." : "Data saver is off.",
      );
    },
    syncEnabled: sync.enabled,
    syncBusy: sync.busy,
    onToggleSync: () => void (sync.enabled ? sync.disable() : sync.enable()),
    onStartCall: voice.dictationSupported && voice.speechSupported ? startCall : undefined,
  };

  return (
    <MenuExtrasContext.Provider value={menuExtras}>
      <title>Smith · Your AI assistant</title>
      <meta
        name="description"
        content="Smith is an AI assistant that writes, codes, researches and reasons with you. It searches the web, reads your files and remembers what matters. Developed by Omoha Somtochuku Victor."
      />
      <meta name="author" content="Omoha Somtochuku Victor" />
      {/* Installable app: manifest, icons and the colours the phone uses around the app */}
      <link rel="manifest" href="/manifest.json" />
      <link rel="apple-touch-icon" href="/icons/smith-icon-maskable-512.png" />
      <meta name="theme-color" content="#3db2f0" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="Smith" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" />

      <div
        className={`${styles.app} ${showSidebarColumn ? styles.withSidebar : ""}`}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {!isMobile && (
          <aside className={styles.sidebar} aria-label="Conversations" inert={!sidebarOpen}>
            <div className={styles.sidebarInner}>{sidebar}</div>
          </aside>
        )}

        {isMobile && (
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetContent side="left" className={styles.drawer}>
              <SheetTitle className={styles.srOnly}>Chats</SheetTitle>
              <SheetDescription className={styles.srOnly}>Your conversations and settings</SheetDescription>
              {sidebar}
            </SheetContent>
          </Sheet>
        )}

        <main className={styles.main}>
          <OfflineBar />
          {appConfig?.studyBannerEnabled && <StudyBanner />}
          {announcement && <AnnouncementBar text={announcement.text} tone={announcement.tone} link={announcement.link} linkLabel={announcement.linkLabel} />}
          {push.canPrompt && store.ready && (
            <PushPrompt busy={push.busy} onEnable={() => void push.enable()} onClose={push.dismiss} />
          )}
          {contactTip.active && store.ready && (
            <ContactTipBanner
              isMobile={isMobile}
              onClose={contactTip.markFound}
              onShow={() => (isMobile ? setDrawerOpen(true) : setSidebarOpen(true))}
            />
          )}
          <header className={styles.header}>
            <div className={styles.headerLeft}>
              {isMobile ? (
                <IconButtonTip label="Open menu" size="icon-md" onClick={() => setDrawerOpen(true)}>
                  <Menu />
                </IconButtonTip>
              ) : (
                <IconButtonTip
                  label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
                  size="icon-md"
                  onClick={() => setSidebarOpen((v) => !v)}
                >
                  {sidebarOpen ? <PanelLeftClose /> : <PanelLeft />}
                </IconButtonTip>
              )}
              {(isMobile || !sidebarOpen) && <SmithMark size={26} className={styles.headerMark} />}
              <h1 className={styles.title}>{conversation && messages.length > 0 ? conversation.title : "Smith"}</h1>
            </div>
            <div className={styles.headerRight}>
              <StreakChip
                streak={streak.streak}
                best={streak.best}
                today={streak.today}
                goal={streak.goal}
                onSetGoal={streak.setGoal}
              />
              {!isMobile && (
                <>
                <IconButtonTip label="Study space" size="icon-md" onClick={() => setStudyOpen(true)}>
                  <GraduationCap />
                </IconButtonTip>
                <IconButtonTip label="Research notebooks" size="icon-md" onClick={() => setNotebooksOpen(true)}>
                  <BookOpen />
                </IconButtonTip>
                </>
              )}
              {conversation && messages.length > 2 && !chat.isStreaming && (
                <IconButtonTip label="Summarise this chat" size="icon-md" onClick={handleSummarise}>
                  <FileText />
                </IconButtonTip>
              )}
              {conversation && messages.length > 0 && (
                <ShareMenu conversation={conversation} />
              )}
              {(isMobile || !sidebarOpen) && (
                <IconButtonTip label="New chat" size="icon-md" onClick={handleNewChat}>
                  <SquarePen />
                </IconButtonTip>
              )}
            </div>
          </header>

          <div className={styles.scroller} ref={scrollerRef} onScroll={handleScroll}>
            {!store.ready ? (
              <div className={styles.loading} role="status" aria-label="Loading your chats">
                <SmithMark size={44} thinking />
              </div>
            ) : messages.length === 0 ? (
              <>
                <WelcomeScreen name={store.settings.name || user.displayName} />
              </>

            ) : (
              <div className={styles.thread}>
                {messages.map((m, i) => (
                  <ChatMessage
                    key={m.id}
                    message={m}
                    isLast={i === messages.length - 1}
                    educational={m.role === "assistant" && isEducationalQuestion([...messages.slice(0, i)].reverse().find((x) => x.role === "user")?.content)}
                    busy={chat.isStreaming}
                    speaking={voice.speakingId === m.id}
                    speechSupported={voice.speechSupported}
                    onRegenerate={chat.regenerate}
                    onBranch={(id) => { if (store.activeId && store.branchConversation(store.activeId, id)) toast.success("Branched into a new chat. The original is unchanged."); }}
                    onEdit={chat.editAndResend}
                    onSpeak={voice.speak}
                    onStopSpeaking={voice.stopSpeaking}
                    onRemember={store.addMemory}
                    onContinue={handleContinue}
                    onRate={handleRate}
                    onQuickAction={handleQuickAction}
                    onOpenNotebooks={() => setNotebooksOpen(true)}
                  />
                ))}
                {(() => {
                  const last = messages[messages.length - 1];
                  if (!last || last.role !== "assistant" || last.status !== "done" || chat.isStreaming) return null;
                  if (!last.followups || last.followups.length === 0) return null;
                  return (
                    <div
                      style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "4px 0 12px" }}
                      aria-label="Suggested follow-ups"
                    >
                      {last.followups.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSend(q, [])}
                          style={{
                            font: "inherit",
                            fontSize: "0.9rem",
                            padding: "8px 14px",
                            borderRadius: 999,
                            border: "1px solid rgba(61, 178, 240, 0.55)",
                            background: "rgba(61, 178, 240, 0.1)",
                            color: "inherit",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          <div className={styles.dock}>
            {showJump && messages.length > 0 && (
              <button type="button" className={styles.jump} onClick={jumpToLatest} aria-label="Jump to latest message">
                <ArrowDown size={16} />
              </button>
            )}
            <Composer
              ref={composerRef}
              settings={store.settings}
              onChangeSettings={store.updateSettings}
              isStreaming={chat.isStreaming}
              onSend={handleSend}
              onStop={chat.stop}
              dictationSupported={voice.dictationSupported}
              listening={voice.listening}
              startDictation={voice.startDictation}
              stopDictation={voice.stopDictation}
              transcribing={voice.transcribing}
              onStartCall={voice.dictationSupported && voice.speechSupported ? startCall : undefined}
              onOpenPrompts={() => setPromptsOpen(true)}
              messagesLeft={messagesLeft}
            />
          </div>
        </main>

        {dragging && (
          <div className={styles.dropOverlay} aria-hidden="true">
            <div className={styles.dropCard}>
              <UploadCloud size={30} />
              <strong>Drop files for Smith</strong>
              <span>Images, PDFs, Word, Excel, PowerPoint and text or code files</span>
            </div>
          </div>
        )}

        <NotebooksDialog open={notebooksOpen} onOpenChange={setNotebooksOpen} />
        <LectureRecorder open={lectureOpen} onOpenChange={setLectureOpen} onSend={(t) => handleSend(t, [])} />
        <PhotoStudio open={studioOpen} onOpenChange={setStudioOpen} source={studioSource} onSendToSmith={(f) => { composerRef.current?.addFiles([f]); setTimeout(() => composerRef.current?.fill("Edit this photo: "), 150); }} />
        <StudySpaceDialog open={studyOpen} onOpenChange={setStudyOpen} stats={studyStats} onAsk={(p) => handleSend(p, [])} />
        <ProjectsDialog open={projectsOpen} onOpenChange={setProjectsOpen} />
        <PromptLibrary open={promptsOpen} onOpenChange={setPromptsOpen} onPick={handlePickPrompt} />

        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          conversations={store.conversations}
          webSearch={store.settings.webSearch}
          canExport={!!conversation && messages.length > 0}
          canInstall={!install.installed}
          onNewChat={handleNewChat}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenPrompts={() => setPromptsOpen(true)}
          onSetMode={(mode) => store.updateSettings({ mode })}
          onToggleSearch={() => store.updateSettings({ webSearch: !store.settings.webSearch })}
          onTheme={handleTheme}
          onExport={() => conversation && exportConversation(conversation)}
          onInstall={() => void handleInstall()}
          onSelectChat={handleSelect}
        />

        <InstallDialog open={installOpen} onOpenChange={setInstallOpen} platform={install.platform} />

        {store.ready &&
          !install.installed &&
          (installRequested || (!gateDismissed && (install.canPrompt || install.platform === "ios"))) &&
          !(gateDismissed && installRequested) && (
            <InstallGate
              platform={install.platform}
              onInstall={() => void handleInstall()}
              onContinue={() => {
                try {
                  sessionStorage.setItem("smith:installGate:v1", "1");
                } catch {
                  // the prompt simply returns on the next visit
                }
                setGateDismissed(true);
              }}
            />
          )}
        {callOpen && (
          <VoiceCall
            latest={
              messages.length > 0
                ? {
                    id: messages[messages.length - 1].id,
                    role: messages[messages.length - 1].role,
                    content: messages[messages.length - 1].content,
                    status: messages[messages.length - 1].status,
                    error: messages[messages.length - 1].error,
                  }
                : null
            }
            send={callSend}
            stop={callStop}
            onEnd={endCall}
          />
        )}
        <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} onRepliesRead={extras.clearUnreadReplies} />

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          settings={store.settings}
          onChange={store.updateSettings}
          onAddMemory={store.addMemory}
          onRemoveMemory={store.removeMemory}
          onClearChats={handleClearAll}
          chatCount={store.conversations.length}
          conversations={store.conversations}
          onRestoreChats={(chats) => {
            // Restored chats count as fresh, so a chat deleted earlier is not removed again by the cloud copy.
            const now = Date.now();
            const have = new Map(store.conversations.map((c) => [c.id, c.updatedAt]));
            store.mergeRemote(chats.filter((c) => (have.get(c.id) ?? 0) < c.updatedAt).map((c, i) => ({ ...c, updatedAt: now - i })), {});
          }}
          speechSupported={voice.speechSupported}
          onOpenNotebooks={() => { setSettingsOpen(false); setNotebooksOpen(true); }}
          onOpenProjects={() => { setSettingsOpen(false); setProjectsOpen(true); }}
        />
      </div>
      {tourOpen && <WelcomeTour onClose={closeTour} />}
      <WhatsNew ready={store.ready && !tourOpen} />
    </MenuExtrasContext.Provider>
  );
}

/** Head tags the sign-in screen needs so Smith can still be installed from it. */
const AuthHead = () => (
  <>
    <title>Smith · Sign in</title>
    <meta name="author" content="Omoha Somtochuku Victor" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="apple-touch-icon" href="/icons/smith-icon-maskable-512.png" />
    <meta name="theme-color" content="#3db2f0" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Smith" />
  </>
);

/**
 * Smith's front door. Everyone signs in once: the account is remembered on the device (the session
 * renews on every visit), so people are not asked again until they log out.
 */
export default function IndexPage() {
  const { authState, logout } = useAuth();
  const queryClient = useQueryClient();
  const config = useAppConfig();
  const maint = useMaintenance();

  const handleLogout = useCallback(() => {
    void logout();
  }, [logout]);

  if (authState.type === "loading") return <SplashScreen />;

  if (authState.type === "unauthenticated") {
    const message = authState.errorMessage ?? "";
    const suspended = /suspended/i.test(message);
    // A dropped connection must not look like being logged out.
    if (message && message !== "Not authenticated" && !suspended) {
      return (
        <RetryScreen onRetry={() => void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY })} />
      );
    }
    return (
      <>
        <AuthHead />
        <AuthScreen notice={suspended ? message : undefined} />
      </>
    );
  }

  const user = authState.user;
  const paused = maint ? maint.on : !!config?.maintenanceMode;
  const pausedMessage = maint?.message || config?.maintenanceMessage || "Smith is being upgraded. Please check back soon.";
  if (paused && user.role !== "admin") {
    return <MaintenanceScreen message={pausedMessage} onLogout={handleLogout} />;
  }

  const announcement =
    config && config.announcement.trim() ? { text: config.announcement.trim(), tone: config.announcementTone, link: config.announcementLink, linkLabel: config.announcementLinkLabel } : null;

  return (
    <>
      {paused && user.role === "admin" && (
        <div role="status" style={{ position: "sticky", top: 0, zIndex: 60, background: "#f59e0b", color: "#1f1300", padding: "8px 14px", fontSize: 13.5, textAlign: "center", fontWeight: 600 }}>
          Maintenance mode is ON. Everyone except you sees the "upgrade" screen. Turn it off in Admin → Controls.
        </div>
      )}
      <SmithApp key={user.id} user={user} announcement={announcement} onLogout={handleLogout} />
    </>
  );
}

