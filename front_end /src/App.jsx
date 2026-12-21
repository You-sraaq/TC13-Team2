import { useState } from "react";

// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { DoxaLogo } from "./components/AuthIcons.jsx";
import { ActionLink } from "./components/ActionLink.jsx";
import { SignInForm } from "./components/SignInForm.jsx";
import { OAuthProviders } from "./components/OAuthProviders.jsx";

/**
 * Doxa Sign-in Page (Root Component)
 *
 * Manages the 2-step sign-in state ("identifier" -> "password") and composes
 * smaller, single-purpose UI components from `src/components/`.
 */
export default function App() {
  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  // Derived state during render (`rerender-derived-state-no-effect`).
  const isPasswordStep = step === "password";

  function handleSubmit(e) {
    e.preventDefault();

    if (!isPasswordStep) {
      const value = identifier.trim();
      if (!value) {
        setError("Please enter your email address or mobile phone number.");
        setStatus("");
        return;
      }

      setError("");
      setStatus("");
      setStep("password");
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      setStatus("");
      return;
    }

    setError("");
    setStatus(`Signing in as "${identifier.trim()}"…`);
  }

  function handleAction(message) {
    setError("");
    setStatus(message);
  }

  function updateField(setter, nextValue) {
    setter(nextValue);
    if (error) setError("");
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="signin-title">
        <DoxaLogo />

        <h1
          id="signin-title"
          className={isPasswordStep ? "auth-title auth-title--spaced" : "auth-title"}
        >
          Sign in
        </h1>

        {!isPasswordStep ? (
          <p className="auth-subtitle">
            New user?{" "}
            <ActionLink
              href="#create-account"
              onTrigger={() => handleAction("Redirecting to account creation…")}
            >
              Create an account
            </ActionLink>
          </p>
        ) : null}

        <SignInForm
          isPasswordStep={isPasswordStep}
          value={isPasswordStep ? password : identifier}
          error={error}
          onChange={(nextValue) =>
            updateField(isPasswordStep ? setPassword : setIdentifier, nextValue)
          }
          onSubmit={handleSubmit}
          onForgotPassword={() => handleAction("Opening password recovery…")}
        />

        <OAuthProviders
          onSelectProvider={(id) => handleAction(`Continuing with ${id}…`)}
        />

        {status ? (
          <p className="auth-status" role="status">
            {status}
          </p>
        ) : null}

        <div className="auth-more">
          <ActionLink
            href="#more-options"
            onTrigger={() => handleAction("Opening more sign-in options…")}
          >
            More sign-in options
          </ActionLink>
        </div>

        <div className="auth-help">
          <ActionLink
            href="#help"
            onTrigger={() => handleAction("Opening sign-in help…")}
          >
            Get help signing in
          </ActionLink>
        </div>
      </section>
    </main>
  );
}
