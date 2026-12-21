from __future__ import annotations

import unittest

from python_app.agent.models import RecruitmentDraft
from python_app.agent.providers.mock_provider import MockProvider


class MockProviderTests(unittest.IsolatedAsyncioTestCase):
    async def test_records_explicit_no_preference_for_contract(self) -> None:
        result = await MockProvider().extract_requirements(
            user_message="Je n’ai pas de préférence.",
            current_draft=RecruitmentDraft(title="Développeur Backend"),
            last_assistant_question="Quel type de contrat envisagez-vous ? Si vous n’avez pas de préférence, dites-le explicitement pour que ce soit enregistré.",
            current_step="CLARIFY",
        )
        self.assertEqual(result.patch.get("conditionalAnswers"), {"contractType": "no_preference"})
        self.assertNotIn("contractType", result.patch)

    async def test_records_tools_not_applicable_without_adding_fake_tool(self) -> None:
        result = await MockProvider().extract_requirements(
            user_message="Aucun outil spécifique n’est requis.",
            current_draft=RecruitmentDraft(title="Développeur Backend"),
            last_assistant_question="Quels outils ou technologies précis sont nécessaires, ou confirmez-vous qu’aucun outil spécifique n’est requis ?",
            current_step="CLARIFY",
        )
        self.assertEqual(result.patch.get("conditionalAnswers"), {"tools": "not_applicable"})
        self.assertNotIn("tools", result.patch)


if __name__ == "__main__":
    unittest.main()

