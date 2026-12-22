import { useState } from "react";

/** Contact area: a translated list of contact methods and a local message form. */
// Static SVG icons hoisted outside the component (`rendering-hoist-jsx`).
const phoneIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z" />
  </svg>
);

const emailIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z" />
  </svg>
);

const locationIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" />
  </svg>
);

const CONTACT_ITEMS = [
  { id: "phone", icon: phoneIcon, text: "+1012 3456 789" },
  { id: "email", icon: emailIcon, text: "demo@gmail.com" },
  { id: "location", icon: locationIcon, text: "Alger , Dar El Bieda" },
];

// Static contact list hoisted outside the component (`rendering-hoist-jsx`).
const contactList = (
  <ul className="contact-list">
    {CONTACT_ITEMS.map(({ id, icon, text }) => (
      <li key={id} className="contact-item">
        <span className="contact-icon">{icon}</span>
        <span>{text}</span>
      </li>
    ))}
  </ul>
);

const INITIAL_FORM = {
  firstName: "",
  lastName: "",
  message: "",
  email: "",
};

/**
 * Contact section (Section 3 of 4).
 * Left column shows Doxa contact details; right column renders the controlled form.
 */
export function ContactSection({ t }) {
  // `form` stores the current field text; error/status drive inline feedback.
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
  }

  function handleSubmit(e) {
    // Validate required fields and report a local confirmation without a backend.
    e.preventDefault();

    if (!form.firstName.trim() || !form.email.trim() || !form.message.trim()) {
      setError(t.contact.errorRequired);
      setStatus("");
      return;
    }

    setError("");
    setStatus(`${t.contact.sentPrefix} ${form.email.trim()}.`);
    setForm(INITIAL_FORM);
  }

  return (
    <section
      id="contact"
      className="contact-section"
      aria-labelledby="contact-heading"
    >
      <div className="contact-info">
        <h2 id="contact-heading" className="contact-heading">
          {t.contact.heading}
        </h2>
        {contactList}
      </div>

      <div className="contact-form-wrap">
        <form className="contact-form" onSubmit={handleSubmit} noValidate>
          <div className="contact-field">
            <label htmlFor="contact-first-name" className="contact-label">
              {t.contact.firstName}
            </label>
            <input
              id="contact-first-name"
              type="text"
              className="contact-input"
              value={form.firstName}
              onChange={(e) => updateField("firstName", e.target.value)}
            />
          </div>

          <div className="contact-field">
            <label htmlFor="contact-last-name" className="contact-label">
              {t.contact.lastName}
            </label>
            <input
              id="contact-last-name"
              type="text"
              className="contact-input"
              value={form.lastName}
              onChange={(e) => updateField("lastName", e.target.value)}
            />
          </div>

          <div className="contact-field">
            <label htmlFor="contact-message" className="contact-label">
              {t.contact.message}
            </label>
            <input
              id="contact-message"
              type="text"
              className="contact-input"
              value={form.message}
              onChange={(e) => updateField("message", e.target.value)}
            />
          </div>

          <div className="contact-field">
            <label htmlFor="contact-email" className="contact-label">
              {t.contact.email}
            </label>
            <input
              id="contact-email"
              type="email"
              className="contact-input"
              value={form.email}
              onChange={(e) => updateField("email", e.target.value)}
            />
          </div>

          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}

          {status ? (
            <p className="contact-status" role="status">
              {status}
            </p>
          ) : null}

          <div className="contact-actions">
            <button type="submit" className="contact-submit">
              {t.contact.submit}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
