import type { ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { SplashScreen } from "./AccessScreens";
import styles from "./ToolPage.module.css";

/** Shared frame for Smith's small tools: signed-in only, back button, one centred column. */
export const ToolPage = ({ title, children }: { title: string; children: ReactNode }) => {
  const { authState } = useAuth();
  if (authState.type === "loading") return <SplashScreen />;
  if (authState.type !== "authenticated") return <Navigate to="/" replace />;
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
