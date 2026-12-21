// Direct component imports (avoid barrel files per `bundle-barrel-imports`).
import { ActionLink } from "./ActionLink.jsx";
import { SignInForm } from "./SignInForm.jsx";
import { OAuthProviders } from "./OAuthProviders.jsx";

/**
 * Main Sign-in view (covers both the email/phone step and the password step).
 * Keeping this view in its own file keeps `App.jsx` short and focused on top-level flow.
 */
export function SignInView({
  isPasswordStep,
  value,
  error,
  onChange,
  onSubmit,
  onForgotPassword,
  onAction,
}) {
  return (
    <>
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
            onTrigger={() => onAction("Redirecting to account creation…")}
          >
            Create an account
          </ActionLink>
        </p>
      ) : null}

      <SignInForm
        isPasswordStep={isPasswordStep}
        value={value}
        error={error}
        onChange={onChange}
        onSubmit={onSubmit}
        onForgotPassword={onForgotPassword}
      />

      <OAuthProviders
        onSelectProvider={(id) => onAction(`Continuing with ${id}…`)}
      />

      <div className="auth-more">
        <ActionLink
          href="#more-options"
          onTrigger={() => onAction("Opening more sign-in options…")}
        >
          More sign-in options
        </ActionLink>
      </div>

      <div className="auth-help">
        <ActionLink
          href="#help"
          onTrigger={() => onAction("Opening sign-in help…")}
        >
          Get help signing in
        </ActionLink>
      </div>
    </>
  );
}
