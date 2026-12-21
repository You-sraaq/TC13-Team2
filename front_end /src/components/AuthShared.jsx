import { DoxaLogo } from "./AuthIcons.jsx";

export function AuthLayout({ titleId, children }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby={titleId}>
        <DoxaLogo />
        {children}
      </section>
    </main>
  );
}

export function ActionLink({ href, onTrigger, children }) {
  return (
    <a
      href={href}
      className="auth-link"
      onClick={(e) => {
        e.preventDefault();
        onTrigger();
      }}
    >
      {children}
    </a>
  );
}

export function AuthDivider() {
  return (
    <div className="divider" role="separator">
      <span>Or</span>
    </div>
  );
}

export function AuthStatus({ status }) {
  return status ? (
    <p className="auth-status" role="status">
      {status}
    </p>
  ) : null;
}
