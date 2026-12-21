import { useState } from "react";

// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { DoxaLogo } from "./AuthIcons.jsx";
import { SignInView } from "./SignInView.jsx";
import { ForgotPasswordView } from "./ForgotPasswordView.jsx";

/**
 * 3-step Authentication card ("identifier" -> "password" -> "forgot").
 * Extracted from `App.jsx` so `App.jsx` stays short and easy to read.
 */
export function AuthPage({ onBackToHome }) {
  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  // Derived booleans during render (`rerender-derived-state-no-effect`).
  const isPasswordStep = step === "password";
  const isForgotStep = step === "forgot";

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

  function goToStep(nextStep) {
    setError("");
    setStatus("");
    if (nextStep === "identifier") setPassword("");
    setStep(nextStep);
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="signin-title">
        <a
          href="#home"
          className="hero-brand-link"
          aria-label="Back to Doxa home"
          onClick={(e) => {
            e.preventDefault();
            onBackToHome();
          }}
        >
          <DoxaLogo />
        </a>

        {isForgotStep ? (
          <ForgotPasswordView
            onConfirm={(code) =>
              handleAction(`Verified OTP "${code}" for "${identifier.trim()}"…`)
            }
            onBack={() => goToStep("password")}
            onSignIn={() => goToStep("identifier")}
          />
        ) : (
          <SignInView
            isPasswordStep={isPasswordStep}
            value={isPasswordStep ? password : identifier}
            error={error}
            onChange={(nextValue) =>
              updateField(isPasswordStep ? setPassword : setIdentifier, nextValue)
            }
            onSubmit={handleSubmit}
            onForgotPassword={() => goToStep("forgot")}
            onAction={handleAction}
          />
        )}

        {status ? (
          <p className="auth-status" role="status">
            {status}
          </p>
        ) : null}
      </section>
    </main>
  );
}
