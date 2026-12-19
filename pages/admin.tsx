import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BellRing, Cpu, ExternalLink, Inbox, LayoutDashboard, LogOut, RefreshCw, Settings2, ShieldOff, Smartphone, ThumbsUp, Users, Radio, LineChart, ShieldCheck, GraduationCap, TrendingUp } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { useInstallApp } from "../helpers/useInstallApp";
import { adminStats } from "../endpoints/admin_POST.schema";
import { timeAgo, tzOffsetMinutes } from "../helpers/adminFormat";
import type { User } from "../helpers/User";
import { AuthScreen } from "../components/AuthScreen";
import { SplashScreen } from "../components/AccessScreens";
import { InstallDialog } from "../components/InstallDialog";
import { SmithMark } from "../components/SmithMark";
import { Button } from "../components/Button";
import { AdminOverview } from "../components/AdminOverview";
import { AdminActivity } from "../components/AdminActivity";
import { AdminUsers } from "../components/AdminUsers";
import { AdminControls } from "../components/AdminControls";
import { AdminFeedback } from "../components/AdminFeedback";
import { AdminLearning } from "../components/AdminLearning";
import { AdminGrowth } from "../components/AdminGrowth";
import { AdminNotifications } from "../components/AdminNotifications";
import { AdminInbox } from "../components/AdminInbox";
import { AdminAi } from "../components/AdminAi";
import { AdminHelpers } from "../components/AdminHelpers";
import { helperMe } from "../endpoints/admin/helpers_POST.schema";
import { AdminReliability } from "../components/AdminReliability";
import { AdminBoundary } from "../components/AdminBoundary";
import { AdminLive } from "../components/AdminLive";
import { AdminInsights } from "../components/AdminInsights";
import { AdminSafety } from "../components/AdminSafety";
import { AdminSystem } from "../components/AdminSystem";
import { toast } from "../helpers/toast";
import styles from "./admin.module.css";

type TabId = "overview" | "live" | "insights" | "safety" | "activity" | "users" | "feedback" | "inbox" | "ai" | "push" | "learning" | "growth" | "controls";

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={19} /> },
  { id: "live", label: "Live", icon: <Radio size={19} /> },
  { id: "activity", label: "Activity", icon: <Activity size={19} /> },
  { id: "users", label: "Users", icon: <Users size={19} /> },
  { id: "feedback", label: "Feedback", icon: <ThumbsUp size={19} /> },
  { id: "inbox", label: "Inbox", icon: <Inbox size={19} /> },
  { id: "ai", label: "AI", icon: <Cpu size={19} /> },
  { id: "push", label: "Alerts", icon: <BellRing size={19} /> },
  { id: "insights", label: "Insights", icon: <LineChart size={19} /> },
  { id: "safety", label: "Security", icon: <ShieldCheck size={19} /> },
  { id: "growth", label: "Growth", icon: <TrendingUp size={19} /> },
  { id: "learning", label: "Learning", icon: <GraduationCap size={19} /> },
  { id: "controls", label: "Controls", icon: <Settings2 size={19} /> },
];

/** Head tags that make the dashboard its own installable app, separate from Smith. */
const AdminHead = () => (
  <>
    <title>Smith Admin</title>
    <meta name="description" content="The owner's dashboard for Smith: users, visits, messages and controls." />
    <link rel="manifest" href="/admin-manifest.json" />
    <link rel="apple-touch-icon" href="/icons/smith-admin-icon-maskable-512.png" />
    <meta name="theme-color" content="#0f2a47" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Smith Admin" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="robots" content="noindex" />
  </>
);

