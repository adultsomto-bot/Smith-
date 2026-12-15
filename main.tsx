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
