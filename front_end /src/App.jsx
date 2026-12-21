// `useState` is a built-in React Hook that lets a function component remember
// values between renders and trigger a UI re-render when those values change.
import { useState } from "react";

// Named imports from our local icons module.
import { DoxaLogo, PROVIDERS } from "./components/AuthIcons.jsx";

/**
 * Reusable link component (`ActionLink`).
 *
 * React concepts demonstrated here:
 * 1. **Props (Properties):** `{ href, onTrigger, children }` uses JavaScript
 *    object destructuring to pull values passed into `<ActionLink ...>`.
 * 2. **`children` prop:** A special React prop that automatically contains
 *    whatever JSX/text is placed between `<ActionLink>...</ActionLink>`.
 * 3. **Event handling (`onClick`):** React uses camelCase event props like
 *    `onClick` instead of HTML's lowercase `onclick`.
 */
function ActionLink({ href, onTrigger, children }) {
  return (
    <a
      href={href}
      className="auth-link"
      onClick={(e) => {
        // `e` is React's SyntheticEvent (a cross-browser wrapper around the native DOM event).
        // `e.preventDefault()` stops the browser from jumping to `#...` or reloading the page.
        e.preventDefault();
        // Call the callback function passed down from the parent (`App`).
        onTrigger();
      }}
    >
      {children}
    </a>
  );
}

/**
 * Doxa Sign-in Page (Root Component)
 *
 * Exported as `default` so `main.jsx` can import it without curly braces:
 * `import App from "./App.jsx"`.
 *
 * Whenever any state variable (`identifier`, `error`, `status`) updates via its
 * setter function, React re-runs this `App()` function from top to bottom and
 * efficiently updates only the DOM nodes that changed.
 */
export default function App() {
  // State 1: Controlled value for the email or phone number `<input>`.
  // `useState("")` initializes `identifier` to an empty string `""`.
  // `setIdentifier` is the setter function used to update it.
  const [identifier, setIdentifier] = useState("");

  // State 2: Inline validation error message shown when submitting an empty field.
  const [error, setError] = useState("");

  // State 3: Feedback message confirming which action or OAuth provider was clicked.
  const [status, setStatus] = useState("");

  /**
   * Form submission handler (`onSubmit`).
   * Triggered when the user clicks "Continue" or presses Enter inside the input.
   */
  function handleSubmit(e) {
    // Prevent the browser's default HTML form submission (which would reload the page).
    e.preventDefault();

    // `.trim()` removes leading/trailing whitespace so spaces-only input counts as empty.
    const value = identifier.trim();

    // Early return pattern: handle invalid input first and exit the function.
    if (!value) {
      setError("Please enter your email address or mobile phone number.");
      setStatus("");
      return;
    }

    // Valid input: clear any previous error and show status feedback.
    // Note: Calling multiple state setters in one event handler is automatically
    // batched by React 18 into a single re-render for performance.
    setError("");
    setStatus(`Continuing with "${value}"…`);
  }

  /**
   * Shared handler for secondary actions (social sign-in buttons, account creation, help).
   * Clears any stale field error and displays a status message.
   */
  function handleAction(message) {
    setError("");
    setStatus(message);
  }

  /**
   * Controlled input change handler (`onChange`).
   *
   * React concept — Controlled Component:
   * In HTML, `<input>` manages its own internal value. In React, we make it a
   * "controlled component" by tying `value={identifier}` to state and updating
   * that state on every keystroke via `onChange`. This keeps React state as the
   * single source of truth.
   */
  function handleIdentifierChange(e) {
    // `e.target.value` holds the latest text typed into the `<input>`.
    setIdentifier(e.target.value);

    // Clear the validation error as soon as the user starts typing again.
    if (error) setError("");
  }

  // Everything inside `return (...)` is JSX — a syntax extension that looks like
  // HTML but compiles to JavaScript `React.createElement` / `jsx` calls.
  // Curly braces `{ ... }` inside JSX let you embed any JavaScript expression.
  return (
    <main className="auth-page">
      {/* `aria-labelledby` links this `<section>` to the `<h1>` below for screen readers. */}
      <section className="auth-card" aria-labelledby="signin-title">
        {/* Render our custom brand component */}
        <DoxaLogo />

        {/* Main page heading */}
        <h1 id="signin-title" className="auth-title">
          Sign in
        </h1>

        {/* Account creation prompt. `{" "}` explicitly inserts a space in JSX. */}
        <p className="auth-subtitle">
          New user?{" "}
          {/* Passing props (`href`, `onTrigger`) and `children` ("Create an account") */}
          <ActionLink
            href="#create-account"
            onTrigger={() => handleAction("Redirecting to account creation…")}
          >
            Create an account
          </ActionLink>
        </p>

        {/* `noValidate` disables the browser's built-in validation popup so our custom React error UI handles it. */}
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            {/* In JSX, HTML's `for` attribute becomes `htmlFor` (since `for` is a JS loop keyword). */}
            <label htmlFor="identifier" className="auth-label">
              Email address or mobile phone number
            </label>
            <input
              id="identifier"
              type="text"
              className="auth-input"
              // Controlled input binding: value comes from state, changes update state.
              value={identifier}
              onChange={handleIdentifierChange}
              // Accessibility (ARIA):
              // `aria-invalid` tells screen readers whether the input currently has an error.
              aria-invalid={Boolean(error)}
              // `aria-describedby` links the input to the error message element when an error exists.
              // Passing `undefined` omits the attribute from the DOM completely.
              aria-describedby={error ? "identifier-error" : undefined}
            />
            {/*
              Conditional Rendering with a ternary (`condition ? <JSX /> : null`):
              When `error` is non-empty, render the error `<p>`; otherwise render `null` (nothing).
              Using `? : null` instead of `&&` avoids accidentally rendering `0` or `NaN` in React.
              `role="alert"` tells screen readers to announce the error immediately when it appears.
            */}
            {error ? (
              <p id="identifier-error" className="auth-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <div className="auth-actions">
            {/* `type="submit"` triggers the parent `<form>`'s `onSubmit` handler when clicked. */}
            <button type="submit" className="btn-continue">
              Continue
            </button>
          </div>
        </form>

        {/* Visual divider between email/phone login and OAuth providers */}
        <div className="divider" role="separator">
          <span>Or</span>
        </div>

        {/*
          Rendering a List with `.map()`:
          We transform each object in `PROVIDERS` into a `<button>` element.
          - `key={id}` is required by React on list items so it can track which items
            changed, were added, or removed between renders. Always use a stable unique ID, not array index.
          - `type="button"` prevents these buttons from accidentally submitting the `<form>` if moved inside it.
          - `<Icon />` renders the component reference stored on each provider object.
        */}
        <div className="providers">
          {PROVIDERS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className="btn-provider"
              onClick={() => handleAction(`Continuing with ${id}…`)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Conditional Rendering for live status feedback. `role="status"` announces updates politely to screen readers. */}
        {status ? (
          <p className="auth-status" role="status">
            {status}
          </p>
        ) : null}

        {/* Secondary sign-in options & support links */}
        <div className="auth-more">
          <ActionLink
            href="#more-options"
            onTrigger={() => handleAction("Opening more sign-in options…")}
          >
            More sign-in options
          </ActionLink>
        </div>

        <div className="auth-help">
          <ActionLink
            href="#help"
            onTrigger={() => handleAction("Opening sign-in help…")}
          >
            Get help signing in
          </ActionLink>
        </div>
      </section>
    </main>
  );
}
