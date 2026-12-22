import { useState } from "react";
import { ActionLink } from "../components/ActionLink.jsx";
import { AuthLayout, AuthStatus } from "../components/AuthShared.jsx";
import "../styles/create-account.css";

const COUNTRIES = [
  "United States",
  "Canada",
  "United Kingdom",
  "France",
  "Germany",
  "Japan",
  "South Korea",
  "Australia",
  "India",
  "Brazil",
  "Morocco",
  "Algeria",
];

const STORAGE_KEY = "doxa_pending_profile";

export default function CreateAccountStep2({ email = "", onNavigateSignIn }) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    birthMonth: "",
    birthYear: "",
    country: "",
  });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState("");

  function updateField(field) {
    return (e) => {
      const value = e.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: "" }));
      if (status) setStatus("");
    };
  }

  function validate() {
    const next = {};
    if (!form.firstName.trim()) next.firstName = "First name is required.";
    if (!form.lastName.trim()) next.lastName = "Last name is required.";

    const monthNum = Number(form.birthMonth.trim());
    if (!form.birthMonth.trim() || !Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
      next.birthMonth = "Enter a valid month (1–12).";
    }

    const currentYear = new Date().getFullYear();
    const yearNum = Number(form.birthYear.trim());
    if (!/^\d{4}$/.test(form.birthYear.trim()) || yearNum < 1900 || yearNum > currentYear) {
      next.birthYear = `Enter a valid 4-digit year (1900–${currentYear}).`;
    }

    if (!form.country) next.country = "Please select a country/region.";
    return next;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setStatus("");
      return;
    }

    const profileData = {
      email: email || undefined,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      birthMonth: Number(form.birthMonth.trim()),
      birthYear: Number(form.birthYear.trim()),
      country: form.country,
      savedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profileData));
    } catch {
      setErrors({ form: "Unable to save profile data locally." });
      return;
    }

    setErrors({});
    setStatus(
      `Profile details saved locally for ${profileData.firstName} ${profileData.lastName}.`
    );
  }

  return (
    <AuthLayout titleId="create-account-step2-title">
      <p className="auth-step">Step 2 of 2</p>

      <h1 id="create-account-step2-title" className="auth-title">
        Create an account
      </h1>

      <p className="signup-subtitle">
        Already have an account?{" "}
        <ActionLink href="/sign-in" onTrigger={onNavigateSignIn}>
          Sign in
        </ActionLink>
      </p>

      <form className="auth-form step2-form" onSubmit={handleSubmit} noValidate>
        <div className="step2-grid">
          <div className="auth-field">
            <label htmlFor="first-name" className="auth-label">
              First name
            </label>
            <input
              id="first-name"
              type="text"
              autoComplete="given-name"
              className="auth-input"
              value={form.firstName}
              onChange={updateField("firstName")}
              aria-invalid={Boolean(errors.firstName)}
              aria-describedby={errors.firstName ? "first-name-error" : undefined}
            />
            {errors.firstName ? (
              <p id="first-name-error" className="auth-error" role="alert">
                {errors.firstName}
              </p>
            ) : null}
          </div>

          <div className="auth-field">
            <label htmlFor="last-name" className="auth-label">
              Last name
            </label>
            <input
              id="last-name"
              type="text"
              autoComplete="family-name"
              className="auth-input"
              value={form.lastName}
              onChange={updateField("lastName")}
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={errors.lastName ? "last-name-error" : undefined}
            />
            {errors.lastName ? (
              <p id="last-name-error" className="auth-error" role="alert">
                {errors.lastName}
              </p>
            ) : null}
          </div>
        </div>

        <div className="step2-grid step2-dob-grid">
          <div className="auth-field">
            <span className="auth-label dob-heading">Date of birth</span>
            <label htmlFor="birth-month" className="auth-label">
              Month
            </label>
            <input
              id="birth-month"
              type="text"
              inputMode="numeric"
              maxLength={2}
              autoComplete="bday-month"
              className="auth-input"
              value={form.birthMonth}
              onChange={updateField("birthMonth")}
              aria-invalid={Boolean(errors.birthMonth)}
              aria-describedby={errors.birthMonth ? "birth-month-error" : undefined}
            />
            {errors.birthMonth ? (
              <p id="birth-month-error" className="auth-error" role="alert">
                {errors.birthMonth}
              </p>
            ) : null}
          </div>

          <div className="auth-field">
            <label htmlFor="birth-year" className="auth-label">
              Year
            </label>
            <input
              id="birth-year"
              type="text"
              inputMode="numeric"
              maxLength={4}
              autoComplete="bday-year"
              className="auth-input"
              value={form.birthYear}
              onChange={updateField("birthYear")}
              aria-invalid={Boolean(errors.birthYear)}
              aria-describedby={errors.birthYear ? "birth-year-error" : undefined}
            />
            {errors.birthYear ? (
              <p id="birth-year-error" className="auth-error" role="alert">
                {errors.birthYear}
              </p>
            ) : null}
          </div>
        </div>

        <div className="auth-field">
          <div className="country-select-wrapper">
            <select
              id="country-region"
              aria-label="Country/region"
              autoComplete="country-name"
              className="country-select"
              value={form.country}
              onChange={updateField("country")}
              aria-invalid={Boolean(errors.country)}
              aria-describedby={errors.country ? "country-error" : undefined}
            >
              <option value="">Country/region</option>
              {COUNTRIES.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
            <svg
              className="country-chevron"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M6 9l6 6 6-6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          {errors.country ? (
            <p id="country-error" className="auth-error" role="alert">
              {errors.country}
            </p>
          ) : null}
        </div>

        {errors.form ? (
          <p className="auth-error" role="alert">
            {errors.form}
          </p>
        ) : null}

        <div className="auth-actions step2-actions">
          <button type="submit" className="btn-continue">
            Create account
          </button>
        </div>
      </form>

      <AuthStatus status={status} />
    </AuthLayout>
  );
}
