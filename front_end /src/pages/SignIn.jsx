import { useState } from "react";
import { PROVIDERS } from "../components/AuthIcons.jsx";
import {
  ActionLink,
  AuthDivider,
  AuthLayout,
  AuthStatus,
} from "../components/AuthShared.jsx";
import { redirectToProvider } from "../utils/authProviders.js";

export default function SignIn({ onContinue, onNavigateCreateAccount }) {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    const value = identifier.trim();
    if (!value) {
      setError("Please enter your email address or mobile phone number.");
      setStatus("");
      return;
    }
    setError("");
    if (onContinue) {
      onContinue(value);
      return;
    }
    setStatus(`Continuing with "${value}"…`);
  }

  function handleIdentifierChange(e) {
    setIdentifier(e.target.value);
    if (error) setError("");
  }

  return (
    <AuthLayout titleId="signin-title">
      <h1 id="signin-title" className="auth-title">
        Sign in
      </h1>

      <p className="auth-subtitle">
        New user?{" "}
        <ActionLink
          href="/create-account"
          onTrigger={onNavigateCreateAccount}
        >
          Create an account
        </ActionLink>
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-field">
          <label htmlFor="identifier" className="auth-label">
            Email address or mobile phone number
          </label>
          <input
            id="identifier"
            type="text"
            className="auth-input"
            value={identifier}
            onChange={handleIdentifierChange}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "identifier-error" : undefined}
          />
          {error ? (
            <p id="identifier-error" className="auth-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="auth-actions">
          <button type="submit" className="btn-continue">
            Continue
          </button>
        </div>
      </form>

      <AuthDivider />

      <div className="providers">
        {PROVIDERS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="btn-provider"
            onClick={() => redirectToProvider(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <AuthStatus status={status} />

      <div className="auth-more">
        <ActionLink
          href="#more-options"
          onTrigger={() => {
            setError("");
            setStatus("Use your email, phone number, or a linked social provider above to sign in.");
          }}
        >
          More sign-in options
        </ActionLink>
      </div>

      <div className="auth-help">
        <ActionLink
          href="#help"
          onTrigger={() => {
            setError("");
            setStatus("Need help? Enter your registered email or phone number, or create a new account.");
          }}
        >
          Get help signing in
        </ActionLink>
      </div>
    </AuthLayout>
  );
}
