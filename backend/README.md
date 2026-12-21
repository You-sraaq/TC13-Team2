# Doxa recruitment API

Express 5, PostgreSQL, Prisma 7, JavaScript (ES modules).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env`, then set `DATABASE_URL` (Neon pooled address), `DIRECT_URL` (Neon direct address) and `JWT_SECRET`
3. `npm run db:deploy` applies the migrations
4. `npm run db:seed` creates the demo accounts
5. `npm run dev` starts the API on http://localhost:3000/api

After changing `prisma/schema.prisma`, run `npm run db:migrate -- --name what_changed`.

## Demo accounts

Password: the value of `SEED_PASSWORD`.

| Email | Role |
|---|---|
| nassim@doxa.test | MANAGER |
| samira@doxa.test | DRH |
| ines@doxa.test | RECRUITER |
| karim@doxa.test | EVALUATION_COORDINATOR |
| mehdi@doxa.test, lina@doxa.test | EVALUATOR |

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
| GET | /api/requests?status=&managerId=&search=&sort=&page=&limit= | Manager (own), DRH (all but drafts), recruiter (approved) |
| GET | /api/requests/:id | Same |
| GET | /api/requests/:id/history | Same |
| POST | /api/requests | Manager |
| PATCH | /api/requests/:id | Owner, if DRAFT or RETURNED |
| DELETE | /api/requests/:id | Owner, if DRAFT |
| POST | /api/requests/:id/submit | Owner, if DRAFT or RETURNED |
| POST | /api/requests/:id/approve | DRH, if SUBMITTED |
| POST | /api/requests/:id/return | DRH, if SUBMITTED, `{ "reason" }` required |
| POST | /api/requests/:id/refuse | DRH, if SUBMITTED, `{ "reason" }` required |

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

## Tests

Open the `bruno/` folder in Bruno, choose the `local` environment, start the API and run the collection.
Run the `Auth` folder first: it stores one token per role for the other folders. The collection creates data, so point `DATABASE_URL` at the test database when you want to keep the main one clean.
