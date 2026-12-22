# Doxa Frontend

React + Vite frontend for Doxa. It includes the landing page, authentication flows (sign-in, OAuth, forgotten password, create account), and the manager, recruiter, internal evaluator, HR, and evaluator dashboards.

## Run the project

```bash
cd front
npm install
npm run dev
```

Vite prints the local URL, usually `http://localhost:5173`. Run `npm run build` to create the production bundle in `dist/`, and `npm run lint` to run ESLint.

## Demo accounts

| Role | Email | Password | Route |
| --- | --- | --- | --- |
| Department Manager | `nassim.b@doxa.com` | `password123` | `/manager` |
| Recruiter | `recruiter@doxa.com` | `password123` | `/recruiter` |
| Internal Evaluator | `evaluator@doxa.com` | `password123` | `/internal-evaluator` |
| HR | `hrr.@gmail.com` | `123456` | `/hr` |
| Evaluator | `evaluator@gmail.com` | `123456` | `/evaluator` |

These are local demo accounts defined in `src/data/demoAccounts.js`. Sign-in is not connected to a server or real authentication service.

## Routes

| Route | Page |
| --- | --- |
| `/` | Landing page |
| `/sign-in` | Unified sign-in flow |
| `/create-account` | Create account — step 1 |
| `/create-account/step-2` | Create account — step 2 |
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
- `src/data/` — demo accounts and HR/evaluator demo data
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

- Sign-in validates the email first, then the password, and opens the dashboard for that account's role.
- The manager can filter and search requests, submit new requests, edit evaluation grids, and open candidate reports.
- Recruiters can submit job offers, select search channels, review candidates, and record decisions.
- Internal evaluators can use the scheduling assistant with manual or automatic scheduling.
- HR users can review requests, approve/deny them, ask for details, and view candidates.
- Evaluators can write and review interview reports.
- Create-account flow supports two steps with validation and local profile storage.
