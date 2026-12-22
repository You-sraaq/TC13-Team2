# Backend

The Doxa API: every rule of the recruitment process lives here. Code in `backend/`; setup details in [backend/README.md](../backend/README.md).

## Stack

| Part | Choice |
| --- | --- |
| Runtime | Node.js ≥ 22.12, plain JavaScript (ES modules) |
| Web framework | Express 5, with `helmet`, `cors`, `cookie-parser`, `express-rate-limit` |
| Database | PostgreSQL: Neon (Frankfurt) in development, a local container with Docker |
| ORM | Prisma 7 with the `@prisma/adapter-pg` driver |
| Validation | Zod 4 |
| Auth | JWT (`jsonwebtoken`), passwords hashed with `bcryptjs` |
| Files | `multer` (uploads in memory, then saved to `UPLOAD_DIR`), `unpdf` (PDF text) |
| API tests | Bruno collection in `backend/bruno/` |

## Folder layout

```
backend/
├── prisma/
│   ├── schema.prisma        database model (26 tables, 20 enums)
│   ├── migrations/          6 migrations
│   ├── seed.js              the 8 demo accounts (npm run db:seed)
│   ├── demo.js              3 realistic recruitments (npm run db:demo)
│   └── demo-cvs/            13 made-up CVs used by the demo
├── src/
│   ├── server.js            starts the HTTP server
│   ├── app.js               middleware, /api/health, mounts the routers
│   ├── config/env.js        reads and checks the environment (Zod)
│   ├── middleware/          auth (JWT, roles), validate (Zod), upload (multer), errors
│   ├── lib/                 prisma client, errors, schemas, AI clients (ai-client.js, agentic.js)
│   └── modules/<feature>/   one folder per feature: *.routes.js, *.schemas.js, *.service.js
├── scripts/import-cvs.js    imports a folder of CVs into an offer
├── bruno/                   API tests, one folder per feature
└── Dockerfile, compose.yaml backend-only Docker setup
```

Each module follows the same pattern: the **routes** check the role and validate the input with Zod (`req.valid`), the **service** applies the business rules inside a Prisma transaction and writes the audit trail.

## Conventions

- **Responses**: success is `{ data }`; lists add `pagination` (`page`, `limit`, `total`, `pages`). Errors are `{ error: { code, message, details } }`, messages in French.
- **Status codes**: 400 invalid input, 401 not signed in, 403 wrong role, 404 not found *or not visible to this user*, 409 wrong status for this action (`INVALID_STATUS`, `RECRUITMENT_CLOSED`…), 422 incomplete (`details` lists what is missing).
- **Auth**: `POST /api/auth/login` sets an httpOnly cookie `doxa_token` and also returns the token. Every other route reads the cookie or `Authorization: Bearer <token>`.
- **Visibility**: a manager only sees his own requests; an evaluator only his interviews; the DRH never sees drafts.
- **Concurrency**: actions on a recruitment lock its row (`SELECT … FOR UPDATE`), so two users cannot break a rule at the same time (for example, accept two candidates for the last post).
- **Audit**: every state change writes an `AuditLog` row (who, what, status, reason). It feeds the history endpoints.
- **Closed recruitment**: once the DRH closes it, every change is refused (`RECRUITMENT_CLOSED`).

## Roles

| Role | Account (demo) | Does |
| --- | --- | --- |
| `MANAGER` | nassim | Writes and sends requests, builds the evaluation grid, gives opinions on candidates |
| `DRH` | samira | Approves requests, profiles and channels; final opinion and final decision; closes the recruitment |
| `RECRUITER` | ines | Job profile, search channels, offer, applications, preselection, round summary |
| `EVALUATION_COORDINATOR` | karim | Plans interviews and assigns evaluators and criteria |
| `EVALUATOR` | mehdi, lina, yacine, amel | Enters free slots, scores interviews |

All demo accounts share the password `SEED_PASSWORD` of `backend/.env`.

## The recruitment process

```mermaid
flowchart LR
    A[Request<br/>manager] -->|DRH approves| B[Job profile<br/>recruiter]
    B -->|DRH approves| C[Search channels<br/>recruiter]
    C -->|DRH approves| D[Offer published]
    D --> E[Applications + CVs]
    E -->|AI suggestions, recruiter decides| F[Preselection]
    F --> G[Grid locked,<br/>interviews planned<br/>coordinator]
    G --> H[Evaluations<br/>evaluators]
    H --> I[Round summary<br/>recruiter]
    I --> J[Opinions DRH + manager]
    J -->|agree| K[Decision DRH:<br/>accepted in a city / refused]
    J -->|disagree or not enough info| L[Complementary round]
    L --> G
    K --> M[Close recruitment]
```

Statuses:

