# Doxa recruitment API

Express 5, PostgreSQL, Prisma 7, JavaScript (ES modules).

## Start with Docker

1. Copy `.env.example` to `.env`, then set `JWT_SECRET` and `SEED_PASSWORD`
2. `docker compose up --build -d`

The API is on http://localhost:4000/api, with its own database, the migrations applied and the demo accounts created.

- Logs: `docker compose logs -f api`
- Stop: `docker compose down` (the data is kept; `down -v` deletes the database)
- CVs are kept in `uploads/`. Back up this folder and the database together.
- Import CVs: `docker compose run --rm -v "C:/path/to/cvs:/cvs:ro" api node scripts/import-cvs.js /cvs <offerId>`

## Start without Docker

1. `npm install`
2. Copy `.env.example` to `.env`, then set `DATABASE_URL` (Neon pooled address), `DIRECT_URL` (Neon direct address), `JWT_SECRET` and `SEED_PASSWORD`
3. `npm run db:deploy` applies the migrations
4. `npm run db:seed` creates the demo accounts
5. `npm run dev` starts the API on http://localhost:4000/api

After changing `prisma/schema.prisma`, run `npm run db:migrate -- --name what_changed`.

## Demo accounts

Password: the value of `SEED_PASSWORD`. To change it, edit `.env` and run `npm run db:seed` again.

| Email | Role |
|---|---|
| nassim@doxa.test | MANAGER |
| samira@doxa.test | DRH |
| ines@doxa.test | RECRUITER |
| karim@doxa.test | EVALUATION_COORDINATOR |
| mehdi@doxa.test, lina@doxa.test, yacine@doxa.test, amel@doxa.test | EVALUATOR |

## Demo data

`npm run db:demo` fills the app with three recruitments, played through the API by the demo accounts: the history, notifications and rules are real. Run `npm run db:seed` first. It takes about 5 minutes; nobody should use the app meanwhile.

Running it again deletes only these three recruitments (with their candidates, CVs, interviews and history) and the free slots of the four evaluators around these dates, then creates them again. Run it once more just before the presentation: the dates are counted from the day it runs.

| Recruitment | State | To show |
|---|---|---|
| Chargé(e) de clientèle B2B: 2 posts in Oran, 1 in Tlemcen | Waiting for the final decisions | The whole process, then the decisions live |
| Analyste de données commerciales: 1 post in Oran | Closed | A complete history, with a complementary evaluation after a disagreement |
| Développeur(se) web full stack | Waiting for the DRH | Approving or returning a request live |

The CVs are in `prisma/demo-cvs/`: made-up people and companies. The AI suggestions of the preselection are example texts, written where the AI agents will write theirs.

**Live part, as samira@doxa.test (DRH)**, on the customer account managers:

1. Rachid Belkacem: the DRH and the manager disagree. Open a complementary evaluation (reason `DISAGREEMENT`); as karim@doxa.test, plan it with Yacine, who is free in the coming days.
2. Accept Amina Bouzid, then Yanis Mansouri, in Oran.
3. Try to accept Sofia Hadjadj in Oran: refused, both posts are filled. Accept her in Tlemcen.

## Conventions

- Success: `{ "data": ... }`, plus `pagination` on lists.
- Error: `{ "error": { "code", "message", "details" } }`. Rely on `code`; `message` is French text for display.
- Web app: send requests with `credentials: "include"`; the login cookie does the rest. Do not store the token.
- Bruno and the AI service: `Authorization: Bearer <token>`.

## Endpoints

