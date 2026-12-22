# Doxa Frontend

React + Vite frontend for Doxa. It includes the landing page, sign-in, and the manager, recruiter, internal evaluator, HR, and evaluator dashboards.

## Run the project

The pages read and write their data through the Doxa API (`backend/`). Start the API first, then the frontend:

```bash
cd backend
npm run dev          # API on http://localhost:4000

cd front
npm install
npm run dev          # http://localhost:5173
```

Vite forwards every `/api/...` call to `http://localhost:4000` (see `vite.config.js`), so the login cookie works without any CORS setup. Run `npm run build` to create the production bundle in `dist/`, and `npm run lint` to run ESLint.

## Accounts

Sign in with the accounts created by the backend seed (`npm run db:seed` in `backend/`). The password is the `SEED_PASSWORD` of `backend/.env`. `npm run db:demo` adds three realistic recruitments to try every screen.

| Role | Email | Route |
| --- | --- | --- |
| Department Manager | `nassim@doxa.test` | `/manager` |
| HR Director (DRH) | `samira@doxa.test` | `/hr` |
| Recruiter | `ines@doxa.test` | `/recruiter` |
| Evaluation Coordinator | `karim@doxa.test` | `/internal-evaluator` |
| Evaluators | `mehdi@`, `lina@`, `yacine@`, `amel@doxa.test` | `/evaluator` |

After sign-in each role opens its own page; opening another role's page sends you back to yours. The session is kept by the API's cookie, so a page reload keeps you signed in.

## Connected to the API

| Page | What uses real data |
| --- | --- |
| Sign-in | `POST /api/auth/login`, session from `GET /api/auth/me`, `POST /api/auth/logout` |
| Manager | Requests list; new request (cities and posts, start date, minimum experience), saved then sent to HR; edit and resend a draft or a request HR returned; evaluation grid (weight 1 to 5 per criterion, essential or trainable); candidates with results, report and opinion |
| HR | Requests: approve, ask for details, deny (with a reason); job profiles and search channels to approve or return; candidates: report, CV, opinion, complementary evaluation, final decision with the city of the post |
| Recruiter | Job profile and search channels sent to HR, then the offer published; applications kept (Yes) or refused (NO) with a reason, documents, the agent's suggestions |
| Evaluator | Own interviews; report with the criteria given by the coordinator, scored 1 to 5 with a comment, saved as a draft or submitted; submitted reports |

Still local mock-ups, until the AI services are merged: the chatbots and the coordinator's scheduling assistant (`/internal-evaluator`).

Hidden: accounts are created by HR with a role, so the sign-in page has no create-account link, social sign-in (Google, Facebook, Apple) or forgotten-password link, and `/create-account` sends back to `/sign-in`. Their files (`CreateAccountFlow.jsx`, `OAuthProviders.jsx`, `ForgotPasswordView.jsx`, `utils/authProviders.js`) are kept for later.

## Routes

| Route | Page |
| --- | --- |
| `/` | Landing page |
| `/sign-in` | Unified sign-in flow |
| `/create-account` | Hidden: sends back to `/sign-in` |
| `/auth/callback/:provider` | OAuth callback handler |
| `/manager` | Manager dashboard |
| `/recruiter` | Recruiter dashboard |
| `/internal-evaluator` | Internal evaluator appointments workspace |
| `/hr` | HR dashboard |
| `/evaluator` | Evaluator dashboard |

## Project structure

- `index.html` — browser document and React mount point
- `src/main.jsx` — creates the React root and renders `App`
- `src/App.jsx` — routing, language, sign-in state, and dashboard selection
- `src/components/` — landing, auth, manager/recruiter/evaluator components, and HR components in `components/hr/`
- `src/pages/` — sign-in, create-account, HR, and evaluator pages
- `src/api.js` — calls to the API (`api`, `get`, `useApi`), role routes and date helpers
- `src/components/DecisionDialog.jsx`, `finalists.js` — candidates' results, opinions and final decisions (HR and manager)
- `src/data/` — filter labels and the remaining mock-up data
- `src/utils/authProviders.js` — OAuth redirect and callback handling
- `src/assets/` — SVG/PNG backgrounds, illustrations, and icons
- `src/i18n/translations.js` — translated landing-page text
- `src/styles.css` — shared, landing, auth, and role-dashboard styles
- `src/styles/` — page-specific create-account, HR, and evaluator styles

## OAuth configuration

Copy `.env.example` to `.env` and fill in the provider credentials you want to enable:

```bash
VITE_GOOGLE_CLIENT_ID=
VITE_FACEBOOK_APP_ID=
VITE_APPLE_CLIENT_ID=
```

OAuth callbacks are handled at `/auth/callback/:provider`. Unconfigured providers show an inline error message instead of redirecting.

## Key interactions

- Sign-in checks the email and password with the API and opens the dashboard for that account's role.
- The manager can filter and search requests, submit new requests, edit evaluation grids, and open candidate reports.
- Recruiters can submit job offers, select search channels, review candidates, and record decisions.
- Internal evaluators can use the scheduling assistant with manual or automatic scheduling.
- HR users can review requests, approve/deny them, ask for details, and view candidates.
- Evaluators can write and review interview reports.
