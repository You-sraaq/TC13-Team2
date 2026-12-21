from __future__ import annotations

import unittest

from python_app.agent.models import ClarificationPromptInput, ExtractionResult, LLMProviderError, RecruitmentDraft
from python_app.agent.providers.mock_provider import MockProvider
from python_app.agent.schema import FinalRecruitmentSheet
from python_app.database.database import open_database
from python_app.database.repositories.message_repository import MessageRepository
from python_app.database.repositories.request_repository import RequestRepository
from python_app.service import AgentDomainError, ManagerRequirementsService


def create_test_service(provider=None):
    connection = open_database(":memory:")
    service = ManagerRequirementsService(provider=provider or MockProvider(), requests=RequestRepository(connection.db), messages=MessageRepository(connection.db))
    return service, connection


class ManagerRequirementsWorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def test_short_request_stays_in_progress_and_preserves_headcount(self) -> None:
        service, connection = create_test_service()
        try:
            start = await service.create_session(owner_id="mgr-count-only", initial_message="J'ai besoin de 3 développeurs")
            self.assertEqual(start.request.draft.headcount, 3)
            self.assertEqual(start.request.draft.title, "développeurs")
            self.assertIsNone(start.request.draft.motif)
            self.assertIsNone(start.request.draft.motif_detail)
            self.assertIsNone(start.request.draft.department)
            self.assertEqual(start.request.draft.locations, [])
            self.assertIsNone(start.request.draft.work_mode)
            self.assertEqual(start.request.draft.missions, [])
            self.assertEqual(start.request.draft.required_skills, [])
            self.assertEqual(start.request.draft.desirable_skills, [])
            self.assertEqual(start.request.draft.acquirable_skills, [])
            self.assertEqual(start.request.status, "in_progress")
            self.assertIsNone(start.request.final_sheet)
            self.assertIn("motif", start.validation.missing_fields)
            self.assertIn("motif", start.validation.level1_completeness.missing_required_fields)
            self.assertTrue(any(issue.field == "title" for issue in start.validation.ambiguities))
            self.assertRegex(start.reply, r"motif.*d[eé]part.*cr[eé]ation.*augmentation")
            self.assertEqual(start.reply.count("?"), 1)
            with self.assertRaises(AgentDomainError) as raised:
                await service.confirm_sheet(request_id=start.request.id, actor_id="mgr-count-only")
            self.assertEqual(raised.exception.code, "INCOMPLETE_REQUIREMENTS")
            self.assertEqual(raised.exception.status_code, 422)
            self.assertEqual(service.get_request(start.request.id).status, "in_progress")
            self.assertIsNone(service.get_request(start.request.id).final_sheet)
            self.assertEqual(service.list_ready_for_drh()[1], 0)
            clarified = await service.send_message(request_id=start.request.id, actor_id="mgr-count-only", message="Création de poste.")
            self.assertEqual(clarified.request.draft.motif, "creation")
            self.assertEqual(clarified.request.draft.headcount, 3)
            self.assertEqual(clarified.request.status, "in_progress")
            self.assertIsNone(clarified.request.final_sheet)
        finally:
            connection.close()

    async def test_typo_short_request_keeps_incompleteness(self) -> None:
        service, connection = create_test_service()
        try:
            start = await service.create_session(owner_id="mgr-typo", initial_message="je besion 3 developpers")
            self.assertEqual(start.request.draft.headcount, 3)
            self.assertEqual(start.request.draft.title, "developpers")
            self.assertIsNone(start.request.draft.motif)
            self.assertIn("motif", start.validation.missing_fields)
            self.assertTrue(any(issue.field == "title" for issue in start.validation.ambiguities))
            self.assertEqual(start.request.status, "in_progress")
            self.assertIsNone(start.request.final_sheet)
        finally:
            connection.close()

    async def test_complete_initial_request_requires_explicit_confirmation(self) -> None:
        service, connection = create_test_service()
        try:
            start = await service.create_session(owner_id="mgr-1", initial_message=(
                "Création de poste pour 1 Ingénieur Backend TypeScript au département Plateforme.\n"
                "Justification : lancement d’un nouveau produit API.\n"
                "Missions : Concevoir les API REST; Écrire les tests automatisés des endpoints API.\n"
                "Compétences indispensables : TypeScript, Node.js, SQL.\n"
                "Compétences souhaitables : Observabilité applicative.\n"
                "Compétences acquérables : Docker.\n"
                "Lieu : Oran.\nMode : présentiel.\nOutils : Node.js, PostgreSQL."
            ))
            self.assertEqual(start.request.status, "review")
            self.assertEqual(start.request.current_step, "REVIEW")
            self.assertIsNone(start.request.final_sheet)
            self.assertIsNone(service.get_request(start.request.id).final_sheet)
            confirmed = await service.send_message(request_id=start.request.id, actor_id="mgr-1", message="Oui je confirme, tu peux transmettre à la DRH.")
            self.assertEqual(confirmed.request.status, "ready_for_drh")
            self.assertEqual(confirmed.request.current_step, "FINALIZE")
            self.assertIsNotNone(confirmed.request.final_sheet)
            parsed = FinalRecruitmentSheet.model_validate(confirmed.request.final_sheet)
            self.assertEqual(parsed.status, "ready_for_drh")
            self.assertEqual(parsed.context.motif, "creation")
        finally:
            connection.close()

    async def test_vague_conversation_asks_one_question_and_does_not_invent(self) -> None:
        service, connection = create_test_service()
        try:
            first = await service.create_session(owner_id="mgr-2", initial_message="Je cherche un développeur polyvalent.")
            self.assertEqual(first.request.status, "in_progress")
            self.assertFalse(first.validation.is_complete)
            self.assertIsNone(first.request.draft.headcount)
            self.assertIsNone(first.request.draft.department)
            self.assertIsNone(first.request.draft.motif)
            self.assertEqual(first.reply.count("?"), 1)
            premature = await service.send_message(request_id=first.request.id, actor_id="mgr-2", message="Oui je confirme, envoie comme ça à la DRH.")
            self.assertEqual(premature.request.status, "in_progress")
            self.assertIsNone(premature.request.final_sheet)
            second = await service.send_message(request_id=first.request.id, actor_id="mgr-2", message="Création de poste pour 1 Développeur Backend Node.js dans le département Ingénierie. Justification : lancement de nouvelles intégrations API. Lieu : Alger. Mode : hybride. Outils : Node.js, SQLite.")
            self.assertEqual(second.request.status, "in_progress")
            self.assertEqual(second.request.draft.headcount, 1)
            self.assertEqual(second.request.draft.title, "Développeur Backend Node.js")
            self.assertEqual(second.reply.count("?"), 1)
            third = await service.send_message(request_id=first.request.id, actor_id="mgr-2", message="Missions : Développer les endpoints API; Maintenir le schéma SQLite.")
            self.assertEqual(third.request.status, "in_progress")
            self.assertEqual(third.reply.count("?"), 1)
            fourth = await service.send_message(request_id=first.request.id, actor_id="mgr-2", message="Compétences : TypeScript, Docker.")
            self.assertEqual(fourth.request.status, "in_progress")
            self.assertTrue(fourth.validation.has_unclear_skills)
            fifth = await service.send_message(request_id=first.request.id, actor_id="mgr-2", message="TypeScript est indispensable. PostgreSQL est souhaitable. Docker peut être appris.")
            self.assertEqual(fifth.request.status, "review")
            self.assertEqual(fifth.request.draft.required_skills, ["TypeScript"])
            self.assertEqual(fifth.request.draft.desirable_skills, ["PostgreSQL"])
            self.assertEqual(fifth.request.draft.acquirable_skills, ["Docker"])
            self.assertEqual(fifth.request.draft.unclear_skills, [])
            self.assertGreaterEqual(len(service.get_messages(first.request.id)), 10)
            self.assertGreaterEqual(len(fifth.request.clarifications_log), 4)
        finally:
            connection.close()

    async def test_skill_contradiction_blocks_review_until_fixed(self) -> None:
        service, connection = create_test_service()
        try:
            start = await service.create_session(owner_id="mgr-3", initial_message=(
                "Création de poste pour 1 Développeur junior au département Produit.\n"
                "Justification : lancement d’une nouvelle interface produit.\n"
                "Missions : Concevoir les écrans React; Corriger les anomalies front.\n"
                "Compétences indispensables : React, TypeScript.\nCompétences souhaitables : TypeScript.\n"
                "Lieu : Oran.\nMode : présentiel.\nOutils : React, TypeScript."
            ))
            self.assertEqual(start.request.status, "in_progress")
            self.assertTrue(any(issue.code == "SKILL_CLASSIFICATION_CONFLICT" for issue in start.validation.inconsistencies))
            fixed = await service.modify_before_confirm(request_id=start.request.id, actor_id="mgr-3", updates={"desirableSkills": ["Accessibilité numérique"]}, summary="Correction de la classification de TypeScript")
            self.assertEqual(fixed.request.status, "review")
            self.assertTrue(fixed.validation.is_complete)
        finally:
            connection.close()

    async def test_edit_before_confirmation_tracks_versions(self) -> None:
        service, connection = create_test_service()
        try:
            start = await service.create_session(owner_id="mgr-4", initial_message=(
                "Départ à remplacer : 1 Chargé de clientèle au département Commercial.\n"
                "Missions : Suivre le portefeuille clients; Rédiger les devis mensuels.\n"
                "Compétences indispensables : Négociation, Relation client.\nLieu : Alger.\nMode : présentiel.\n"
                "Langues : Anglais professionnel pour les appels clients."
            ))
            self.assertEqual(start.request.status, "review")
            rejected = await service.send_message(request_id=start.request.id, actor_id="mgr-4", message="Non pas encore, je veux modifier le nombre de postes.")
            self.assertEqual(rejected.request.status, "in_progress")
            modified = await service.modify_before_confirm(request_id=start.request.id, actor_id="mgr-4", updates={"headcount": 2, "motifDetail": "Deux départs distincts sont à remplacer dans le service client.", "locations": ["Oran", "Tlemcen"], "locationDistribution": {"Oran": 1, "Tlemcen": 1}}, summary="Passage à 2 postes sur Oran et Tlemcen")
            self.assertEqual(modified.request.status, "review")
            self.assertEqual(modified.request.draft.headcount, 2)
            request, sheet = await service.confirm_sheet(request_id=start.request.id, actor_id="mgr-4")
            self.assertEqual(sheet.status, "ready_for_drh")
            self.assertEqual(sheet.position.headcount, 2)
            versions = service.get_versions(start.request.id)
            self.assertGreaterEqual(len(versions), 4)
            self.assertEqual(versions[-1].event_type, "confirmed")
            self.assertTrue(any(item.event_type == "modified_before_confirm" for item in versions))
        finally:
            connection.close()

    async def test_provider_failure_preserves_state_and_clarification_failure_falls_back(self) -> None:
        class FailingProvider:
            name = "gemini:mock-down"
            async def extract_requirements(self, **kwargs):
                raise LLMProviderError("503 Service Unavailable", code="GEMINI_EXTRACTION_FAILED", retryable=True)
            async def generate_clarification_question(self, input: ClarificationPromptInput) -> str:
                raise LLMProviderError("503 Service Unavailable", retryable=True)

        down, down_connection = create_test_service(FailingProvider())
        try:
            session = await down.create_session(owner_id="mgr-5")
            with self.assertRaises(LLMProviderError) as raised:
                await down.send_message(request_id=session.request.id, actor_id="mgr-5", message="Création de poste pour un Data Analyst.")
            self.assertTrue(raised.exception.retryable)
            self.assertEqual(len(down.get_messages(session.request.id)), 1)
        finally:
            down_connection.close()

        mock = MockProvider()
        class FlakyClarificationProvider:
            name = "gemini:flaky-phrasing"
            async def extract_requirements(self, **kwargs):
                return await mock.extract_requirements(**kwargs)
            async def generate_clarification_question(self, input: ClarificationPromptInput) -> str:
                raise LLMProviderError("Rate limited", code="GEMINI_TIMEOUT", retryable=True)

        fallback, fallback_connection = create_test_service(FlakyClarificationProvider())
        try:
            session = await fallback.create_session(owner_id="mgr-5", initial_message="Je veux recruter un développeur backend.")
            self.assertTrue(session.used_fallback_question)
            self.assertEqual(session.request.status, "in_progress")
            self.assertGreater(len(session.reply), 10)
        finally:
            fallback_connection.close()

    async def test_rogue_provider_cannot_confirm_incomplete_request(self) -> None:
        class RogueProvider:
            name = "gemini:rogue-confirm"
            async def extract_requirements(self, **kwargs):
                return ExtractionResult(intent="confirm", patch={"title": "Développeur polyvalent"}, confirmedExplicitly=True)
            async def generate_clarification_question(self, input: ClarificationPromptInput) -> str:
                return "Quel est le motif précis de ce recrutement ?"

        service, connection = create_test_service(RogueProvider())
        try:
            first = await service.create_session(owner_id="mgr-rogue", initial_message="Je veux un développeur polyvalent, envoie direct à la DRH.")
            self.assertEqual(first.request.status, "in_progress")
            self.assertIsNone(first.request.final_sheet)
            second = await service.send_message(request_id=first.request.id, actor_id="mgr-rogue", message="Je confirme quand même, transmets tout de suite.")
            self.assertEqual(second.request.status, "in_progress")
            self.assertEqual(second.request.current_step, "CLARIFY")
            self.assertIsNone(second.request.final_sheet)
            self.assertEqual(service.list_ready_for_drh()[1], 0)
        finally:
            connection.close()


if __name__ == "__main__":
    unittest.main()

