from __future__ import annotations

import unittest

from pydantic import ValidationError

from python_app.agent.completeness_grid import (
    COMPLETENESS_GRID,
    check_location_distribution_consistency,
    requires_education_field,
    requires_tools_field,
)
from python_app.agent.models import RecruitmentDraft
from python_app.agent.schema import FinalRecruitmentSheet, has_concrete_mission
from python_app.agent.validators import (
    build_deterministic_question,
    detect_inconsistencies,
    merge_draft,
    validate_draft,
)


def complete_draft() -> RecruitmentDraft:
    return RecruitmentDraft(motif="depart", title="Gestionnaire de paie", headcount=1, department="Administration RH", missions=["Traiter les dossiers de paie"], requiredSkills=["Connaissance de la paie"], locations=["Oran"], workMode="onsite")


def final_sheet() -> dict:
    return {
        "requestId": "11111111-1111-4111-8111-111111111111", "version": 1, "status": "ready_for_drh",
        "createdAt": "2026-12-21T00:00:00Z", "confirmedAt": "2026-12-21T00:10:00Z", "createdBy": "manager-1",
        "context": {"motif": "depart", "motifDetail": None, "department": "Administration RH", "targetStartDate": None},
        "position": {"title": "Gestionnaire de paie", "headcount": 1, "locations": ["Oran"], "locationDistribution": None, "workMode": "onsite", "contractType": None},
        "missions": ["Traiter les dossiers de paie"], "skills": {"required": ["Connaissance de la paie"], "desirable": [], "acquirable": []},
        "profile": {"experienceMinYears": None, "experienceFlexible": None, "experienceLevelLabel": None, "education": None, "tools": [], "languages": []},
        "additionalInfo": {"notes": "Remplacement prévu sur une mission courte."}, "conditionalAnswers": {}, "clarificationsLog": [],
    }


