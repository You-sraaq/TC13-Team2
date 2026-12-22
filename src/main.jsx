// ES Module imports:
// `createRoot` is a named import from "react-dom/client" (React 18+ API).
// It connects React's virtual DOM to a real DOM node in index.html.
import { createRoot } from "react-dom/client";

// Default import of our root React component.
// Note: Vite uses the modern "automatic JSX runtime", so we don't need `import React from "react"` just to write JSX.
import App from "./App.jsx";

// Importing CSS directly in JS tells Vite to bundle and inject these styles into the page.
import "./styles.css";

// 1. `document.getElementById("root")` finds the `<div id="root"></div>` in index.html.
// 2. `createRoot(...)` creates a React root that manages everything inside that DOM element.
// 3. `.render(<App />)` mounts our `App` component and triggers the initial render.
//    JSX tags starting with an uppercase letter (`<App />`) tell React this is a custom component, not an HTML tag.
createRoot(document.getElementById("root")).render(<App />);
