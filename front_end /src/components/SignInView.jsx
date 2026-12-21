import { ActionLink } from "./ActionLink.jsx";
import { SignInForm } from "./SignInForm.jsx";
import { OAuthProviders } from "./OAuthProviders.jsx";

export function SignInView({
  isPasswordStep,
  value,
  error,
  onChange,
  onSubmit,
  onForgotPassword,
  onCreateAccount,
  onSelectProvider,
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
          <ActionLink href="/create-account" onTrigger={onCreateAccount}>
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

      <OAuthProviders onSelectProvider={onSelectProvider} />

      <div className="auth-more">
        <ActionLink
          href="#more-options"
          onTrigger={() =>
            onAction("Use your email, phone number, or a linked social provider above to sign in.")
          }
        >
          More sign-in options
        </ActionLink>
      </div>

      <div className="auth-help">
        <ActionLink
          href="#help"
          onTrigger={() =>
            onAction("Need help? Enter your registered email or phone number, or create a new account.")
          }
        >
          Get help signing in
        </ActionLink>
      </div>
    </>
  );
}
