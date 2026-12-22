import { useState } from "react";

// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { DoxaLogo } from "./AuthIcons.jsx";
import { SignInView } from "./SignInView.jsx";
import { ForgotPasswordView } from "./ForgotPasswordView.jsx";

// These local demo credentials determine which dashboard opens after sign-in.
const TEST_ACCOUNTS = [
  { email: "nassim.b@doxa.com", password: "password123", name: "Nassim B.", role: "Department Manager" },
  { email: "recruiter@doxa.com", password: "password123", name: "Nassim B.", role: "Recruiter" },
  { email: "evaluator@doxa.com", password: "password123", name: "Rania Belhadj", role: "Internal Evaluator" },
];

/**
 * 3-step Authentication card ("identifier" -> "password" -> "forgot").
 * Calls `onLoginSuccess` once the user signs in with the test account.
 */
export function AuthPage({ onBackToHome, onLoginSuccess }) {
  // `step` selects the email, password, or recovery screen in this auth flow.
  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  // Derived booleans during render (`rerender-derived-state-no-effect`).
  const isPasswordStep = step === "password";
  const isForgotStep = step === "forgot";

  function handleSubmit(e) {
    // First check that the email exists; on step two check its matching password.
    e.preventDefault();

    if (!isPasswordStep) {
      const value = identifier.trim().toLowerCase();
      if (!value) {
        setError("Please enter your email address or mobile phone number.");
        setStatus("");
        return;
      }

      const account = TEST_ACCOUNTS.find((item) => item.email === value);
      if (!account) {
        setError(`Account not found. Try test email: ${TEST_ACCOUNTS.map((item) => item.email).join(" or ")}`);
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

    const account = TEST_ACCOUNTS.find((item) => item.email === identifier.trim().toLowerCase());
    if (!account || password !== account.password) {
      setError("Incorrect password. Please try again.");
      setStatus("");
      return;
    }

    setError("");
    setStatus("");
    onLoginSuccess({
      email: account.email,
      name: account.name,
      role: account.role,
    });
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
