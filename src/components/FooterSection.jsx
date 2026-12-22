import { DoxaLogo } from "./AuthIcons.jsx";

/** Landing-page footer with navigation, social links, and language selection. */
// Static social icons hoisted outside the component (`rendering-hoist-jsx`).
const facebookBadge = (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#000000" />
    <path
      fill="#ffffff"
      d="M13.5 20v-6.5h2.1l.3-2.5h-2.4V9.5c0-.7.2-1.2 1.2-1.2h1.3V6.1c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.1-3.2 3.3V11H8.8v2.5h2.1V20h2.6z"
    />
  </svg>
);

const instagramBadge = (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="6" fill="#000000" />
    <circle cx="12" cy="12" r="4.2" fill="none" stroke="#ffffff" strokeWidth="2" />
    <circle cx="17.2" cy="6.8" r="1.2" fill="#ffffff" />
  </svg>
);

const linkedinBadge = (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="2" width="20" height="20" rx="4" fill="#000000" />
    <path
      fill="#ffffff"
      d="M7.5 10v7h2.2v-7H7.5zm1.1-3.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM11.5 10v7h2.2v-3.7c0-1 .7-1.6 1.5-1.6s1.3.5 1.3 1.6V17h2.2v-4.2c0-2-1.1-3-2.6-3a2.4 2.4 0 0 0-2.4 1.3V10h-2.2z"
    />
  </svg>
);

const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://www.facebook.com/login/", icon: facebookBadge },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/accounts/login/", icon: instagramBadge },
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/login", icon: linkedinBadge },
];

const LANGUAGES = [
  { code: "fr", label: "Francais" },
  { code: "en", label: "Anglais" },
];

const footerBrand = (
  <a href="#home" className="hero-brand-link" aria-label="Doxa home">
    <DoxaLogo />
  </a>
);

/**
 * Footer section (Section 4 of 4).
 * Renders Doxa brand mark, Website Links (with Home), Social Media, and interactive Languages selector.
 */
export function FooterSection({ lang, t, onChangeLang }) {
  const websiteLinks = [
    { href: "#home", label: t.footer.home },
    { href: "#about", label: t.footer.about },
    { href: "#contact", label: t.footer.contact },
  ];

  return (
    <footer id="footer" className="landing-footer" aria-label="Footer">
      <div className="footer-inner">
        <div className="footer-brand">{footerBrand}</div>

        <div className="footer-columns">
          <div className="footer-col">
            <h3 className="footer-heading">{t.footer.websiteLinks}</h3>
            <ul className="footer-list">
              {websiteLinks.map(({ href, label }) => (
                <li key={href}>
                  <a href={href} className="footer-link">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-col">
            <h3 className="footer-heading">{t.footer.socialMedia}</h3>
            <ul className="footer-list">
              {SOCIAL_LINKS.map(({ id, label, href, icon }) => (
                <li key={id}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="footer-link footer-social"
                  >
                    {icon}
                    <span>{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-col">
            <h3 className="footer-heading">{t.footer.languages}</h3>
            <ul className="footer-list">
              {LANGUAGES.map(({ code, label }) => {
                const isActive = lang === code;
                return (
                  <li key={code}>
                    <button
                      type="button"
                      className={
                        isActive ? "footer-lang footer-lang--active" : "footer-lang"
                      }
                      onClick={() => onChangeLang(code)}
                      aria-pressed={isActive}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
