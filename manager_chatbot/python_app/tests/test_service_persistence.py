from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
import sqlite3

from python_app.agent.models import LLMProviderError, RecruitmentDraft
from python_app.agent.validators import build_final_recruitment_sheet
from python_app.agent.providers.mock_provider import MockProvider
from python_app.database.database import open_database
from python_app.database.repositories.message_repository import MessageRepository
from python_app.database.repositories.request_repository import RequestRepository
from python_app.service import AgentDomainError, AuthUser, ManagerRequirementsService, can_list_ready_for_drh, can_mutate_request, can_read_request
from python_app.config.env import ConfigurationError, load_env


class ServicePersistenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_env_loader_strips_secrets_and_uses_temperature_default(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            dotenv = Path(temp) / ".env"
            dotenv.write_text("GEMINI_API_KEY=ignored\n", encoding="utf-8")
            env = load_env(
                {"GEMINI_TEMPERATURE": "  ", "API_AUTH_TOKEN": "  1234567890abcdef  ", "GEMINI_API_KEY": "  key-value  ", "CORS_ALLOWED_ORIGINS": " https://one.example/, *, , https://two.example/path/ "},
                dotenv_path=dotenv,
                environ={"AUTH_MODE": "api_key", "LLM_PROVIDER": "gemini"},
            )
            self.assertEqual(env.gemini_temperature, 0.2)
            self.assertEqual(env.api_auth_token, "1234567890abcdef")
            self.assertEqual(env.gemini_api_key, "key-value")
            self.assertEqual(env.cors_origins, ("https://one.example", "https://two.example/path"))

    async def test_env_loader_preserves_security_guards(self) -> None:
        with self.assertRaises(ConfigurationError):
            load_env({"AUTH_MODE": "api_key", "API_AUTH_TOKEN": "short"}, environ={})
        with self.assertRaises(ConfigurationError):
            load_env({"NODE_ENV": "production", "AUTH_MODE": "dev"}, environ={})
        with self.assertRaises(ConfigurationError):
            load_env({"LLM_PROVIDER": "gemini", "GEMINI_API_KEY": "  "}, environ={})

    async def test_auth_scoping_and_role_boundaries(self) -> None:
        self.assertTrue(can_read_request(AuthUser("owner", "manager"), "owner", "in_progress"))
        self.assertFalse(can_read_request(AuthUser("other", "manager"), "owner", "in_progress"))
        self.assertTrue(can_read_request(AuthUser("hr", "drh"), "owner", "ready_for_drh"))
        self.assertFalse(can_read_request(AuthUser("hr", "drh"), "owner", "review"))
        self.assertTrue(can_mutate_request(AuthUser("owner", "manager"), "owner"))
        self.assertFalse(can_mutate_request(AuthUser("hr", "drh"), "owner"))
        self.assertTrue(can_list_ready_for_drh(AuthUser("hr", "drh")))
        connection = open_database(":memory:")
        try:
            service = ManagerRequirementsService(provider=MockProvider(), requests=RequestRepository(connection.db), messages=MessageRepository(connection.db))
            with self.assertRaises(AgentDomainError):
                await service.create_session(owner_id="hr", owner_role="drh")
            request = await service.create_session(owner_id="owner")
            with self.assertRaises(AgentDomainError):
                await service.send_message(request_id=request.request.id, actor_id="other", message="Création")
            with self.assertRaises(AgentDomainError):
                service.get_request(request.request.id, AuthUser("hr", "drh"))
        finally:
            connection.close()

    async def test_requests_messages_and_versions_survive_database_reopen(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            path = str(Path(temp) / "doxa.sqlite")
            connection = open_database(path)
            service = ManagerRequirementsService(provider=MockProvider(), requests=RequestRepository(connection.db), messages=MessageRepository(connection.db))
            created = await service.create_session(owner_id="manager-persist")
            request_id = created.request.id
            await service.send_message(request_id=request_id, actor_id="manager-persist", message="J'ai besoin de 3 développeurs")
            before_messages = service.get_messages(request_id)
            before_versions = service.get_versions(request_id)
            connection.close()

            reopened = open_database(path)
            try:
                restored = ManagerRequirementsService(provider=MockProvider(), requests=RequestRepository(reopened.db), messages=MessageRepository(reopened.db))
                request = restored.get_request(request_id)
                self.assertEqual(request.status, "in_progress")
                self.assertEqual(request.draft.headcount, 3)
                self.assertEqual(len(restored.get_messages(request_id)), len(before_messages))
                self.assertEqual(len(restored.get_versions(request_id)), len(before_versions))
            finally:
                reopened.close()

    async def test_provider_errors_are_retryable_and_do_not_write_user_message(self) -> None:
        class FailedProvider:
            name = "gemini:unavailable"
            async def extract_requirements(self, **kwargs):
                raise LLMProviderError("503 Service Unavailable", code="GEMINI_EXTRACTION_FAILED", retryable=True)
            async def generate_clarification_question(self, input):
                return "question?"

        connection = open_database(":memory:")
        try:
            service = ManagerRequirementsService(provider=FailedProvider(), requests=RequestRepository(connection.db), messages=MessageRepository(connection.db))
            session = await service.create_session(owner_id="manager-error")
            with self.assertRaises(LLMProviderError) as raised:
                await service.send_message(request_id=session.request.id, actor_id="manager-error", message="Création de poste pour Data Analyst")
            self.assertEqual(raised.exception.code, "GEMINI_EXTRACTION_FAILED")
            self.assertTrue(raised.exception.retryable)
            self.assertEqual(len(service.get_messages(session.request.id)), 1)
        finally:
            connection.close()

    async def test_repository_and_sqlite_block_unconfirmed_incomplete_ready_state(self) -> None:
        connection = open_database(":memory:")
        try:
            repository = RequestRepository(connection.db)
            request = repository.create(owner_id="guard", owner_role="manager", draft=RecruitmentDraft())
            with self.assertRaisesRegex(ValueError, "incomplete or inconsistent"):
                repository.update_state(request_id=request.id, status="ready_for_drh", current_step="FINALIZE", draft=request.draft, final_sheet=None, missing_fields=[], ambiguities=[], inconsistencies=[], clarifications_log=[], changed_by="guard", confirmed_at="2026-12-21T00:00:00Z")
            with self.assertRaises(sqlite3.IntegrityError):
                connection.db.execute("UPDATE recruitment_requests SET status='ready_for_drh', final_json='{}', confirmed_at='2026-12-21T00:00:00Z' WHERE id=?", (request.id,))
            self.assertEqual(repository.find_by_id(request.id).status, "in_progress")

            complete = RecruitmentDraft(motif="depart", title="Gestionnaire de paie", headcount=1, department="Administration RH", missions=["Traiter les dossiers de paie"], requiredSkills=["Connaissance de la paie"], locations=["Oran"], workMode="onsite")
            confirmed_request = repository.create(owner_id="guard", owner_role="manager", draft=complete)
            candidate = build_final_recruitment_sheet(request_id=confirmed_request.id, version=2, created_at=confirmed_request.created_at, confirmed_at="2026-12-21T00:10:00Z", created_by="guard", draft=complete, clarifications_log=[])
            with self.assertRaisesRegex(ValueError, "explicit manager confirmation is required"):
                repository.update_state(request_id=confirmed_request.id, status="ready_for_drh", current_step="FINALIZE", draft=complete, final_sheet=candidate, missing_fields=[], ambiguities=[], inconsistencies=[], clarifications_log=[], changed_by="guard", confirmed_at="2026-12-21T00:10:00Z")
        finally:
            connection.close()


if __name__ == "__main__":
    unittest.main()

