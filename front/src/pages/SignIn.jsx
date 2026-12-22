import { useState } from "react";
import { AuthLayout, AuthStatus } from "../components/AuthShared.jsx";
import { ForgotPasswordView } from "../components/ForgotPasswordView.jsx";
import { SignInView } from "../components/SignInView.jsx";
import { api } from "../api.js";
import { startOAuthFlow } from "../utils/authProviders.js";

export default function SignIn({
  oauthResult,
  onNavigateCreateAccount,
  onBackToHome,
  onLoginSuccess,
}) {
  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(oauthResult?.error || "");
  const [status, setStatus] = useState(() => {
    if (!oauthResult?.profile) return "";
    const label =
      oauthResult.profile.name ||
      oauthResult.profile.email ||
      oauthResult.profile.provider;
    return `Signed in with ${oauthResult.profile.provider} as ${label}.`;
  });

  const [loading, setLoading] = useState(false);
  const isPasswordStep = step === "password";
  const isForgotStep = step === "forgot";

  async function handleSubmit(e) {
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

    if (loading) return;
    setLoading(true);
    setStatus("Signing in…");
    try {
      const { data } = await api("/auth/login", {
        method: "POST",
        body: { email: identifier.trim(), password },
      });
      setError("");
      setStatus("");
      onLoginSuccess(data.user);
    } catch (err) {
      setStatus("");
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleProviderSelect(providerId) {
    setError("");
    setStatus(`Opening ${providerId} sign-in…`);
    const result = startOAuthFlow(providerId);
    if (result?.error) {
      setStatus("");
      setError(result.error);
    }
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
    <AuthLayout titleId="signin-title" onBackToHome={onBackToHome}>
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
          onCreateAccount={onNavigateCreateAccount}
          onSelectProvider={handleProviderSelect}
          onAction={handleAction}
        />
      )}

      <AuthStatus status={status} />
    </AuthLayout>
  );
}
