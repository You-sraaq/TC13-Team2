"""Live PostgreSQL persistence tests against doxa-agentic-postgres."""

from __future__ import annotations

import os
import unittest

import psycopg
from fastapi.testclient import TestClient

from python_app.api import create_app
from python_app.config.env import load_env
from python_app.database.factory import open_repositories


DEFAULT_PG_DSN = "postgresql://doxa:doxa_dev_pass@localhost:5432/doxa_agentic"


class PostgresPersistenceTests(unittest.TestCase):
    def test_postgres_full_lifecycle_and_check_constraint(self) -> None:
        dsn = os.environ.get("TEST_DATABASE_URL", DEFAULT_PG_DSN)
        env = load_env(
            overrides={
                "LLM_PROVIDER": "mock",
                "AUTH_MODE": "dev",
                "ALLOW_MOCK_SCOPE": "true",
                "DATABASE_URL": dsn,
            },
            dotenv_path="nonexistent.env",
            environ={},
        )
        conn, _req_repo, _msg_repo, backend = open_repositories(env)
        self.assertEqual(backend, "postgres")
        conn.close()

        app = create_app(env=env)
        created_id: str | None = None
        try:
            with TestClient(app) as client:
                health = client.get("/health")
                self.assertEqual(health.status_code, 200)
                self.assertEqual(health.json()["database"], "postgres")

                mgr = {"X-Dev-User-Id": "nassim-pg", "X-Dev-Role": "manager"}
                hr = {"X-Dev-User-Id": "samira-pg", "X-Dev-Role": "hr_director"}

                res = client.post(
                    "/api/recruitment-requests/sessions",
                    headers=mgr,
                    json={
                        "initialMessage": (
                            "Création de poste pour 1 Ingénieur Backend TypeScript au département Plateforme.\n"
                            "Justification : lancement d’un nouveau produit API.\n"
                            "Missions : Concevoir les API REST; Écrire les tests automatisés des endpoints API.\n"
                            "Compétences indispensables : TypeScript, Node.js, SQL.\n"
                            "Compétences acquérables : Docker.\n"
                            "Lieu : Oran.\nMode : présentiel.\nOutils : Node.js, PostgreSQL."
                        )
                    },
                )
                self.assertEqual(res.status_code, 201, res.text)
                created_id = res.json()["request"]["id"]
                self.assertEqual(res.json()["request"]["status"], "review")

                # Verify Postgres CHECK constraint blocks unconfirmed ready_for_drh at DB level
                with psycopg.connect(dsn) as raw_conn:
                    with self.assertRaises(psycopg.errors.CheckViolation):
                        raw_conn.execute(
                            "UPDATE recruitment_requests SET status = 'ready_for_drh' WHERE id = %s",
                            (created_id,),
                        )
                    raw_conn.rollback()

                conf = client.post(
                    f"/api/recruitment-requests/{created_id}/confirm",
                    headers=mgr,
                    json={"confirmed": True, "comment": "Validé Postgres"},
                )
                self.assertEqual(conf.status_code, 200, conf.text)
                self.assertEqual(conf.json()["request"]["status"], "ready_for_drh")

                handoff = client.get(
                    f"/api/recruitment-requests/{created_id}/rag-handoff?job_posting_id=job-pg-01",
                    headers=hr,
                )
                self.assertEqual(handoff.status_code, 200, handoff.text)
                self.assertEqual(handoff.json()["essential_skills"], ["TypeScript", "Node.js", "SQL"])
                self.assertEqual(handoff.json()["trainable_skills"], ["Docker"])
        finally:
            if created_id:
                with psycopg.connect(dsn) as raw_conn:
                    raw_conn.execute("DELETE FROM recruitment_requests WHERE id = %s", (created_id,))
                    raw_conn.commit()


if __name__ == "__main__":
    unittest.main()
