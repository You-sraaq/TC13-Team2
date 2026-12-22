# Doxa documentation

Doxa digitalises recruitment from the manager's request to the hiring decision, with AI agents that advise each person without deciding for them.

| Document | Contents |
| --- | --- |
| [backend.md](backend.md) | API: stack, layout, conventions, roles, recruitment process and rules, full endpoint reference, configuration, running and testing |
| [frontend.md](frontend.md) | Web app: stack, routing and session, the API client, each screen and the API calls behind it, mock-ups, how to add a screen |
| [ui-ux.md](ui-ux.md) | Design principles, visual identity, the journey of each user, wording, accessibility, known gaps |
| [agentic.md](agentic.md) | The four AI services (manager chatbot, hybrid RAG and CV filtering, interview scheduler, calm mediator), how they connect to the API, what to check before merging |
| [database-erd.md](database-erd.md) | Entity relationship diagram of the 28 tables, enums and indexes |

## Quick start

- **With Docker** (whole app, local database): `docker compose --env-file backend/.env up --build -d`, then `docker compose exec api npm run db:demo`, then http://localhost:8080.
- **Without Docker**: `npm run dev` in `backend/` (port 4000), then `npm run dev` in `front/` (http://localhost:5173).

Sign in with `samira@doxa.test` (DRH), `nassim@doxa.test` (manager), `ines@doxa.test` (recruiter), `karim@doxa.test` (coordinator) or `mehdi@doxa.test` (evaluator); the password is `SEED_PASSWORD` of `backend/.env`.
