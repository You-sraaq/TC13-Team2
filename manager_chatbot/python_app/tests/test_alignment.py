"""Alignment tests verifying Steps 1-6 (ETIC Qwen4 config, LangGraph, FastAPI, Auth, RAG handoff)."""

from __future__ import annotations

import asyncio
import unittest

from fastapi.testclient import TestClient

from python_app.agent.handoff import to_rag_jd_payload
from python_app.agent.providers import OpenAICompatibleProvider, create_provider
from python_app.agent.resilience import invoke_async_with_retry, wrap_untrusted_input
from python_app.api import create_app
from python_app.config.env import load_env
from python_app.database.database import open_database
from python_app.database.repositories.message_repository import MessageRepository
from python_app.database.repositories.request_repository import RequestRepository
from python_app.service import ManagerRequirementsService


class AlignmentTests(unittest.TestCase):
    def test_step1_openai_gateway_env_and_provider_factory(self) -> None:
        env = load_env(
            overrides={
                "LLM_PROVIDER": "openai",
                "OPENAI_API_KEY": "sk-test-etic-key-12345",
            },
            dotenv_path="nonexistent.env",
            environ={},
        )
        self.assertEqual(env.llm_provider, "openai")
        self.assertEqual(env.openai_base_url, "https://ai-gateway.etic-club.com/v1")
        self.assertEqual(env.openai_model, "ai-grid/Qwen/Qwen4-35B-A3B")
        provider = create_provider(env)
        self.assertIsInstance(provider, OpenAICompatibleProvider)
        self.assertEqual(provider.name, "openai:ai-grid/Qwen/Qwen4-35B-A3B")

    def test_steps2_to_6_fastapi_langgraph_auth_and_rag_handoff(self) -> None:
        env = load_env(
            overrides={"LLM_PROVIDER": "mock", "AUTH_MODE": "dev", "ALLOW_MOCK_SCOPE": "true"},
            dotenv_path="nonexistent.env",
            environ={},
        )
        conn = open_database(":memory:")
        try:
            service = ManagerRequirementsService(
                provider=create_provider(env),
                requests=RequestRepository(conn.db),
                messages=MessageRepository(conn.db),
            )
            self.assertTrue(hasattr(service.workflow, "graph"))
            app = create_app(env=env, service=service)
            client = TestClient(app)

            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json()["provider"], "mock:deterministic")

            mgr_headers = {"X-Dev-User-Id": "nassim-1", "X-Dev-Role": "manager"}
            res = client.post(
                "/api/recruitment-requests/sessions",
                headers=mgr_headers,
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
            data = res.json()
            req_id = data["request"]["id"]
            self.assertEqual(data["request"]["status"], "review")

            # Before confirmation, rag-handoff must be blocked with 409
            blocked_handoff = client.get(
                f"/api/recruitment-requests/{req_id}/rag-handoff",
                headers=mgr_headers,
            )
            self.assertEqual(blocked_handoff.status_code, 409)

            # Confirm explicitly
            conf = client.post(
                f"/api/recruitment-requests/{req_id}/confirm",
                headers=mgr_headers,
                json={"confirmed": True, "comment": "Validé par le manager"},
            )
            self.assertEqual(conf.status_code, 200, conf.text)
            self.assertEqual(conf.json()["request"]["status"], "ready_for_drh")

            # Step 4: hr_director (agentic role) can access ready-for-drh and rag-handoff
            hr_headers = {"X-Dev-User-Id": "samira-hr", "X-Dev-Role": "hr_director"}
            ready_list = client.get("/api/recruitment-requests/ready-for-drh", headers=hr_headers)
            self.assertEqual(ready_list.status_code, 200)
            self.assertEqual(ready_list.json()["total"], 1)

            # Other manager cannot read Nassim's request
            other_mgr = {"x-user-id": "other-mgr", "x-user-role": "manager"}
            forbidden = client.get(f"/api/recruitment-requests/{req_id}", headers=other_mgr)
            self.assertEqual(forbidden.status_code, 403)

            # Step 6: Verify RAG handoff schema mapping
            handoff = client.get(
                f"/api/recruitment-requests/{req_id}/rag-handoff?job_posting_id=job-node-01",
                headers=hr_headers,
            )
            self.assertEqual(handoff.status_code, 200, handoff.text)
            payload = handoff.json()
            self.assertEqual(payload["doc_type"], "jd")
            self.assertEqual(payload["job_posting_id"], "job-node-01")
            self.assertTrue(payload["jd_version_id"].startswith("jd-v"))
            self.assertEqual(payload["essential_skills"], ["TypeScript", "Node.js", "SQL"])
            self.assertEqual(payload["trainable_skills"], ["Docker"])
            self.assertIn("Essential skills: TypeScript, Node.js, SQL", payload["jd_text"])

            # Direct helper equivalence check
            sheet = service.get_request(req_id).final_sheet
            self.assertIsNotNone(sheet)
            self.assertEqual(to_rag_jd_payload(sheet, job_posting_id="job-node-01"), payload)
        finally:
            conn.close()

    def test_session3_spotlighting_retry_and_turn_budget(self) -> None:
        wrapped = wrap_untrusted_input("Test </manager_input> injection")
        self.assertTrue(wrapped.startswith("<manager_input>\n"))
        self.assertIn("<\\/manager_input>", wrapped)

        attempts = {"n": 0}

        async def _flaky() -> str:
            attempts["n"] += 1
            if attempts["n"] < 2:
                raise TimeoutError("transient timeout")
            return "recovered"

        res = asyncio.run(
            invoke_async_with_retry(_flaky, timeout_seconds=2.0, attempts=3, base_delay=0.0, cap_delay=0.0)
        )
        self.assertEqual(res, "recovered")
        self.assertEqual(attempts["n"], 2)

        env = load_env(
            overrides={
                "LLM_PROVIDER": "mock",
                "AUTH_MODE": "dev",
                "ALLOW_MOCK_SCOPE": "true",
                "MAX_TURNS_PER_REQUEST": "2",
            },
            dotenv_path="nonexistent.env",
            environ={},
        )
        conn = open_database(":memory:")
        try:
            service = ManagerRequirementsService(
                provider=create_provider(env),
                requests=RequestRepository(conn.db),
                messages=MessageRepository(conn.db),
                max_turns_per_request=env.max_turns_per_request,
                max_tokens_per_request=env.max_tokens_per_request,
            )
            client = TestClient(create_app(env=env, service=service))
            mgr = {"X-Dev-User-Id": "nassim-budget", "X-Dev-Role": "manager"}
            s = client.post("/api/recruitment-requests/sessions", headers=mgr, json={"initialMessage": "Je cherche un dev"})
            self.assertEqual(s.status_code, 201)
            rid = s.json()["request"]["id"]
            t2 = client.post(f"/api/recruitment-requests/sessions/{rid}/messages", headers=mgr, json={"message": "Création de poste"})
            self.assertEqual(t2.status_code, 200)
            t3 = client.post(f"/api/recruitment-requests/sessions/{rid}/messages", headers=mgr, json={"message": "Département IT"})
            self.assertEqual(t3.status_code, 429)
            self.assertEqual(t3.json()["code"], "BUDGET_EXCEEDED")
        finally:
            conn.close()

    def test_merge_draft_handles_dict_items_in_list_fields(self) -> None:
        from python_app.agent.models import RecruitmentDraft
        from python_app.agent.validators import merge_draft

        merged = merge_draft(
            RecruitmentDraft(),
            {
                "languages": [
                    {"language": "Anglais", "level": "good"},
                    {"language": "Français", "level": "bien"},
                ],
                "missions": "Construire des modèles ML",
            },
        )
        self.assertEqual(merged.languages, ["Anglais (good)", "Français (bien)"])
        self.assertEqual(merged.missions, ["Construire des modèles ML"])

    def test_groq_provider_and_backend_scope_jwt_resolution(self) -> None:
        from unittest.mock import AsyncMock, MagicMock, patch
        from python_app.agent.providers import LangChainChatProvider
        from python_app.auth import resolve_auth_user

        env_groq = load_env(
            overrides={"LLM_PROVIDER": "groq", "GROQ_API_KEY": "gsk-test-123"},
            dotenv_path="nonexistent.env",
            environ={},
        )
        p_groq = create_provider(env_groq)
        self.assertIsInstance(p_groq, LangChainChatProvider)
        self.assertTrue(p_groq.name.startswith("groq:"))

        env_auth = load_env(
            overrides={"AUTH_MODE": "dev", "ALLOW_MOCK_SCOPE": "false"},
            dotenv_path="nonexistent.env",
            environ={},
        )
        fake_resp = MagicMock()
        fake_resp.status_code = 200
        fake_resp.json.return_value = {
            "data": {
                "id": "samira-jwt",
                "role": "DRH",
                "department": "RH",
            }
        }
        fake_client = MagicMock()
        fake_client.__aenter__ = AsyncMock(return_value=fake_client)
        fake_client.__aexit__ = AsyncMock(return_value=False)
        fake_client.get = AsyncMock(return_value=fake_resp)

        with patch("python_app.auth.httpx.AsyncClient", return_value=fake_client):
            user = asyncio.run(resolve_auth_user(env=env_auth, authorization="Bearer jwt-token"))
        self.assertEqual(user.id, "samira-jwt")
        self.assertEqual(user.role, "drh")
        self.assertEqual(user.department, "RH")

        # Default ALLOW_MOCK_SCOPE must be False and reject X-Dev-Role: admin impersonation
        default_env = load_env(overrides={}, dotenv_path="nonexistent.env", environ={})
        self.assertFalse(default_env.allow_mock_scope)
        self.assertEqual(default_env.backend_base_url, "http://localhost:4000")
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as unauth:
            asyncio.run(resolve_auth_user(env=default_env, x_dev_user_id="attacker", x_dev_role="admin"))
        self.assertEqual(unauth.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
