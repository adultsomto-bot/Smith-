import { StrictMode, Suspense, lazy, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./base.css";
import { applyA11y, loadA11y } from "./helpers/a11yPrefs";

applyA11y(loadA11y());
import { GlobalContextProviders } from "./components/_globalContextProviders";
import { SplashScreen } from "./components/AccessScreens";
import { AdminBoundary } from "./components/AdminBoundary";

// Every file in pages/ is a route, exactly like on Floot: _index.tsx is "/", admin.tsx is "/admin".
// (*.pageLayout.tsx files only list layouts and are not pages.)
const modules = import.meta.glob<{ default: ComponentType }>(["./pages/*.tsx", "!./pages/*.pageLayout.tsx"]);

const routes = Object.entries(modules).map(([file, load]) => {
  const name = file.replace("./pages/", "").replace(/\.tsx$/, "");
  const path = name === "_index" ? "/" : `/${name}`;
  return { path, Component: lazy(load) };
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <GlobalContextProviders>
        <AdminBoundary>
        <Suspense fallback={<SplashScreen />}>
          <Routes>
            {routes.map(({ path, Component }) => (
              <Route key={path} path={path} element={<Component />} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </AdminBoundary>
      </GlobalContextProviders>
    </BrowserRouter>
  </StrictMode>,
);

// Keeps Smith's files on the phone so it opens instantly and works without data (see static/push-sw.js).
// The same worker also handles push notifications.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/push-sw.js", { scope: "/" }).catch(() => undefined);
  });
}

// Tools that need no internet are downloaded once in the background (on Wi-Fi or normal data, never in data-saver),
// so the calculator, formula sheet, flashcards and the others still open with no data.
const OFFLINE_TOOLS = ["calculator","equations", "formulas", "flashcards", "resistor", "bases", "counter", "exams", "attendance", "habits", "planner", "score", "groups"];
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    try {
      const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
      let saver = false;
      try { saver = !!JSON.parse(localStorage.getItem("smith:settings:v1") ?? "{}").lowData; } catch { /* default */ }
      if (!navigator.onLine || saver || nav.connection?.saveData || ["slow-2g", "2g"].includes(nav.connection?.effectiveType ?? "")) return;
      // The page script name changes with every update, so the tools are fetched again after each update.
      const key = `smith.offlineTools:${(document.querySelector("script[type=module][src*='/assets/']") as HTMLScriptElement | null)?.src ?? "v1"}`;
      if (localStorage.getItem(key) === "done") return;
      const run = async () => {
        for (const n of OFFLINE_TOOLS) { try { await modules[`./pages/${n}.tsx`]?.(); } catch { return; } }
        try { localStorage.setItem(key, "done"); } catch { /* storage full */ }
      };
      setTimeout(() => void run(), 8000);
    } catch { /* never block the app */ }
  });
}
