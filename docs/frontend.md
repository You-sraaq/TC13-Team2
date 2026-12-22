# Frontend

The Doxa web app: one React page per role, every piece of data read from and written to the API. Code in `front/`; quick start in [front/README.md](../front/README.md).

## Stack

| Part | Choice |
| --- | --- |
| UI | React 18, plain JavaScript (JSX) |
| Build and dev server | Vite 5 |
| Styles | Plain CSS: `src/styles.css` (shared) and `src/styles/*.css` (per page) |
| Routing | Small custom router in `App.jsx` (reads `window.location`), no library |
| Data | `fetch` through `src/api.js`, no state library |
| Lint | ESLint 9 with the React Hooks rules |
| Production | `npm run build` → `dist/`, served by nginx in Docker |

## Running

| Command (in `front/`) | What it does |
| --- | --- |
| `npm install` | Install |
| `npm run dev` | Dev server on http://localhost:5173; the API must run on port 4000 |
| `npm run build` | Production bundle in `dist/` |
| `npm run lint` | ESLint |

**How the app reaches the API**: the browser only talks to one address. In development, Vite forwards every `/api/...` call to `http://localhost:4000` (`vite.config.js`); in Docker, nginx forwards it to the `api` container (`front/nginx.conf`). Because the page and the API share one origin, the API's httpOnly login cookie works with no CORS setup and no token in JavaScript.

## Folder layout

```
front/src/
├── main.jsx                 creates the React root, loads the global CSS
├── App.jsx                  routing, session, role check, language of the landing page
├── api.js                   API client, useApi hook, role routes, date helpers
├── pages/
│   ├── SignIn.jsx           two-step sign-in (email, then password)
│   ├── HRDashboard.jsx      DRH
│   ├── EvaluatorDashboard.jsx evaluator
│   └── CreateAccount*.jsx   hidden for now (accounts are created by HR)
├── components/
│   ├── ManagerPage.jsx      manager (requests, grid, candidates, chatbot mock-up)
│   ├── NewRequestForm.jsx   3-step request form (create, or edit and resend)
│   ├── RecruiterPage.jsx    recruiter (offer and channels, applications)
│   ├── InternalEvaluatorPage.jsx coordinator (scheduling assistant mock-up)
│   ├── DecisionDialog.jsx   opinion, complementary round, final decision; report dialog
│   ├── finalists.js         loads evaluated candidates and their results
│   ├── hr/                  DRH pieces: RequestsTable, PendingApprovals, CandidatesView, sidebar, reason dialog
│   └── Landing*, Hero*, Footer*, Contact*  public landing page
├── data/                    filter labels and leftover mock-up data
├── i18n/translations.js     landing page text in French and English
├── assets/                  backgrounds, illustrations, icons
└── styles.css, styles/      CSS (integration.css: the dx- dialogs added for the API screens)
```

## Routing and session

| Path | Page | Role required |
| --- | --- | --- |
| `/` | Landing page | none |
| `/sign-in` | Sign in | none |
| `/manager` | Manager page | `MANAGER` |
| `/hr` | DRH dashboard | `DRH` |
| `/recruiter` | Recruiter page | `RECRUITER` |
| `/internal-evaluator` | Coordinator page | `EVALUATION_COORDINATOR` |
| `/evaluator` | Evaluator dashboard | `EVALUATOR` |
| `/create-account` | hidden: sends back to `/sign-in` | |

- On load, `App.jsx` calls `GET /api/auth/me`. If the cookie is still valid the user stays signed in after a refresh.
- Signing in calls `POST /api/auth/login`, then opens the page of the user's role (`HOME_BY_ROLE` in `api.js`).
- Opening another role's page sends the user back to his own page; without a session, to `/sign-in`.
- Log out calls `POST /api/auth/logout`.

## `api.js`

| Export | Use |
| --- | --- |
| `api(path, { method, body })` | Calls `/api` + path. Sends JSON, or `FormData` for files. Returns the JSON body; throws an `ApiError` (`status`, `code`, `message`, `details`) with the API's French message |
| `get(path)` | Shortcut: the `data` of a GET |
| `useApi(load, deps)` | Hook: loads when the component appears and when `deps` change; returns `{ data, error, loading, reload }` |
| `errorText(error)` | The message plus the missing fields listed by the API |
| `HOME_BY_ROLE`, `ROLE_LABEL` | Page and label of each role |
| `fullName`, `formatDate`, `formatDateTime`, `documentUrl` | Display helpers (dates in `fr-FR`) |

