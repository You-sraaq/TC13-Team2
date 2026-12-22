import { DoxaLogo } from "./AuthIcons.jsx";

export function AuthLayout({ titleId, onBackToHome, children }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby={titleId}>
        {onBackToHome ? (
          <a
            href="/"
            className="hero-brand-link"
            aria-label="Back to Doxa home"
            onClick={(event) => {
              event.preventDefault();
              onBackToHome();
            }}
          >
            <DoxaLogo />
          </a>
        ) : (
          <DoxaLogo />
        )}
        {children}
      </section>
    </main>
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
