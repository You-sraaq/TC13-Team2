import { DoxaLogo } from "./AuthIcons.jsx";

/**
 * Top Hero section (Section 1 of 4).
 *
 * Includes:
 * - Top navigation bar with `DoxaLogo`, smooth-scroll section links, and `Sign in` button
 * - Split-screen hero backdrop
 * - Hero headline, translated description, and scroll CTA
 */
export function HeroSection({ t, onSignIn, rightImage }) {
  const navLinks = [
    { id: "home", label: t.nav.home },
    { id: "about", label: t.nav.about },
    { id: "contact", label: t.nav.contact },
  ];

  return (
    <section id="home" className="hero-section" aria-label={t.nav.home}>
      <div className="hero-left">
        <header className="hero-nav">
          <a href="#home" className="hero-brand-link" aria-label="Doxa home">
            <DoxaLogo />
          </a>

          <nav className="hero-links" aria-label="Primary navigation">
            {navLinks.map(({ id, label }) => (
              <a key={id} href={`#${id}`} className="hero-nav-link">
                {label}
              </a>
            ))}
          </nav>
        </header>

        <div className="hero-content">
          <h1 className="hero-title">Doxa</h1>
          <p className="hero-subtitle">{t.hero.subtitle}</p>
          <p className="hero-description">{t.hero.description}</p>
          <a href="#contact" className="hero-cta">
            {t.hero.cta}
          </a>
        </div>
      </div>

      <aside className="hero-right">
        <button type="button" className="hero-signin-btn" onClick={onSignIn}>
          {t.hero.signIn}
        </button>

        {/* Reserved slot for the right-side hero image */}
        <div className="hero-right-media">
          {rightImage ? rightImage : null}
        </div>
      </aside>
    </section>
  );
}
