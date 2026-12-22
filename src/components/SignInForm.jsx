import { ActionLink } from "./ActionLink.jsx";

// Static JSX hoisted outside the component (`rendering-hoist-jsx`) so the
// submit button wrapper isn't recreated on every render.
const submitActions = (
  <div className="auth-actions">
    <button type="submit" className="btn-continue">
      Continue
    </button>
  </div>
);

/**
 * Primary sign-in form supporting both steps:
 * - Step 1 (`isPasswordStep === false`): email/phone input
 * - Step 2 (`isPasswordStep === true`): password input + "Forgotten password" link
 *
 * Receives all data and callbacks via props from `App.jsx` (controlled component pattern).
 */
export function SignInForm({
  isPasswordStep,
  value,
  error,
  onChange,
  onSubmit,
  onForgotPassword,
}) {
  // Derive field attributes from the current step.
  const fieldId = isPasswordStep ? "password" : "identifier";
  const errorId = `${fieldId}-error`;

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <div className="auth-field">
        {/* In JSX, HTML's `for` attribute is written `htmlFor`. */}
        <label htmlFor={fieldId} className="auth-label">
          {isPasswordStep ? "Enter password" : "Email address or mobile phone number"}
        </label>

        {/* `key={fieldId}` mounts a fresh input element when switching from text to password. */}
        <input
          key={fieldId}
          id={fieldId}
          type={isPasswordStep ? "password" : "text"}
          autoComplete={isPasswordStep ? "current-password" : "username"}
          autoFocus={isPasswordStep}
          className="auth-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />

        {/* Conditional rendering with explicit ternary (`rendering-conditional-render`). */}
        {isPasswordStep ? (
          <div className="auth-forgot">
            <ActionLink href="#forgot-password" onTrigger={onForgotPassword}>
              Forgotten password
            </ActionLink>
          </div>
        ) : null}

        {error ? (
          <p id={errorId} className="auth-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {submitActions}
    </form>
  );
}
