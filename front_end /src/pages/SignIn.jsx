import { useEffect, useState } from "react";
import { AuthLayout, AuthStatus } from "../components/AuthShared.jsx";
import { ForgotPasswordView } from "../components/ForgotPasswordView.jsx";
import { SignInView } from "../components/SignInView.jsx";
import { startOAuthFlow } from "../utils/authProviders.js";

export default function SignIn({
  oauthResult,
  onNavigateCreateAccount,
  onHrSignIn,
  onEvaluatorSignIn,
}) {
  const [step, setStep] = useState("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!oauthResult) return;
    if (oauthResult.error) {
      setError(oauthResult.error);
      setStatus("");
    } else if (oauthResult.profile) {
      const label =
        oauthResult.profile.name ||
        oauthResult.profile.email ||
        oauthResult.profile.provider;
      setError("");
      setStatus(`Signed in with ${oauthResult.profile.provider} as ${label}.`);
    }
  }, [oauthResult]);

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

    const normalizedEmail = identifier.trim().toLowerCase();
    if (normalizedEmail === "hrr.@gmail.com" && password === "123456") {
      setError("");
      setStatus("");
      onHrSignIn?.();
      return;
    }

    if (normalizedEmail === "evaluator@gmail.com" && password === "123456") {
      setError("");
      setStatus("");
      onEvaluatorSignIn?.();
      return;
    }

    setError("");
    setStatus(`Signing in as "${identifier.trim()}"…`);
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
    <AuthLayout titleId="signin-title">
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
