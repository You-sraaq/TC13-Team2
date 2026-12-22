import { useState } from "react";

// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { LandingPage } from "./components/LandingPage.jsx";
import { AuthPage } from "./components/AuthPage.jsx";
import { ManagerPage } from "./components/ManagerPage.jsx";
import { RecruiterPage } from "./components/RecruiterPage.jsx";
import { InternalEvaluatorPage } from "./components/InternalEvaluatorPage.jsx";
import { TRANSLATIONS } from "./i18n/translations.js";

/**
 * Root component: routes the landing page, sign-in flow, and role dashboards.
 */
export default function App() {
  const [page, setPage] = useState("landing");
  const [lang, setLang] = useState("fr");
  const [user, setUser] = useState(null);

  function navigateTo(nextPage) {
    setPage(nextPage);
    window.scrollTo(0, 0);
  }

  function handleLoginSuccess(loggedInUser) {
    setUser(loggedInUser);
    navigateTo(loggedInUser.role === "Recruiter" ? "recruiter" : loggedInUser.role === "Internal Evaluator" ? "evaluator" : "manager");
  }

  function handleSignOut() {
    setUser(null);
    navigateTo("landing");
  }

  if (page === "manager") {
    return <ManagerPage user={user} onSignOut={handleSignOut} />;
  }

  if (page === "recruiter") {
    return <RecruiterPage user={user} onSignOut={handleSignOut} />;
  }

  if (page === "evaluator") {
    return <InternalEvaluatorPage user={user} onSignOut={handleSignOut} />;
  }

  if (page === "signin") {
    return (
      <AuthPage
        onBackToHome={() => navigateTo("landing")}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <LandingPage
      lang={lang}
      t={TRANSLATIONS[lang]}
      onChangeLang={setLang}
      onSignIn={() => navigateTo("signin")}
    />
  );
}
