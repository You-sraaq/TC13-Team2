# Doxa

Monorepo for the Doxa recruitment platform.

## Structure

- `front/` — React + Vite frontend (landing page, authentication, role dashboards)
- `backend/` — backend services and API

## Run everything with Docker

Needs Docker Desktop. From the repository root:

```bash
docker compose --env-file backend/.env up --build -d
```

Then open http://localhost:8080 and sign in (for example `samira@doxa.test`, password: `SEED_PASSWORD` of `backend/.env`).

- Three containers: `db` (PostgreSQL), `api` (the backend) and `web` (the built React app, served by nginx, which forwards `/api` to the API).
- The containers have **their own database**, never Neon: only `JWT_SECRET` and `SEED_PASSWORD` are read from `backend/.env`. At each start the API applies the migrations and creates the accounts.
- Load the demo data (about 5 minutes): `docker compose exec api npm run db:demo`
- Logs: `docker compose logs -f api` · Stop: `docker compose down` (data kept) · Delete the data too: `docker compose down -v`
- After a code change, run the first command again.
- The AI services (chatbot, agents) are not included yet: they are not merged.

## Frontend

```bash
cd front
npm install
npm run dev
npm run build
npm run lint
```

See [front/README.md](front/README.md) for routes, demo accounts, OAuth setup, and frontend structure.

## Backend

See [backend/README.md](backend/README.md) for backend setup and service documentation.