| Method | Path | Access |
|---|---|---|
| GET | /api/health | Public |
| POST | /api/auth/login | Public |
| POST | /api/auth/logout | Public |
| GET | /api/auth/me | Logged in |
| GET | /api/users?role=&isActive=&search=&page=&limit= | DRH |
| POST | /api/users | DRH |
| PATCH | /api/users/:id | DRH |
| GET | /api/requests?status=&managerId=&search=&sort=&page=&limit= | Manager (own), DRH (all but drafts), recruiter and coordinator (approved) |
| GET | /api/requests/:id | Same |
| GET | /api/requests/:id/history | Same |
| POST | /api/requests | Manager |
| PATCH | /api/requests/:id | Owner, if DRAFT or RETURNED |
| DELETE | /api/requests/:id | Owner, if DRAFT |
| POST | /api/requests/:id/submit | Owner, if DRAFT or RETURNED |
| POST | /api/requests/:id/approve | DRH, if SUBMITTED |
| POST | /api/requests/:id/return | DRH, if SUBMITTED, `{ "reason" }` required |
| POST | /api/requests/:id/refuse | DRH, if SUBMITTED, `{ "reason" }` required |
| GET | /api/requests/:id/profile | Same as the request |
| GET | /api/requests/:id/profile/versions | Same as the request |
| PATCH | /api/requests/:id/profile | Recruiter, if DRAFT or RETURNED |
| POST | /api/requests/:id/profile/submit | Recruiter |
| POST | /api/requests/:id/profile/approve | DRH |
| POST | /api/requests/:id/profile/return | DRH, `{ "reason" }` required |
| POST | /api/requests/:id/profile/new-version | Recruiter, if the latest version is APPROVED |
| GET | /api/requests/:id/strategy | Same as the request, `null` if none yet |
| PUT | /api/requests/:id/strategy | Recruiter, if none, DRAFT or RETURNED |
| POST | /api/requests/:id/strategy/submit | Recruiter |
| POST | /api/requests/:id/strategy/approve | DRH |
| POST | /api/requests/:id/strategy/return | DRH, `{ "reason" }` required |
| PUT | /api/requests/:id/offer | Recruiter, if none, DRAFT or PUBLISHED |
| GET | /api/offers?status=&requestId=&search=&sort=&page=&limit= | Same as the request |
| GET | /api/offers/:id | Same as the request |
| POST | /api/offers/:id/publish | Recruiter, if DRAFT |
| POST | /api/offers/:id/close | Recruiter, if PUBLISHED |
| GET | /api/offers/:id/applications?status=&search=&stage=&verdict=&sort=&page=&limit= | Recruiter, DRH; manager and coordinator (preselected) |
| POST | /api/offers/:id/applications | Recruiter, multipart form |
| POST | /api/offers/:id/suggestions | Recruiter (used by the AI agents) |
| POST | /api/offers/:id/preselection | Recruiter, one or many applications |
| GET | /api/applications/:id | Whoever may see the application |
| GET | /api/applications/:id/history | Recruiter, DRH |
| POST | /api/applications/:id/documents | Recruiter, multipart form |
| POST | /api/applications/:id/manager-opinion | Recruiter, `{ "question" }` |
| PUT | /api/applications/:id/manager-opinion | Manager, if asked |
| GET, PATCH | /api/candidates/:id | Recruiter (DRH: read only) |
| GET | /api/documents/:id/file | Whoever may see the application |
| GET | /api/documents/:id/text | Same |
| POST | /api/documents/:id/index | Recruiter, sends the document to the AI service again |
| GET | /api/requests/:id/grid | Same as the request |
| PUT | /api/requests/:id/grid | Manager, until the first interview is scheduled |
| GET, POST | /api/availability | Evaluator (own) |
| DELETE | /api/availability/:id | Evaluator (own) |
| GET | /api/evaluators?skill= | Coordinator, recruiter |
| GET | /api/evaluators/slots?evaluatorIds=a,b&applicationId=&durationMinutes=&from=&to= | Coordinator, recruiter |
| GET | /api/interviews?requestId=&applicationId=&status=&from=&to=&toNotify= | Evaluator (own), others by application |
| GET | /api/interviews/:id | Same |
| POST | /api/interviews | Coordinator |
| PATCH | /api/interviews/:id | Coordinator: place, preparation, questions |
| POST | /api/interviews/:id/candidate-reply | Coordinator, `CONFIRMED` or `RESCHEDULE` |
| POST | /api/interviews/:id/candidate-notified | Coordinator |
| POST | /api/interviews/:id/reschedule | Coordinator |
| POST | /api/interviews/:id/cancel | Coordinator |
| POST | /api/interviews/withdraw | Evaluator, one or many interviews |
| PUT | /api/interviews/:id/evaluation | Evaluator, draft |
| POST | /api/interviews/:id/evaluation/submit | Evaluator, final |
| GET | /api/requests/:id/rounds | Recruiter, DRH; manager once the summary is sent |
| PUT | /api/requests/:id/summary | Recruiter, draft |
| POST | /api/requests/:id/summary/submit | Recruiter |
| POST | /api/requests/:id/rounds | DRH or manager: complementary evaluation |
| GET | /api/applications/:id/decision | Recruiter, DRH, manager |
| PUT | /api/applications/:id/final-opinion | DRH and manager, one each |
| PUT | /api/applications/:id/mediation | DRH or manager (used by the mediator agent) |
| POST | /api/applications/:id/decision | DRH, when both opinions agree |
| POST | /api/requests/:id/close | DRH |
| GET | /api/notifications?unread=&page=&limit= | Logged in (own) |
| POST | /api/notifications/:id/read, /api/notifications/read-all | Logged in (own) |
| GET | /api/dashboard | Logged in, counts what the user may see |
| GET | /me/scope | Logged in, format of the AI service |
| GET, POST | /api/assistant/sessions | Manager (own chats) |
| GET, PATCH | /api/assistant/sessions/:id | Manager: state of the chat, corrections by hand |
| GET, POST | /api/assistant/sessions/:id/messages | Manager |
| POST | /api/assistant/sessions/:id/confirm | Manager, once the status is REVIEW |
| POST | /api/assistant/search | Recruiter, DRH, manager, evaluator |