| Object | Statuses |
| --- | --- |
| Request | `DRAFT` → `SUBMITTED` → `APPROVED` / `RETURNED` (back to the manager) / `REFUSED` (final) |
| Job profile (versioned) | `DRAFT` → `SUBMITTED` → `APPROVED` / `RETURNED`; an older approved version becomes `SUPERSEDED` |
| Search strategy | `DRAFT` → `SUBMITTED` → `APPROVED` / `RETURNED` |
| Offer | `DRAFT` → `PUBLISHED` → `CLOSED` |
| Application | `RECEIVED` → `PRESELECTED` → `ACCEPTED` / `REFUSED` |
| Interview | `PROPOSED` → `CONFIRMED` → `COMPLETED`, or `TO_RESCHEDULE` / `CANCELLED` |
| Evaluation round | `OPEN` → `SUBMITTED` (summary sent) |

Key rules:

- A request needs a title, a justification, missions, cities with posts, a start date that is not past, the minimum experience (0 allowed) and at least one essential skill before it can be sent.
- A job profile needs missions, at least one qualification and one essential skill.
- The channel `AGENCY` requires an agency name.
- The offer can only be published once the profile and the channels are approved; the CV is always a required document.
- The evaluation grid has 1 to 30 criteria, each essential or trainable, with a weight from 1 to 5. It is locked when the first interview is planned.
- Scores are whole numbers from 1 to 5, each with a comment; the evaluator also writes an overall comment before submitting.
- A candidate can only be accepted in a city that still has a free post.

## API reference

All paths start with `/api`. "Staff" means `MANAGER`, `DRH`, `RECRUITER` and `EVALUATION_COORDINATOR`.

### Health and session

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | anyone | API and database status |
| POST | `/auth/login` | anyone | Sign in (`email`, `password`), sets the cookie |
| POST | `/auth/logout` | anyone | Clears the cookie |
| GET | `/auth/me` | signed in | The current user |
| GET | `/me/scope` | signed in | What the user may see (used by the AI services) |
| GET | `/dashboard` | signed in | Counts of what the user may see, by status |

### Users

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/users` | DRH | List accounts |
| POST | `/users` | DRH | Create an account (role, skills…) |
| PATCH | `/users/:id` | DRH | Update or deactivate an account |

### Requests, profile, strategy, offer

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/requests` | staff | List (filters: `status`, search, sort, page) |
| GET | `/requests/:id` | staff | One request |
| GET | `/requests/:id/history` | staff | Audit trail of the recruitment |
| POST | `/requests` | manager | Create a draft |
| PATCH | `/requests/:id` | manager | Edit a draft or a returned request |
| DELETE | `/requests/:id` | manager | Delete a draft |
| POST | `/requests/:id/submit` | manager | Send to the DRH (422 if incomplete) |
| POST | `/requests/:id/approve` | DRH | Approve (creates profile version 1) |
| POST | `/requests/:id/return` · `/refuse` | DRH | Send back or refuse, with `reason` |
| GET | `/requests/:id/profile` · `/profile/versions` | staff | Latest and approved profile · all versions |
| PATCH | `/requests/:id/profile` | recruiter | Edit the profile |
| POST | `/requests/:id/profile/submit` · `/new-version` | recruiter | Send to the DRH · start a new version |
| POST | `/requests/:id/profile/approve` · `/return` | DRH | Decide on the profile |
| GET | `/requests/:id/strategy` | manager, DRH, recruiter | Search channels |
| PUT | `/requests/:id/strategy` | recruiter | Save channels, justification, agency |
| POST | `/requests/:id/strategy/submit` | recruiter | Send to the DRH |
| POST | `/requests/:id/strategy/approve` · `/return` | DRH | Decide on the channels |
| PUT | `/requests/:id/offer` | recruiter | Save the offer text |
| GET | `/offers` · `/offers/:id` | staff | Offers (filters: `status`, `requestId`, search) |
| POST | `/offers/:id/publish` · `/close` | recruiter | Publish (422 if not ready) · close |
| POST | `/requests/:id/close` | DRH | Close the whole recruitment |

