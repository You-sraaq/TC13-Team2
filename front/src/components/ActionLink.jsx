/**
 * Reusable underlined link (`ActionLink`).
 *
 * React concepts:
 * - Props destructuring (`{ href, onTrigger, children }`)
 * - `children` prop: renders whatever text/JSX is placed inside `<ActionLink>...</ActionLink>`
 * - `e.preventDefault()`: stops the browser from navigating/reloading on `#` links
 */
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
