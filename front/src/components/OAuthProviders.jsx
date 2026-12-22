// Direct import from AuthIcons.jsx (avoid barrel files per `bundle-barrel-imports`).
import { PROVIDERS } from "./AuthIcons.jsx";

// Static "Or" divider hoisted outside the component (`rendering-hoist-jsx`).
const divider = (
  <div className="divider" role="separator">
    <span>Or</span>
  </div>
);

/**
 * Renders the "Or" separator and third-party OAuth sign-in buttons.
 * Uses `.map()` over `PROVIDERS` with a stable `key={id}` on each button.
 */
export function OAuthProviders({ onSelectProvider }) {
  return (
    <>
      {divider}

      <div className="providers">
        {PROVIDERS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="btn-provider"
            onClick={() => onSelectProvider(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
