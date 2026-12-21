import { useRef, useState } from "react";
import { ActionLink } from "./ActionLink.jsx";

const OTP_LENGTH = 6;
const EMPTY_OTP = Array.from({ length: OTP_LENGTH }, () => "");

/**
 * Forgotten Password (OTP verification) view.
 *
 * React concepts demonstrated:
 * - Local `useState` for the 6-digit OTP array (keeps keystroke re-renders local to this component)
 * - `useRef` to hold references to the 6 `<input>` DOM nodes for automatic focus movement
 * - `onPaste` and `onKeyDown` handling for smooth 6-digit OTP entry
 */
export function ForgotPasswordView({ onConfirm, onBack, onSignIn }) {
  const [otp, setOtp] = useState(EMPTY_OTP);
  const [error, setError] = useState("");

  // `useRef` persists an array of DOM input elements across renders without causing re-renders.
  const inputRefs = useRef([]);

  function handleDigitChange(index, rawValue) {
    // Keep only the last numeric digit typed.
    const digit = rawValue.replace(/\D/g, "").slice(-1);

    // Functional state update (`rerender-functional-setstate`) ensures we always copy the latest array.
    setOtp((prev) => {
      const next = [...prev];
      next[index] = digit;
      return next;
    });

    if (error) setError("");

    // Move focus forward automatically when a digit is entered.
    if (digit && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index, e) {
    // On Backspace in an empty box, move focus back to the previous box.
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;

    e.preventDefault();
    const next = Array.from({ length: OTP_LENGTH }, (_, i) => pasted[i] ?? "");
    setOtp(next);
    if (error) setError("");

    // Focus the last filled box (or the next empty one).
    const focusIndex = Math.min(pasted.length, OTP_LENGTH - 1);
    inputRefs.current[focusIndex]?.focus();
  }

  function handleSubmit(e) {
    e.preventDefault();
    const code = otp.join("");

    if (code.length < OTP_LENGTH) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }

    setError("");
    onConfirm(code);
  }

  return (
    <>
      <h1 id="signin-title" className="auth-title auth-title--spaced">
        Forgotten password
      </h1>

      <form className="otp-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-field">
          <label htmlFor="otp-0" className="auth-label">
            Otp
          </label>

          <div className="otp-inputs" onPaste={handlePaste}>
            {otp.map((digit, index) => (
              <input
                key={index}
                id={`otp-${index}`}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                placeholder="#"
                autoFocus={index === 0}
                aria-label={`OTP digit ${index + 1}`}
                aria-invalid={Boolean(error)}
                className="otp-box"
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
              />
            ))}
          </div>

          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="otp-actions">
          <button type="submit" className="btn-confirm">
            Confirm
          </button>
          <button type="button" className="btn-back" onClick={onBack}>
            Back
          </button>
        </div>
      </form>

      <p className="otp-footer">
        Already have an account?{" "}
        <ActionLink href="#signin" onTrigger={onSignIn}>
          Sign in
        </ActionLink>
      </p>
    </>
  );
}