const Dashboard = ({ user, onLogout, helper = false }: { user: User; onLogout: () => void; helper?: boolean }) => {
  const qc = useQueryClient();
  const install = useInstallApp();
  const [installOpen, setInstallOpen] = useState(false);
  const [tab, setTab] = useState<TabId>(helper ? "inbox" : "overview");
  const tz = tzOffsetMinutes();

  // The numbers refresh when you open the dashboard, come back to it, or tap Refresh. There is no
  // background timer, so the dashboard costs nothing while you are not looking at it.
  const stats = useQuery({
    queryKey: ["admin", "stats", tz],
    queryFn: () => adminStats(tz),
    enabled: !helper,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["admin"] });
  }, [qc]);

  const handleInstall = async () => {
    if (install.canPrompt) {
      const outcome = await install.promptInstall();
      if (outcome === "accepted") toast.success("Smith Admin is installing on your device");
      if (outcome !== "unavailable") return;
    }
    setInstallOpen(true);
  };

  const statsError = stats.isError ? (stats.error instanceof Error ? stats.error.message : "Couldn't load the numbers.") : null;
  const updated = stats.data?.generatedAt ? `Updated ${timeAgo(stats.data.generatedAt)}` : "Loading…";

  return (
    <div className={styles.app}>
      <AdminHead />
      <header className={styles.top}>
        <div className={styles.brand}>
          <SmithMark size={32} />
          <div className={styles.brandText}>
            <strong>Smith Admin</strong>
            <small>{updated}</small>
          </div>
        </div>

        <nav className={styles.tabs} aria-label="Dashboard sections">
          {TABS.filter((t) => !helper || t.id === "feedback" || t.id === "inbox").map((t) => (
            <button
              key={t.id}
              type="button"
              className={`${styles.tab} ${tab === t.id ? styles.tabActive : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.icon}
              <span>{t.label}</span>
              {t.id === "inbox" && (stats.data?.inboxNew ?? 0) > 0 && (
                <span className={styles.badge} aria-label={`${stats.data?.inboxNew} new messages`}>
                  {Math.min(stats.data?.inboxNew ?? 0, 99)}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className={styles.tools}>
          <Button
            variant="ghost"
            size="icon-md"
            shape="pill"
            className={styles.toolButton}
            aria-label="Refresh"
            onClick={refresh}
          >
            <RefreshCw className={stats.isFetching ? styles.spin : ""} />
          </Button>
          {!install.installed && (
            <Button variant="ghost" size="icon-md" shape="pill" className={styles.toolButton} aria-label="Install Smith Admin" onClick={() => void handleInstall()}>
              <Smartphone />
            </Button>
          )}
          <Button variant="ghost" size="icon-md" shape="pill" className={styles.toolButton} aria-label="Open Smith" asChild>
            <a href="/">
              <ExternalLink />
            </a>
          </Button>
          <Button variant="ghost" size="icon-md" shape="pill" className={styles.toolButton} aria-label="Log out" onClick={onLogout}>
            <LogOut />
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.heading}>
          <h1 className={styles.title}>
            {tab === "overview" && "Overview"}
            {tab === "live" && "Live monitor"}
            {tab === "insights" && "Insights"}
            {tab === "safety" && "Security and activity log"}
            {tab === "activity" && "Activity"}
            {tab === "users" && "Users"}
            {tab === "feedback" && "Feedback"}
            {tab === "inbox" && "Inbox"}
            {tab === "ai" && "AI providers"}
            {tab === "push" && "Notifications"}
            {tab === "growth" && "Growth and retention"}
            {tab === "learning" && "Learning and pictures"}
            {tab === "controls" && "Controls"}
          </h1>
          <p className={styles.hello}>Hello, {user.displayName.split(" ")[0]}. Here is how Smith is doing.</p>
        </div>

        <AdminBoundary key={tab}>
        {tab === "overview" && <AdminOverview stats={stats.data} error={statsError} onRetry={refresh} />}
        {tab === "live" && <AdminLive />}
        {tab === "insights" && <AdminInsights />}
        {tab === "safety" && <AdminSafety />}
        {tab === "activity" && <AdminActivity />}
        {tab === "users" && <AdminUsers meId={user.id} />}
        {tab === "feedback" && <AdminFeedback />}
        {tab === "inbox" && <AdminInbox />}
        {tab === "ai" && (
          <>
            <AdminBoundary>
              <AdminReliability />
            </AdminBoundary>
            <AdminBoundary>
              <AdminAi />
            </AdminBoundary>
          </>
        )}
        {tab === "push" && <AdminNotifications />}
        {tab === "growth" && <AdminGrowth />}
        {tab === "learning" && <AdminLearning />}
        {tab === "controls" && (
          <>
            <AdminHelpers />
            <AdminSystem />
            <AdminControls />
          </>
        )}
        </AdminBoundary>
      </main>

      <InstallDialog open={installOpen} onOpenChange={setInstallOpen} platform={install.platform} />
    </div>
  );
};

export default function AdminPage() {
  const { authState, logout } = useAuth();

  if (authState.type === "loading") return <SplashScreen />;

  if (authState.type === "unauthenticated") {
    return (
      <>
        <AdminHead />
        <AuthScreen variant="admin" />
      </>
    );
  }

  return <Gate user={authState.user} logout={() => void logout()} />;
}

const Gate = ({ user, logout }: { user: User; logout: () => void }) => {
  const isAdmin = user.role === "admin";
  const me = useQuery({ queryKey: ["admin", "helperMe"], queryFn: helperMe, enabled: !isAdmin, retry: false });
  if (isAdmin) return <Dashboard user={user} onLogout={logout} />;
  if (me.isLoading) return <SplashScreen />;
  if (me.data?.helper) return <Dashboard user={user} onLogout={logout} helper />;
  const authState = { user };
  {
    return (
      <>
        <AdminHead />
        <div className={styles.denied}>
          <div className={styles.deniedCard}>
            <span className={styles.deniedIcon}>
              <ShieldOff size={28} />
            </span>
            <h1>Admins only</h1>
            <p>This dashboard belongs to Smith's owner. You are signed in as {authState.user.email}.</p>
            <div className={styles.deniedActions}>
              <Button asChild shape="pill">
                <a href="/">Go to Smith</a>
              </Button>
              <Button variant="ghost" shape="pill" onClick={logout}>
                Log out
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

};

