import { ActionLink } from "./ActionLink.jsx";
import { SignInForm } from "./SignInForm.jsx";

export function SignInView({
  isPasswordStep,
  value,
  error,
  onChange,
  onSubmit,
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

      {/* Accounts are created by HR with a role: there is no self sign-up, social sign-in or password reset. */}
      {!isPasswordStep ? <p className="auth-subtitle">No account? HR creates it for you.</p> : null}

      <SignInForm
        isPasswordStep={isPasswordStep}
        value={value}
        error={error}
        onChange={onChange}
        onSubmit={onSubmit}
      />

      <div className="auth-help">
        <ActionLink
          href="#help"
          onTrigger={() =>
            onAction("Need help? Sign in with your work email. If you have no account or forgot your password, contact HR.")
          }
        >
          Get help signing in
        </ActionLink>
      </div>
    </>
  );
}