Pattern used on every screen: read with `useApi`, act with `api(...)`, then call `reload()`; show `error` in a red banner (`dx-banner`) or inside the dialog.

## Screens and the API calls behind them

### Manager (`/manager`)

| Feature | Calls |
| --- | --- |
| Requests table, filters All / Approved / Pending / Refused, search, 5 rows per page | `GET /requests` |
| New request: 3 steps (title, cities with posts, start date · reason, missions, minimum experience · essential and trainable skills) | `POST /requests`, then `POST /requests/:id/submit` |
| Edit and resend a draft or a request the DRH returned (her question is shown) | `GET /requests/:id/history`, `PATCH /requests/:id`, `POST …/submit` |
| Evaluation grid: criteria proposed from the profile, level essential/trainable, weight 1–5, add/delete, save; read-only once locked | `GET` / `PUT /requests/:id/grid` |
| Candidates: score, status, report, own opinion, complementary round | `GET /requests?status=APPROVED`, `GET /requests/:id/rounds`, decision calls below |

### DRH (`/hr`)

| Feature | Calls |
| --- | --- |
| Requests table; rows waiting for her open with Approve / Ask for details / Deny | `GET /requests`, `POST /requests/:id/approve`, `/return` and `/refuse` with a reason |
| "Waiting for your approval": job profiles and search channels sent by the recruiter | `GET …/profile`, `GET …/strategy`, `POST …/approve` or `…/return` |
| Candidates: score, status, Decision, Resume (opens the CV), Report | `GET /requests/:id/rounds`, `GET /applications/:id`, `GET /documents/:id/file` |
| Decision dialog: recruiter's recommendation, both opinions, agreement, own opinion, complementary round, final decision with the city | `GET /applications/:id/decision`, `PUT …/final-opinion`, `POST /requests/:id/rounds`, `POST /applications/:id/decision` |

### Recruiter (`/recruiter`)

| Feature | Calls |
| --- | --- |
| Offer and channels, per approved request: title, skills, qualifications, channels (agency name if needed), justification → "Send to HR for approval"; then offer text, conditions, required documents → "Publish the offer". Status of each step and HR's reasons are shown | `GET …/profile`, `…/strategy`, `GET /offers?requestId=`, `PATCH …/profile` + `submit`, `PUT …/strategy` + `submit`, `PUT …/offer`, `POST /offers/:id/publish` |
| Applications per published offer: Yes / NO on each new application, one reason, Confirm | `GET /offers/:id/applications`, `POST /offers/:id/preselection` |
| Documents of an application (opens the files) | `GET /documents/:id/file` |
| Agent panel: the AI suggestions of the waiting applications, best score first | `suggestions` of each application |

### Evaluator (`/evaluator`)

| Feature | Calls |
| --- | --- |
| My interviews: candidate, type, date, place, offer, status | `GET /interviews` |
| Write Report (confirmed interviews): the criteria assigned to him, score 1–5 and a comment each, overall opinion, link to the CV; Save draft or Submit | `GET /interviews/:id`, `PUT …/evaluation`, `POST …/evaluation/submit` |
| Submitted reports: search, scores per criterion | `GET /interviews/:id` |

### Coordinator (`/internal-evaluator`)

Mock-up of the AI scheduling assistant, waiting for the interview scheduler service (see [agentic.md](agentic.md)). The API routes it will use already exist (`/evaluators`, `/evaluators/slots`, `/interviews`).

## What is still a mock-up or hidden

| Item | State |
| --- | --- |
| Manager chatbot, DRH assistant popover, recruiter "specialized agent" header | Mock-ups until the AI services are merged (the agent panel already lists real suggestions) |
| Coordinator scheduling assistant | Mock-up |
| Create account, forgotten password, Google / Facebook / Apple sign-in | Hidden: accounts are created by HR with a role. Files kept (`CreateAccountFlow.jsx`, `ForgotPasswordView.jsx`, `OAuthProviders.jsx`, `utils/authProviders.js`) |
| Notification bells | Visual only; the API has `GET /notifications` |
| `data/hrCandidates.js`, `data/evaluatorInterviews.js`, `hr/CandidateDialogs.jsx` | No longer used |

## Adding a screen

1. Read with `const { data, error, reload } = useApi(() => get("/…"), [deps])`.
2. Write with `await api("/…", { method: "POST", body })` inside `try/catch`, show `errorText(err)`, then `reload()`.
3. Keep the existing CSS classes of the page; new dialogs use the `dx-` classes of `styles/integration.css`.
4. Run `npm run lint` and `npm run build` before pushing.
