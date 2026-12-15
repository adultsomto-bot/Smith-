import { useState, type FormEvent } from "react";
import { Brain, Code2, Eye, EyeOff, Globe, LayoutDashboard, LineChart, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { useAppConfig } from "../helpers/useAppConfig";
import { hasAccountOnDevice, isReturningDevice, rememberAccountOnDevice } from "../helpers/deviceId";
import { postLogin } from "../endpoints/auth/login_with_password_POST.schema";
import { getDeviceId } from "../helpers/deviceId";
import { postRegister } from "../endpoints/auth/register_with_password_POST.schema";
import { SmithMark } from "./SmithMark";
import { Button } from "./Button";
import { Input } from "./Input";
import { Spinner } from "./Spinner";
import { PasswordResetForm } from "./PasswordResetForm";
import styles from "./AuthScreen.module.css";

interface AuthScreenProps {
  /** "admin" is the sign-in for the Smith Admin app: no sign-up, different words. */
  variant?: "app" | "admin";
  /** A message shown above the form (for example: the account was paused). */
  notice?: string;
  onSuccess?: () => void;
}

type Tab = "signin" | "signup";

const APP_PERKS = [
  { icon: <Code2 size={18} />, text: "Writes, fixes and runs code with live previews" },
  { icon: <Globe size={18} />, text: "Searches the web for answers that are up to date" },
  { icon: <Brain size={18} />, text: "Remembers what matters and adapts to you" },
  { icon: <Smartphone size={18} />, text: "Installs on your phone like a real app" },
];

const ADMIN_PERKS = [
  { icon: <LineChart size={18} />, text: "Live users, visits and messages" },
  { icon: <LayoutDashboard size={18} />, text: "Daily active users and visit times" },
  { icon: <ShieldCheck size={18} />, text: "Manage accounts and control Smith" },
  { icon: <Smartphone size={18} />, text: "Installs on your phone like a real app" },
];

export const AuthScreen = ({ variant = "app", notice, onSuccess }: AuthScreenProps) => {
  const { onLogin } = useAuth();
  const config = useAppConfig();
  const isAdminApp = variant === "admin";
  const signupsOpen = !isAdminApp && config?.signupsOpen !== false;

  // People who used Smith before accounts existed are asked to create one.
  const oldUser = !isAdminApp && isReturningDevice() && !hasAccountOnDevice();

  const [tab, setTab] = useState<Tab>(() => (isAdminApp || hasAccountOnDevice() ? "signin" : "signup"));
  const [resetting, setResetting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const activeTab: Tab = signupsOpen ? tab : "signin";
  const perks = isAdminApp ? ADMIN_PERKS : APP_PERKS;

  const switchTab = (next: Tab) => {
    setTab(next);
    setError(null);
    setInfo(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);

    if (activeTab === "signup") {
      if (!name.trim()) return setError("Please tell Smith your name.");
      if (password.length < 8) return setError("Choose a password with at least 8 characters.");
    }

    setBusy(true);
    try {
      const result =
        activeTab === "signup"
          ? await postRegister({ email: email.trim(), password, displayName: name.trim() }, { headers: { "x-smith-device": getDeviceId() } })
          : await postLogin({ email: email.trim(), password, code: code.trim() || undefined });
      rememberAccountOnDevice();
      onLogin(result.user);
      onSuccess?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      if ((err as { code?: string } | null)?.code === "TOTP_REQUIRED") setNeedCode(true);
      if (/already in use/i.test(message)) {
        setTab("signin");
        setError("That email already has an account. Log in instead.");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <aside className={styles.brand}>
        <div className={styles.brandInner}>
          <div className={styles.logoRow}>
            <SmithMark size={44} />
            <span className={styles.logoText}>{isAdminApp ? "Smith Admin" : "Smith"}</span>
          </div>
          <h1 className={styles.headline}>
            {isAdminApp ? (
              <>
                Your Smith,
                <br />
                at a glance.
              </>
            ) : (
              <>
                Meet Smith,
                <br />
                your clear-sky AI.
              </>
            )}
          </h1>
          <ul className={styles.perks}>
            {perks.map((p) => (
              <li key={p.text}>
                <span className={styles.perkIcon}>{p.icon}</span>
                {p.text}
              </li>
            ))}
          </ul>
          <p className={styles.credit}>
            <Sparkles size={14} /> Designed and developed by Omoha Somtochuku Victor
          </p>
        </div>
        <span className={`${styles.orb} ${styles.orbOne}`} aria-hidden="true" />
        <span className={`${styles.orb} ${styles.orbTwo}`} aria-hidden="true" />
      </aside>

      <main className={styles.panel}>
        <div className={styles.card}>
          <div className={styles.mobileLogo}>
            <SmithMark size={36} />
            <span className={styles.logoTextDark}>{isAdminApp ? "Smith Admin" : "Smith"}</span>
          </div>

          {resetting ? (
            <>
              <h2 className={styles.title}>Reset your password</h2>
              <PasswordResetForm
                defaultEmail={email}
                onCancel={() => setResetting(false)}
                onDone={() => {
                  setResetting(false);
                  setTab("signin");
                  setPassword("");
                  setInfo("Password updated. Log in with your new password.");
                }}
              />
            </>
          ) : (
            <>
              {signupsOpen && (
                <div className={styles.tabs} role="tablist" aria-label="Account">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "signup"}
                    className={`${styles.tab} ${activeTab === "signup" ? styles.tabActive : ""}`}
                    onClick={() => switchTab("signup")}
                  >
                    Create account
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "signin"}
                    className={`${styles.tab} ${activeTab === "signin" ? styles.tabActive : ""}`}
                    onClick={() => switchTab("signin")}
                  >
                    Log in
                  </button>
                </div>
              )}

              <h2 className={styles.title}>
                {isAdminApp
                  ? "Admin log in"
                  : activeTab === "signup"
                    ? oldUser
                      ? "Welcome back! Create your account"
                      : "Create your account"
                    : "Welcome back"}
              </h2>
              <p className={styles.subtitle}>
                {isAdminApp
                  ? "Only the Smith owner can open the dashboard."
                  : activeTab === "signup"
                    ? oldUser
                      ? "Smith now has accounts. Set yours up in a few seconds. Your chats on this device are kept."
                      : "It takes a few seconds. You will stay signed in on this device."
                    : "Log in to pick up where you left off."}
              </p>

              {notice && (
                <div className={styles.alert} role="alert">
                  {notice}
                </div>
              )}
              {!signupsOpen && !isAdminApp && (
                <div className={styles.infoBox}>New sign-ups are closed right now. Existing accounts can still log in.</div>
              )}
              {info && <div className={styles.infoBox}>{info}</div>}
              {error && (
                <div className={styles.alert} role="alert">
                  {error}
                </div>
              )}

              <form className={styles.form} onSubmit={submit} noValidate={false}>
                {activeTab === "signup" && (
                  <label className={styles.field}>
                    <span>Your name</span>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      autoComplete="name"
                      maxLength={60}
                      disabled={busy}
                      required
                    />
                  </label>
                )}
                <label className={styles.field}>
                  <span>Email</span>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@email.com"
                    autoComplete="email"
                    inputMode="email"
                    disabled={busy}
                    required
                  />
                </label>
                <label className={styles.field}>
                  <span>Password</span>
                  <span className={styles.passwordWrap}>
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={activeTab === "signup" ? "At least 8 characters" : "Your password"}
                      autoComplete={activeTab === "signup" ? "new-password" : "current-password"}
                      disabled={busy}
                      required
                      className={styles.passwordInput}
                    />
                    <button
                      type="button"
                      className={styles.eye}
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>

                {activeTab === "signin" && needCode && (
                  <label className={styles.field}>
                    <span>Authenticator code</span>
                    <Input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="6-digit code"
                      maxLength={8}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      disabled={busy}
                      autoFocus
                    />
                  </label>
                )}

                {activeTab === "signin" && (
                  <button type="button" className={styles.forgot} onClick={() => setResetting(true)}>
                    Forgot password?
                  </button>
                )}

                <Button type="submit" size="lg" shape="pill" disabled={busy} className={styles.submit}>
                  {busy ? (
                    <>
                      <Spinner size="sm" /> {activeTab === "signup" ? "Creating your account…" : "Logging in…"}
                    </>
                  ) : activeTab === "signup" ? (
                    "Create account"
                  ) : (
                    "Log in"
                  )}
                </Button>
              </form>

              {!isAdminApp && (
                <p className={styles.fine}>
                  You stay signed in on this device until you log out, so you will not be asked again.
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
};

