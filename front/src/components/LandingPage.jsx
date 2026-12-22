// Direct imports (avoid barrel files per `bundle-barrel-imports`).
import { HeroSection } from "./HeroSection.jsx";
import { ContactSection } from "./ContactSection.jsx";
import { FooterSection } from "./FooterSection.jsx";

/**
 * 4-section Doxa landing page:
 * 1. Hero + Navbar (`#home`)
 * 2. About us placeholder (`#about`)
 * 3. Contact section (`#contact`)
 * 4. Footer section (`#footer`)
 */
export function LandingPage({ lang, t, onChangeLang, onSignIn }) {
  return (
    <div className="landing-page">
      <HeroSection t={t} onSignIn={onSignIn} />

      <section
        id="about"
        className="landing-section landing-section--about"
        aria-labelledby="about-heading"
      >
        <div className="landing-container">
          <h2 id="about-heading" className="landing-heading">
            {t.about.heading}
          </h2>
          <p className="landing-about-copy">
            <strong>
              Doxa is a modern recruitment platform designed to simplify and
              optimize the hiring process.
            </strong>
            <span>
              We connect companies with the right talent through an intelligent,
              secure, and collaborative solution.
            </span>
          </p>
        </div>
      </section>

      <ContactSection t={t} />
      <FooterSection lang={lang} t={t} onChangeLang={onChangeLang} />
    </div>
  );
}