### Recruitment requests

```json
{
  "title": "Chargé de clientèle",
  "justification": "Deux nouveaux contrats dans l'Ouest",
  "missions": ["Suivre le portefeuille clients"],
  "locations": [{ "city": "Oran", "positions": 2 }, { "city": "Tlemcen", "positions": 1 }],
  "minExperienceYears": 1,
  "desiredStartDate": "2027-04-01",
  "skills": [{ "name": "Français", "level": "ESSENTIAL" }, { "name": "CRM", "level": "TRAINABLE" }]
}
```

- Only `title` is needed to save a draft. `missions`, `locations` and `skills` are replaced as a whole when sent.
- `positions` in responses is the total over all locations. It is calculated, so it cannot be sent.
- `missingFields` (`[{ field, message }]`) lists what still blocks submission. Submitting too early answers 422 `INCOMPLETE_REQUEST` with the same list in `details`.
- `RETURNED` can be corrected and resubmitted; `REFUSED` is final. `lastDecision` gives the reason.
- A request you may not see answers 404. An action that does not fit the status answers 409 `INVALID_STATUS`.

- `/history` covers the whole recruitment, up to closing. `entityType` tells the entries apart. Only the DRH and recruiter see the entries about candidates.

### Job profile

- Approving a request creates version 1 from it. The recruiter adds `qualifications` (at least one) and submits it.
- `GET /profile` returns `{ latest, approved }`: the version being worked on and the one in force. Either can be `null`.
- An approved version is locked. `new-version` copies it; the old one stays in force until the DRH approves the new one, then becomes `SUPERSEDED`.
- Submitting too early answers 422 `INCOMPLETE_PROFILE`.

### Search strategy

```json
{ "channels": ["JOB_PLATFORM", "AGENCY"], "agencyName": "Cabinet X", "justification": "Profil rare" }
```

Channels: `INTERNAL`, `JOB_PLATFORM`, `PROFESSIONAL_NETWORK`, `AGENCY`. `agencyName` is required with `AGENCY` and refused without it.

### Offer

```json
{ "title": "Chargé de clientèle (H/F)", "content": "...", "conditions": "CDI, temps plein", "requiredDocuments": ["CV", "COVER_LETTER"] }
```

- Documents: `CV` (always required), `COVER_LETTER`, `DIPLOMA`, `CERTIFICATE`, `PORTFOLIO`.
- `locations`, `positions` and `desiredStartDate` come from the request and cannot be sent.
- Publishing answers 422 `NOT_READY_TO_PUBLISH` until the profile and strategy are approved; `details` names what is missing.
- `profile` is the exact version the offer was published with. `isOutdated` means a newer one was approved: saving the offer again links it to that version.

### Applications