### Applications and documents

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/offers/:id/applications` | staff | List with `counts` per status (filters: status, search, suggestion stage/verdict) |
| POST | `/offers/:id/applications` | recruiter | Add a candidate with CV (multipart, up to 5 files of 10 MB) |
| POST | `/offers/:id/preselection` | recruiter | Keep (`PRESELECTED`) or refuse several applications, with `reason` |
| POST | `/offers/:id/suggestions` | recruiter | Save AI suggestions (`FIELD`/`SPECIALTY`, `KEEP`/`REJECT`, score, reasons, quotes) |
| GET | `/applications/:id` | signed in | One application with documents, suggestions, manager opinion |
| GET | `/applications/:id/history` | recruiter, DRH | Its audit trail |
| POST | `/applications/:id/documents` | recruiter | Add documents |
| POST · PUT | `/applications/:id/manager-opinion` | recruiter asks · manager answers | Manager's opinion during preselection |
| GET · PATCH | `/candidates/:id` | recruiter, DRH · recruiter | Candidate details |
| GET | `/documents/:id/file` · `/text` | signed in, if visible | The PDF · its extracted text |
| POST | `/documents/:id/index` | recruiter | Send the document to the AI service again |

### Evaluation

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/requests/:id/grid` | staff | The grid, or criteria proposed from the profile |
| PUT | `/requests/:id/grid` | manager | Save the criteria (name, level, weight 1–5) |
| GET | `/requests/:id/rounds` | recruiter, DRH, manager | Rounds with ranked results per criterion |
| POST | `/requests/:id/rounds` | DRH, manager | Open a complementary round (`reason`, `note`, candidates) |
| PUT | `/requests/:id/summary` · POST `/summary/submit` | recruiter | Round summary and recommendations |
| GET | `/evaluators` · `/evaluators/slots` | coordinator, recruiter | Evaluators (by skill) · their free slots |
| GET · POST · DELETE | `/availability` | evaluator | Own free slots |
| GET | `/interviews` · `/interviews/:id` | signed in (evaluators: their own) | Interviews; the detail adds documents and the job profile |
| POST | `/interviews` | coordinator | Plan an interview: type, time, place, evaluators and their criteria |
| PATCH | `/interviews/:id` | coordinator | Change it |
| POST | `/interviews/:id/candidate-notified` · `/candidate-reply` · `/reschedule` · `/cancel` | coordinator | Follow the candidate's answer |
| POST | `/interviews/withdraw` | evaluator | Withdraw from interviews |
| PUT | `/interviews/:id/evaluation` | evaluator | Save scores (draft) |
| POST | `/interviews/:id/evaluation/submit` | evaluator | Submit (422 if a criterion or the comment is missing) |

### Decisions

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/applications/:id/decision` | DRH, manager, recruiter | Recommendation, both opinions, agreement, mediation |
| PUT | `/applications/:id/final-opinion` | DRH, manager | Own verdict (`ACCEPT`, `REFUSE`, `INSUFFICIENT_INFO`) and comment |
| PUT | `/applications/:id/mediation` | DRH, manager | Store the mediator agent's advice |
| POST | `/applications/:id/decision` | DRH | `ACCEPTED` in a city (`locationId`) or `REFUSED`, with `reason` |

### Notifications and AI assistant

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/notifications` | signed in | Own notifications, with `unreadCount` |
| POST | `/notifications/:id/read` · `/read-all` | signed in | Mark as read |
| GET · POST | `/assistant/sessions` | manager | Chatbot conversations (forwarded to the chatbot service) |
| GET · PATCH | `/assistant/sessions/:id` | manager | Session and its request sheet |
| GET · POST | `/assistant/sessions/:id/messages` | manager | Messages |
| POST | `/assistant/sessions/:id/confirm` | manager | Turn the sheet into a real draft request |
| POST | `/assistant/search` | recruiter, DRH, manager, evaluator | Question answered from the CVs (forwarded to the RAG service) |

## Database

26 tables; the full diagram with every column, key and relationship is in [database-erd.md](database-erd.md).

## Configuration (`backend/.env`)

| Variable | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL address (Neon pooled address) |
| `DIRECT_URL` | for migrations | Neon direct address, used by Prisma migrations |
| `TEST_DATABASE_URL` | for tests | A separate database for the test scripts |
| `JWT_SECRET` | yes | At least 32 characters |
| `JWT_EXPIRES_HOURS` | no (12) | Session length |
| `PORT` | no (4000) | API port |
| `UPLOAD_DIR` | no (`uploads`) | Where CV files are stored |
| `CORS_ORIGINS` | no (`http://localhost:5173`) | Allowed web origins, comma separated |
| `SEED_PASSWORD` | for the seed | Password of the demo accounts |
| `CHATBOT_URL` · `AGENTIC_URL` · `AGENTIC_UPLOAD_DIR` | no | AI services; empty = feature off |

## Running

| Command | What it does |
| --- | --- |
| `npm install` | Installs and generates the Prisma client |
| `npm run dev` | API with auto-restart, http://localhost:4000 |
| `npm run db:migrate` · `db:deploy` | Create · apply migrations |
| `npm run db:seed` | Create or reset the 8 accounts |
| `npm run db:demo` | Rebuild the 3 demo recruitments (≈6 min on Neon, 30 s in Docker) |
| `npm run db:studio` | Browse the database |
| `npm run import:cvs` | Import a folder of CVs into an offer |

With Docker, from the repository root: `docker compose --env-file backend/.env up --build -d`, then `docker compose exec api npm run db:demo` (see the root README).

## Testing

- **Bruno**: open `backend/bruno/` in Bruno, choose the environment, run a folder or the whole collection. One folder per feature (auth, requests, profile, strategy, offers, applications, evaluations, interviews, decisions, assistant, users).
- The end-to-end checks used during development run against `TEST_DATABASE_URL`, never against the demo data.

## Known limits

- One password for all demo accounts; no password reset or self sign-up (accounts are created by the DRH).
- CV files are stored on the disk of the machine running the API (`UPLOAD_DIR`), not in the database: copy that folder with the database.
- The AI services are not merged yet; with `CHATBOT_URL` and `AGENTIC_URL` empty, the related routes answer 503 `AI_NOT_CONFIGURED` ("L'assistant IA n'est pas activé.").
