import { useState } from "react";

// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { LandingPage } from "./components/LandingPage.jsx";
import { AuthPage } from "./components/AuthPage.jsx";
import { TRANSLATIONS } from "./i18n/translations.js";

/**
 * Root component: switches cleanly between the 4-section Landing Page
 * and the Sign-in / Forgotten Password flow, and holds the active UI language.
 */
export default function App() {
  const [page, setPage] = useState("landing");
  const [lang, setLang] = useState("fr");

  function navigateTo(nextPage) {
    setPage(nextPage);
    window.scrollTo(0, 0);
  }

  return page === "signin" ? (
    <AuthPage onBackToHome={() => navigateTo("landing")} />
  ) : (
    <LandingPage
      lang={lang}
      t={TRANSLATIONS[lang]}
      onChangeLang={setLang}
      onSignIn={() => navigateTo("signin")}
    />
  );
}
