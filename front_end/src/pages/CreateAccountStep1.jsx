import { useState } from "react";
import { DoxaLogo } from "../components/AuthIcons.jsx";
import {
  EyeIcon,
  EyeOffIcon,
  SOCIAL_PROVIDERS,
} from "../components/CreateAccountIcons.jsx";
import "../styles/create-account.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CreateAccountStep1({
  initialEmail = "",
  initialPassword = "",
  onContinue,
  onNavigateSignIn,
}) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(initialPassword);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({ email: "", password: "" });
  const [status, setStatus] = useState("");

  function handleEmailChange(e) {
    setEmail(e.target.value);
    if (errors.email) {
      setErrors((prev) => ({ ...prev, email: "" }));
    }
    if (status) {
      setStatus("");
    }
  }

  function handlePasswordChange(e) {
    setPassword(e.target.value);
    if (errors.password) {
      setErrors((prev) => ({ ...prev, password: "" }));
    }
    if (status) {
      setStatus("");
    }
  }

  function handleSubmit(e) {
    e.preventDefault();

    const trimmedEmail = email.trim();
    const nextErrors = { email: "", password: "" };

    if (!trimmedEmail) {
      nextErrors.email = "Please enter your email address.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Please enter a password.";
    }

    if (nextErrors.email || nextErrors.password) {
      setErrors(nextErrors);
      setStatus("");
      return;
    }

    setErrors({ email: "", password: "" });

    if (onContinue) {
      onContinue({ email: trimmedEmail, password });
      return;
    }

    setStatus(`Continuing account setup for ${trimmedEmail}…`);
  }

  function handleSignInClick(e) {
    e.preventDefault();
    if (onNavigateSignIn) {
      onNavigateSignIn();
      return;
    }
    window.history.pushState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  function handleSocialClick(providerId) {
    setErrors({ email: "", password: "" });
    setStatus(`Continuing with ${providerId}…`);
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="create-account-title">
        <DoxaLogo />

        <p className="auth-step">Step 1 of 2</p>

        <h1 id="create-account-title" className="auth-title">
          Create an account
        </h1>

        <div className="social-circles" role="group" aria-label="Sign up with social provider">
          {SOCIAL_PROVIDERS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="btn-social-circle"
              aria-label={label}
              title={label}
              onClick={() => handleSocialClick(id)}
            >
              <Icon />
            </button>
          ))}
        </div>

        <div className="divider" role="separator">
          <span>Or</span>
        </div>

        <h2 className="signup-heading">Sign up with email</h2>
        <p className="signup-subtitle">
          Already have an account?{" "}
          <a href="/" className="auth-link" onClick={handleSignInClick}>
            Sign in
          </a>
        </p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="signup-email" className="auth-label">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              className="auth-input"
              value={email}
              onChange={handleEmailChange}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "signup-email-error" : undefined}
            />
            {errors.email ? (
              <p id="signup-email-error" className="auth-error" role="alert">
                {errors.email}
              </p>
            ) : null}
          </div>

          <div className="auth-field">
            <label htmlFor="signup-password" className="auth-label">
              Password
            </label>
            <div className="password-wrapper">
              <input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                className="auth-input"
                value={password}
                onChange={handlePasswordChange}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? "signup-password-error" : undefined}
              />
              <button
                type="button"
                className="btn-password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeIcon /> : <EyeOffIcon />}
              </button>
            </div>
            {errors.password ? (
              <p id="signup-password-error" className="auth-error" role="alert">
                {errors.password}
              </p>
            ) : null}
          </div>

          <div className="auth-actions signup-actions">
            <button type="submit" className="btn-continue">
              Continue
            </button>
          </div>
        </form>

        {status ? (
          <p className="auth-status" role="status">
            {status}
          </p>
        ) : null}
      </section>
    </main>
  );
}
