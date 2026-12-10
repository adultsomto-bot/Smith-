import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../helpers/useAuth";
import { AuthScreen } from "../components/AuthScreen";
import { SplashScreen } from "../components/AccessScreens";

// /login: the same sign-in and sign-up screen Smith shows. Signed-in people go straight to Smith.
export default function LoginPage() {
  const { authState } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (authState.type === "authenticated") navigate("/", { replace: true });
  }, [authState.type, navigate]);

  if (authState.type === "loading" || authState.type === "authenticated") return <SplashScreen />;

  return (
    <>
      <title>Log in · Smith</title>
      <meta name="theme-color" content="#3db2f0" />
      <AuthScreen
        notice={
          authState.errorMessage && /suspended/i.test(authState.errorMessage) ? authState.errorMessage : undefined
        }
      />
    </>
  );
}