class CompletenessGridTests(unittest.TestCase):
    def test_required_fields_are_separate_from_conditional_and_optional(self) -> None:
        report = validate_draft(RecruitmentDraft())
        self.assertEqual(len({field.key for field in COMPLETENESS_GRID}), len(COMPLETENESS_GRID))
        self.assertFalse(report.is_complete)
        self.assertEqual(report.missing_fields, ["motif", "title", "headcount", "department", "missions", "requiredSkills", "locations", "workMode"])
        self.assertTrue(any(field.key == "motifDetail" and field.tier == "conditional" for field in COMPLETENESS_GRID))
        self.assertTrue(any(field.key == "desirableSkills" and field.tier == "optional" for field in COMPLETENESS_GRID))

    def test_motive_and_justification_are_separate(self) -> None:
        report = validate_draft(complete_draft().model_copy(update={"motif": "creation"}))
        self.assertEqual(next(field.status for field in report.level2_quality.field_evaluations if field.field == "motif"), "PRECISE")
        self.assertIn("motifDetail", report.missing_conditional_fields)
        explained = validate_draft(complete_draft().model_copy(update={"motif": "creation", "motif_detail": "Ouverture d’une nouvelle activité de paie pour les filiales."}))
        self.assertNotIn("motifDetail", explained.missing_conditional_fields)

    def test_concrete_mission_and_generic_mission(self) -> None:
        self.assertTrue(validate_draft(complete_draft()).is_complete)
        report = validate_draft(complete_draft().model_copy(update={"missions": ["Aider l’équipe"]}))
        self.assertFalse(report.is_complete)
        self.assertTrue(any(issue.field == "missions" for issue in report.ambiguities))

    def test_accented_initial_action(self) -> None:
        self.assertTrue(validate_draft(complete_draft().model_copy(update={"missions": ["Écrire les tests automatisés des endpoints API"]})).is_complete)

    def test_named_project_is_specific_but_bare_project_is_vague(self) -> None:
        self.assertFalse(has_concrete_mission("Gérer le projet"))
        self.assertTrue(has_concrete_mission("Gérer le projet de migration cloud"))

    def test_technical_and_education_conditions(self) -> None:
        for title in ("Développeur Node.js", "Développeuse Node.js", "developpers", "Ingénieure", "Analystes", "Architectes", "Responsable sécurité"):
            self.assertTrue(requires_tools_field(RecruitmentDraft(title=title)), title)
        self.assertTrue(requires_tools_field(RecruitmentDraft(missions=["Développer une API REST"])))
        self.assertFalse(requires_tools_field(RecruitmentDraft(title="Développement commercial")))
        self.assertTrue(requires_education_field(RecruitmentDraft(title="Master exigé")))

    def test_distribution_requires_exact_normalized_location_mapping(self) -> None:
        common = {"headcount": 3, "locations": ["Oran", "Tlemcen"]}
        self.assertTrue(check_location_distribution_consistency(RecruitmentDraft(**common, locationDistribution={"oran": 2, "TLEMCEN": 1}))[0])
        for distribution in ({"Paris": 3}, {"Oran": 3}, {"Oran": 1, "oran": 1, "Tlemcen": 1}):
            self.assertFalse(check_location_distribution_consistency(RecruitmentDraft(**common, locationDistribution=distribution))[0])

    def test_skill_categories_remain_separate(self) -> None:
        draft = merge_draft(complete_draft(), {"desirableSkills": ["Sage Paie"], "acquirableSkills": ["Horoquartz"]})
        self.assertEqual(draft.required_skills, ["Connaissance de la paie"])
        self.assertEqual(draft.desirable_skills, ["Sage Paie"])
        self.assertEqual(draft.acquirable_skills, ["Horoquartz"])
        self.assertTrue(validate_draft(draft).is_complete)

    def test_unrelated_edit_preserves_existing_answers(self) -> None:
        prior = RecruitmentDraft.model_validate({**complete_draft().to_dict(), "notes": "Remplacement sur une mission courte.", "conditionalAnswers": {"contractType": "no_preference"}})
        updated = merge_draft(prior, {"department": "Finance"})
        self.assertEqual(updated.title, prior.title)
        self.assertEqual(updated.required_skills, prior.required_skills)
        self.assertEqual(updated.conditional_answers.explicit_dict(), {"contractType": "no_preference"})

    def test_vague_skill_is_not_accepted(self) -> None:
        report = validate_draft(complete_draft().model_copy(update={"required_skills": ["Bon relationnel"]}))
        self.assertFalse(report.is_complete)
        self.assertTrue(any(issue.field == "requiredSkills" for issue in report.ambiguities))

    def test_conditional_contract_requires_explicit_answer(self) -> None:
        draft = complete_draft().model_copy(update={"notes": "Remplacement prévu sur une mission courte."})
        unanswered = validate_draft(draft)
        self.assertIn("contractType", unanswered.missing_conditional_fields)
        self.assertEqual(next(field.status for field in unanswered.level2_quality.field_evaluations if field.field == "contractType"), "ABSENT")
        answered = validate_draft(RecruitmentDraft.model_validate({**draft.to_dict(), "conditionalAnswers": {"contractType": "no_preference"}}))
        self.assertNotIn("contractType", answered.missing_conditional_fields)
        self.assertEqual(next(field.status for field in answered.level2_quality.field_evaluations if field.field == "contractType"), "NO_PREFERENCE")

    def test_inactive_conditional_language_is_not_applicable(self) -> None:
        report = validate_draft(complete_draft())
        self.assertEqual(next(field.status for field in report.level2_quality.field_evaluations if field.field == "languages"), "NOT_APPLICABLE")

    def test_explicit_conditional_non_applicability_is_recorded(self) -> None:
        draft = RecruitmentDraft.model_validate({**complete_draft().to_dict(), "title": "Développeur backend", "conditionalAnswers": {"tools": "not_applicable"}})
        report = validate_draft(draft)
        self.assertNotIn("tools", report.missing_conditional_fields)
        self.assertEqual(next(field.status for field in report.level2_quality.field_evaluations if field.field == "tools"), "NOT_APPLICABLE")

    def test_cross_category_skill_conflict_is_blocking(self) -> None:
        issues = detect_inconsistencies(RecruitmentDraft(requiredSkills=["SQL"], desirableSkills=["sql"], acquirableSkills=["Docker"]))
        self.assertTrue(any(issue.code == "SKILL_CLASSIFICATION_CONFLICT" for issue in issues))

    def test_final_schema_requires_quality_and_explicit_conditionals(self) -> None:
        raw = final_sheet()
        with self.assertRaises(ValidationError):
            FinalRecruitmentSheet.model_validate(raw)
        raw["conditionalAnswers"] = {"contractType": "no_preference"}
        self.assertEqual(FinalRecruitmentSheet.model_validate(raw).conditional_answers.contract_type, "no_preference")
        bad_skill = {**raw, "skills": {"required": ["SQL"], "desirable": ["sql"], "acquirable": []}}
        with self.assertRaises(ValidationError):
            FinalRecruitmentSheet.model_validate(bad_skill)
        vague = {**raw, "skills": {"required": ["SQL"], "desirable": ["Dynamique"], "acquirable": []}}
        with self.assertRaises(ValidationError):
            FinalRecruitmentSheet.model_validate(vague)

    def test_clarification_is_one_targeted_question(self) -> None:
        draft = complete_draft().model_copy(update={"missions": ["Aider l’équipe"]})
        report = validate_draft(draft)
        question = build_deterministic_question(report, draft)
        self.assertEqual(question.count("?"), 1)
        self.assertIn("Quelle action réalisera", question)


if __name__ == "__main__":
    unittest.main()