- Form fields: `firstName`, `lastName`, `email`, `phone`, or only `candidateId` for a known candidate. Files are named after their type: `CV` (required), `COVER_LETTER`...
- PDF only, 10 MB each. `isReadable: false` means a scan without text: the search and the AI cannot read it.
- The same email is the same candidate, with one application per offer.
- `search` ignores accents and case. `matches` gives the passage found in each document.
- Statuses: `RECEIVED` → `PRESELECTED` → `ACCEPTED`, or `REFUSED` at both stages. AI suggestions never change a status.
- Every opening of a document is recorded in the history of the application.

### Evaluation

1. The manager writes the grid: criteria with a `level` and a `weight` from 1 to 5. It locks, with the job profile, when the first interview is scheduled.
2. Evaluators give their free slots. The coordinator schedules the interviews and assigns criteria to each evaluator. Double bookings answer 409 `SCHEDULE_CONFLICT`; `ignoreAvailability: true` books outside the declared slots.
3. Candidates have no account: the coordinator warns them and records their reply. `?toNotify=true` lists who still has to be warned.
4. Evaluators score each criterion from 1 to 5 with a comment, then submit. They never see the scores of others or the AI suggestions.
5. `/rounds` gives each candidate a weighted average and a rank. `toCheck` marks criteria where evaluators differ by 2 points or more.
6. The summary can be sent only when every candidate is scored on every criterion.

### Final decision

- `agreement`: `WAITING`, `AGREED_TO_ACCEPT`, `AGREED_TO_REFUSE`, `DISAGREEMENT` or `INSUFFICIENT_INFO`.
- An accepted candidate gets a `locationId` of the request, never more than its number of positions.
- A complementary evaluation is a new round, with chosen candidates and criteria. Earlier scores are kept. Reasons: `DISAGREEMENT`, `INSUFFICIENT_INFO`, `UNFILLED_POSTS` (reopens refused candidates).
- Closing needs a reason if positions are unfilled. It refuses the remaining candidates and ends the evaluators' access.

## Import CVs

`npm run import:cvs -- "C:/path/to/cvs" <offerId>` adds every PDF of a folder to a published offer. Names are guessed from the text, so check them. It can be run again: files and emails already added are skipped.

## Web app

Go through the Vite proxy, so that the login cookie works without any CORS setting. Call `/api/...`, without a host:

```js
server: { proxy: { '/api': 'http://localhost:4000' } }
```

## AI services

The web app only calls this API, which calls the AI services with the user's token. Without them, everything else still works.

| Service | Setting here | Settings needed on their side |
|---|---|---|
| Manager chatbot | `CHATBOT_URL=http://localhost:8002` | `BACKEND_BASE_URL=http://localhost:4000`, `ALLOW_MOCK_SCOPE=false` |
| CV search | `AGENTIC_URL=http://localhost:8001` | Same |

`ALLOW_MOCK_SCOPE=false` matters: otherwise anyone who can reach these services can use them without logging in.

**Chatbot**

- Start a chat, then send messages. Answers can take a minute: show that the assistant is writing.
- `status`: `IN_PROGRESS` → `REVIEW` (the summary is shown) → `CONFIRMED`. The manager confirms with the button or by writing it.
- Once confirmed, `request` is the new recruitment request: `SUBMITTED` if it is complete, otherwise `DRAFT`. The start date and experience are often missing: the manager adds them in the form.
- Errors: 409 `ASSISTANT_BUSY` (still answering), 429 `CHAT_LIMIT_REACHED`, 502 `AI_SERVICE_UNAVAILABLE`, 503 `AI_NOT_CONFIGURED`.

**CV search**

- Body: `{ "question", "offerId", "applicationId" }`; the two ids are optional.
- The answer quotes its sources in `citations`, with the `documentId` to open.
- The service reads the CV files itself: with the API in Docker, also set `AGENTIC_UPLOAD_DIR` to the full path of `backend/uploads` on the computer.

## Tests

Copy `bruno/.env.example` to `bruno/.env` and fill in the password. Open the `bruno/` folder in Bruno, choose the `local` environment, start the API and run the collection.
Run the `Auth` folder first: it stores one token per role for the other folders, which follow one recruitment in order. The collection creates data, so point `DATABASE_URL` at the test database when you want to keep the main one clean. The `Assistant` folder needs the chatbot running, with `LLM_PROVIDER=mock` for the same answers every time.
