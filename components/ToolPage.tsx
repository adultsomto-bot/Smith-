import { useEffect, type ReactNode } from "react";
import { track } from "../helpers/track";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { MaintenanceScreen, SplashScreen } from "./AccessScreens";
import { useMaintenance } from "../helpers/useMaintenance";
import styles from "./ToolPage.module.css";

/** Shared frame for Smith's small tools: signed-in only, back button, one centred column. */
export const ToolPage = ({ title, children }: { title: string; children: ReactNode }) => {
  const { authState } = useAuth();
  const signedIn = authState.type === "authenticated";
  const maint = useMaintenance();
  useEffect(() => {
    if (signedIn) track(title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24));
  }, [signedIn, title]);
  if (authState.type === "loading") return <SplashScreen />;
  if (authState.type !== "authenticated") return <Navigate to="/" replace />;
  if (maint?.on && authState.user.role !== "admin") return <MaintenanceScreen message={maint.message} />;
  return (
    <div className={styles.page}>
      <title>{`${title} · Smith`}</title>
      <header className={styles.top}>
        <Link to="/" className={styles.back} aria-label="Back to Smith"><ArrowLeft size={20} /></Link>
        <h1>{title}</h1>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
};
