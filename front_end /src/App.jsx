import { useEffect, useState } from "react";
import { LandingPage } from "./components/LandingPage.jsx";
import { TRANSLATIONS } from "./i18n/translations.js";
import CreateAccountFlow from "./pages/CreateAccountFlow.jsx";
import EvaluatorDashboard from "./pages/EvaluatorDashboard.jsx";
import HRDashboard from "./pages/HRDashboard.jsx";
import SignIn from "./pages/SignIn.jsx";
import { handleOAuthCallback } from "./utils/authProviders.js";

function getRoute() {
  const { pathname, hash } = window.location;
  if (pathname === "/evaluator" || hash === "#evaluator") {
    return "evaluator";
  }
  if (pathname === "/hr" || hash === "#hr") {
    return "hr";
  }
  if (pathname === "/create-account/step-2" || hash === "#create-account-step-2") {
    return "create-account-step-2";
  }
  if (pathname === "/create-account" || hash === "#create-account") {
    return "create-account-step-1";
  }
  if (pathname === "/sign-in" || hash === "#sign-in") {
    return "sign-in";
  }
  return "landing";
}

export default function App() {
  const [route, setRoute] = useState(getRoute);
  const [lang, setLang] = useState("fr");
  const [oauthResult, setOauthResult] = useState(null);

  useEffect(() => {
    const syncRoute = () => setRoute(getRoute());
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  useEffect(() => {
    if (!window.location.pathname.startsWith("/auth/callback/")) return;

    handleOAuthCallback()
      .then((result) => setOauthResult(result))
      .catch((err) =>
        setOauthResult({ error: err?.message || "Authentication failed." })
      )
      .finally(() => {
        window.history.replaceState({}, "", "/sign-in");
        setRoute("sign-in");
      });
  }, []);

  function navigate(path) {
    window.history.pushState({}, "", path);
    setRoute(getRoute());
    window.scrollTo(0, 0);
  }

  if (route === "landing") {
    return (
      <LandingPage
        lang={lang}
        t={TRANSLATIONS[lang]}
        onChangeLang={setLang}
        onSignIn={() => navigate("/sign-in")}
      />
    );
  }

  function handleLogout() {
    localStorage.removeItem("doxa_auth_profile");
    sessionStorage.removeItem("doxa_oauth_state");
    setOauthResult(null);
    navigate("/");
  }

  if (route === "hr") {
    return <HRDashboard onLogout={handleLogout} />;
  }

  if (route === "evaluator") {
    return <EvaluatorDashboard onLogout={handleLogout} />;
  }

  if (route === "sign-in") {
    return (
      <SignIn
        oauthResult={oauthResult}
        onNavigateCreateAccount={() => navigate("/create-account")}
        onHrSignIn={() => navigate("/hr")}
        onEvaluatorSignIn={() => navigate("/evaluator")}
      />
    );
  }

  return (
    <CreateAccountFlow
      step={route === "create-account-step-2" ? 2 : 1}
      onNavigateStep2={() => navigate("/create-account/step-2")}
      onNavigateSignIn={() => navigate("/sign-in")}
    />
  );
}
