/**
 * Brand and OAuth provider SVG icons used on the Doxa sign-in page.
 *
 * React concept — Component Organization & Separation of Concerns:
 * Keeping purely visual/icon components in a separate module keeps `App.jsx`
 * focused on state, user interactions, and page layout.
 *
 * Performance concept — Hoisting Static JSX (`rendering-hoist-jsx`):
 * Notice that `doxaLogo`, `googleIcon`, `facebookIcon`, and `appleIcon` are
 * defined as constants *outside* the component functions.
 * Why? Because their JSX never changes (no props, no state). Defining them at
 * module level means React creates the JSX element objects once when the file
 * loads, rather than recreating them on every single re-render.
 */

// Static JSX element for the Doxa brand mark + wordmark.
// Note: In JSX, HTML attributes use camelCase:
// - `class` becomes `className` (because `class` is a reserved keyword in JavaScript)
// - `stroke-width` becomes `strokeWidth`, `stroke-linecap` becomes `strokeLinecap`
// - `aria-hidden="true"` hides purely decorative icons from screen readers.
const doxaLogo = (
  <div className="brand">
    <svg
      width="26"
      height="20"
      viewBox="0 0 26 20"
      fill="none"
      aria-hidden="true"
    >
      <line x1="2" y1="2" x2="2" y2="18" stroke="#1A56F0" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7.5 4.2C9.5 6.8 9.5 13.2 7.5 15.8" stroke="#1A56F0" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M13 2.8C16 6.4 16 13.6 13 17.2" stroke="#1A56F0" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M18.5 1.5C22.2 6 22.2 14 18.5 18.5" stroke="#1A56F0" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
    <span className="brand__name">Doxa</span>
  </div>
);

/**
 * Named export of a React function component.
 * A React component is just a JavaScript function that returns JSX (UI).
 * We use a named export (`export function ...`) so other files can import it
 * with curly braces: `import { DoxaLogo } from "./components/AuthIcons.jsx"`.
 */
export function DoxaLogo() {
  return doxaLogo;
}

// Static JSX for the 4-color Google "G" mark.
const googleIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.11z"
    />
    <path
      fill="#EA4335"
      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

/** Official 4-color Google "G" mark component. */
export function GoogleIcon() {
  return googleIcon;
}

// Static JSX for the Facebook circle badge with white "f" glyph.
const facebookIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#1877F2" />
    <path
      fill="#fff"
      d="M13.5 21v-7.2h2.4l.36-2.8H13.5V9.2c0-.81.23-1.36 1.39-1.36h1.48V5.33c-.26-.03-1.14-.11-2.17-.11-2.15 0-3.62 1.31-3.62 3.72v2.06H8.15v2.8h2.43V21h2.92z"
    />
  </svg>
);

/** Facebook icon component. */
export function FacebookIcon() {
  return facebookIcon;
}

// Static JSX for the solid black Apple logo mark.
const appleIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#000"
      d="M16.37 12.63c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.63 1.11 8.8.73 1.06 1.61 2.25 2.76 2.21 1.11-.04 1.53-.72 2.87-.72 1.34 0 1.72.72 2.89.7 1.2-.02 1.96-1.08 2.69-2.15.85-1.24 1.2-2.44 1.22-2.5-.03-.01-2.37-.91-2.4-3.53zM14.17 6.17c.61-.74 1.02-1.77.91-2.8-.88.04-1.95.59-2.58 1.33-.57.65-1.06 1.7-.93 2.71.98.08 1.99-.5 2.6-1.24z"
    />
  </svg>
);

/** Solid black Apple logo mark component. */
export function AppleIcon() {
  return appleIcon;
}

/**
 * Data-driven list of third-party sign-in providers.
 *
 * React pattern — Data-Driven Rendering:
 * Instead of copy-pasting three nearly identical `<button>` blocks in `App.jsx`,
 * we store the differences in an array of objects and `.map()` over it in JSX.
 *
 * Notice `Icon: GoogleIcon`: in JavaScript, functions are first-class values, so
 * we can store a component reference inside an object and render it later as `<Icon />`!
 */
export const PROVIDERS = [
  { id: "Google", label: "Continue with Google", Icon: GoogleIcon },
  { id: "Facebook", label: "Continue with Facebook", Icon: FacebookIcon },
  { id: "Apple", label: "Continue with Apple", Icon: AppleIcon },
];
