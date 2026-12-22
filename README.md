will do it later
# Doxa

Doxa is a React application built with Vite. It includes a landing page, a demo sign-in flow, and dashboards for managers, recruiters, and internal evaluators.

## Run the project

```bash
npm install
npm run dev
```

Vite prints the local URL, usually `http://localhost:5173`. Run `npm run build` to create the production bundle in `dist/`.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Department Manager | `nassim.b@doxa.com` | `password123` |
| Recruiter | `recruiter@doxa.com` | `password123` |
| Internal Evaluator | `evaluator@doxa.com` | `password123` |

These are local demo accounts defined in `src/components/AuthPage.jsx`. Sign-in is not connected to a server or real authentication service.

## Project structure

- `src/App.jsx` — owns the current page, language, signed-in user, and role-based dashboard routing.
- `src/components/` — page components and smaller reusable UI components.
- `src/assets/` — SVG backgrounds, illustrations, and icons used by the pages.
- `src/i18n/translations.js` — translated landing-page text.
- `src/styles.css` — shared and page-specific styles, including responsive layouts.
- `src/main.jsx` — creates the React root and renders `App`.
- `index.html` — browser document and React mount point.
- `vite.config.js` — Vite configuration and React plugin.
- `package.json` / `package-lock.json` — project commands and locked npm dependencies.

## Main pages and components

| File | Purpose |
| --- | --- |
| `src/components/LandingPage.jsx` | Arranges the landing page sections. |
| `src/components/HeroSection.jsx` | Landing-page navigation and hero content. |
| `src/components/ContactSection.jsx` | Contact details and message form. |
| `src/components/FooterSection.jsx` | Footer links and language selection. |
| `src/components/AuthPage.jsx` | Checks demo account details and routes signed-in users. |
| `src/components/SignInView.jsx` / `SignInForm.jsx` | Email and password sign-in screens. |
| `src/components/ForgotPasswordView.jsx` | Six-digit code entry for the password recovery screen. |
| `src/components/ManagerPage.jsx` | Manager navigation, requests table, request form, evaluation grid, candidate reports, and chatbot. |
| `src/components/NewRequestForm.jsx` | Three-step hiring request form and validation. |
| `src/components/RecruiterPage.jsx` | Job offer form and candidate applications review. |
| `src/components/InternalEvaluatorPage.jsx` | Appointment workspace and scheduling assistant. |

## Key interactions

- Sign-in checks the email first, then checks its password. Successful sign-in opens the dashboard for that account's role.
- The manager can filter and search requests, view five requests per page, submit a new request, edit an evaluation grid, and open candidate reports.
- Evaluation grids have a five-point maximum.
- Recruiters can submit job offer details, choose search channels, review candidates, record a Yes/No decision, and open the applicant documents view.
- Internal evaluators can choose manual or automatic scheduling in the appointment assistant.
- The manager, recruiter, and evaluator sidebars include a Log out button.

## React terms

- **State** stores values that can change while a page is open, such as a selected tab or typed form value.
- **Props** pass values and callbacks from a parent component to a child component.
- **Conditional rendering** displays the page or component selected by the app's state.
- **Controlled input** means React state supplies an input's value and updates it through `onChange`.
