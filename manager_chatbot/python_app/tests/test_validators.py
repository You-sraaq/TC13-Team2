from __future__ import annotations

import unittest

from pydantic import ValidationError

from python_app.agent.models import RecruitmentDraft
from python_app.agent.schema import (
    VAGUE_CONTRACT_TYPE_PATTERN,
    VAGUE_MOTIF_DETAIL_PATTERN,
    FinalRecruitmentSheet,
    has_precise_language_expectation,
)
from python_app.agent.validators import (
    build_final_recruitment_sheet,
    detect_ambiguities,
    detect_inconsistencies,
    merge_draft,
    validate_draft,
)


class DeterministicValidatorTests(unittest.TestCase):
    def test_flags_all_required_fields_when_draft_is_empty(self) -> None:
        report = validate_draft(RecruitmentDraft())
        self.assertFalse(report.is_complete)
        self.assertEqual(report.missing_fields, ["motif", "title", "headcount", "department", "missions", "requiredSkills", "locations", "workMode"])

    def test_detects_vague_formulation(self) -> None:
        issues = detect_ambiguities(RecruitmentDraft(motif="creation", title="Développeur polyvalent", headcount=1, department="IT", missions=["Faire du développement"], requiredSkills=["Dynamique et motivé"]))
        self.assertGreaterEqual(len(issues), 3)
        self.assertTrue(any(item.field == "title" for item in issues))
        self.assertTrue(any(item.field == "missions" for item in issues))
        self.assertTrue(any(item.field == "requiredSkills" for item in issues))

    def test_generic_developer_title_is_vague_but_specialized_title_is_not(self) -> None:
        self.assertTrue(any(item.field == "title" for item in detect_ambiguities(RecruitmentDraft(title="développeur"))))
        self.assertFalse(any(item.field == "title" for item in detect_ambiguities(RecruitmentDraft(title="Développeur Backend Node.js"))))

    def test_accented_precision_terms_and_contextual_skills(self) -> None:
        self.assertTrue(has_precise_language_expectation("Anglais écrit"))
        draft = RecruitmentDraft(motif="depart", title="Gestionnaire de paie", headcount=1, department="Administration RH", missions=["Traiter les dossiers de paie"], requiredSkills=["motivé"], locations=["Oran"], workMode="onsite")
        self.assertFalse(validate_draft(draft).is_complete)
        self.assertTrue(VAGUE_CONTRACT_TYPE_PATTERN.fullmatch("a voir"))
        self.assertTrue(VAGUE_CONTRACT_TYPE_PATTERN.fullmatch("à définir"))
        self.assertTrue(VAGUE_MOTIF_DETAIL_PATTERN.fullmatch("a voir"))
        for department in ("mon équipe", "notre équipe ingénierie"):
            report = validate_draft(RecruitmentDraft(motif="depart", title="Gestionnaire de paie", headcount=1, department=department, missions=["Traiter les dossiers de paie"], requiredSkills=["Connaissance de la paie"], locations=["Oran"], workMode="onsite"))
            self.assertTrue(any(issue.field == "department" for issue in report.ambiguities), department)
        contextual = RecruitmentDraft(motif="depart", title="Gestionnaire de paie", headcount=1, department="Administration RH", missions=["Traiter les dossiers de paie"], requiredSkills=["Autonome sur Docker"], locations=["Oran"], workMode="onsite")
        self.assertTrue(validate_draft(contextual).is_complete)
        vague = validate_draft(contextual.model_copy(update={"required_skills": ["Veille tech"]}))
        self.assertTrue(any(issue.field == "requiredSkills" for issue in vague.ambiguities))

    def test_detects_unclassified_skills(self) -> None:
        report = validate_draft(RecruitmentDraft(motif="creation", title="Développeur Backend Node.js", headcount=1, department="Engineering", missions=["Concevoir des API REST Hono", "Maintenir la base SQLite"], requiredSkills=["TypeScript"], unclearSkills=["Docker", "Kubernetes"]))
        self.assertFalse(report.is_complete)
        self.assertTrue(report.has_unclear_skills)
        self.assertTrue(any(issue.field == "unclearSkills" for issue in report.ambiguities))

    def test_skill_overlap_is_blocked_and_explicit_merge_resolves_it(self) -> None:
        conflicts = detect_inconsistencies(RecruitmentDraft(requiredSkills=["Docker", "TypeScript"], acquirableSkills=["docker", "Kubernetes"]))
        self.assertTrue(any(issue.code == "SKILL_CLASSIFICATION_CONFLICT" for issue in conflicts))
        resolved = merge_draft(RecruitmentDraft(requiredSkills=["Docker", "TypeScript"], acquirableSkills=["Kubernetes"], unclearSkills=["GraphQL"]), {"acquirableSkills": ["Docker", "GraphQL"]})
        self.assertEqual(resolved.required_skills, ["TypeScript"])
        self.assertEqual(resolved.acquirable_skills, ["Kubernetes", "Docker", "GraphQL"])
        self.assertEqual(resolved.unclear_skills, [])

    def test_concrete_contradictions_and_duplicate_wording(self) -> None:
        self.assertTrue(any(issue.code == "SKILL_CLASSIFICATION_CONFLICT" and issue.severity == "blocking" for issue in detect_inconsistencies(RecruitmentDraft(requiredSkills=["SQL"], desirableSkills=["sql"]))))
        self.assertTrue(any(issue.code == "HEADCOUNT_LOCATIONS_MISMATCH" for issue in detect_inconsistencies(RecruitmentDraft(headcount=1, locations=["Alger", "Oran", "Tlemcen"]))))
        self.assertTrue(any(issue.code == "CONDITIONAL_ANSWER_CONFLICT" for issue in detect_inconsistencies(RecruitmentDraft(contractType="CDI", conditionalAnswers={"contractType": "no_preference"}))))
        for notes in ("100% présentiel", "full remote"):
            self.assertTrue(any(issue.code == "WORK_MODE_CONFLICT" for issue in detect_inconsistencies(RecruitmentDraft(workMode="hybrid", notes=notes))))
        duplicate = next(issue for issue in detect_inconsistencies(RecruitmentDraft(requiredSkills=["TypeScript", "typescript"])) if issue.code == "SKILL_CLASSIFICATION_CONFLICT")
        self.assertIn("répétée dans la catégorie", duplicate.message)

    def test_final_sheet_builder_requires_complete_data(self) -> None:
        with self.assertRaises(ValueError):
            build_final_recruitment_sheet(request_id="11111111-1111-4111-8111-111111111111", version=2, created_at="2026-12-21T00:00:00Z", confirmed_at="2026-12-21T00:10:00Z", created_by="mgr-1", draft=RecruitmentDraft(title="Backend Engineer"), clarifications_log=[])
        sheet = build_final_recruitment_sheet(request_id="11111111-1111-4111-8111-111111111111", version=2, created_at="2026-12-21T00:00:00Z", confirmed_at="2026-12-21T00:10:00Z", created_by="mgr-1", draft=RecruitmentDraft(motif="creation", motifDetail="Lancement d’une nouvelle activité de support client.", title="Ingénieur Backend TypeScript", headcount=2, department="Plateforme", missions=["Concevoir les API REST", "Assurer les tests automatisés"], requiredSkills=["TypeScript", "Node.js", "SQL"], desirableSkills=["Observabilité applicative"], acquirableSkills=["LangGraph"], locations=["Oran", "Tlemcen"], locationDistribution={"Oran": 1, "Tlemcen": 1}, workMode="onsite", tools=["Node.js"], contractType="CDI", experienceMinYears=3, experienceFlexible=True), clarifications_log=[])
        self.assertEqual(sheet.status, "ready_for_drh")
        self.assertEqual(sheet.version, 2)
        self.assertEqual(sheet.position.headcount, 2)
        self.assertEqual(sheet.skills.required, ["TypeScript", "Node.js", "SQL"])
        self.assertEqual(sheet.skills.acquirable, ["LangGraph"])

    def test_final_model_blocks_vague_or_contradictory_sheets(self) -> None:
        base = {
            "requestId": "11111111-1111-4111-8111-111111111111", "version": 2, "status": "ready_for_drh",
            "createdAt": "2026-12-21T00:00:00Z", "confirmedAt": "2026-12-21T00:10:00Z", "createdBy": "mgr-1",
            "context": {"motif": "creation", "motifDetail": "Lancement d’une nouvelle activité de support client.", "department": "Plateforme", "targetStartDate": None},
            "position": {"title": "Ingénieur Backend Node.js", "headcount": 1, "locations": ["Oran"], "locationDistribution": None, "workMode": "hybrid", "contractType": "CDI"},
            "missions": ["Concevoir les API REST sécurisées"], "skills": {"required": ["TypeScript"], "acquirable": ["Docker"]},
            "profile": {"experienceMinYears": 2, "experienceFlexible": False, "experienceLevelLabel": None, "education": None, "tools": ["Node.js"], "languages": []},
            "additionalInfo": {"notes": None}, "conditionalAnswers": {}, "clarificationsLog": [],
        }
        self.assertEqual(FinalRecruitmentSheet.model_validate(base).status, "ready_for_drh")
        for mutated in (
            {**base, "position": {**base["position"], "title": "Développeur polyvalent"}},
            {**base, "skills": {"required": ["TypeScript"], "acquirable": ["typescript"]}},
            {**base, "position": {**base["position"], "locations": ["Oran", "Alger"]}},
            {**base, "profile": {**base["profile"], "languages": ["Anglais"]}},
            {**base, "position": {**base["position"], "title": "Master exigé"}, "profile": {**base["profile"], "education": None}},
            {**base, "additionalInfo": {"notes": "full remote"}},
            {**base, "additionalInfo": {"notes": "100% présentiel"}},
            {**base, "missions": []},
            {**base, "skills": {"required": [], "desirable": [], "acquirable": []}},
            {**base, "position": {**base["position"], "locationDistribution": {"Oran": 0}}},
            {**base, "profile": {**base["profile"], "experienceMinYears": 41}},
        ):
            with self.assertRaises(ValidationError):
                FinalRecruitmentSheet.model_validate(mutated)
        distribution_base = {**base, "position": {**base["position"], "headcount": 3, "locations": ["Oran", "Tlemcen"]}}
        for distribution in ({"Paris": 3}, {"Oran": 3}, {"Oran": 1, "oran": 1, "Tlemcen": 1}):
            with self.assertRaises(ValidationError):
                FinalRecruitmentSheet.model_validate({**distribution_base, "position": {**distribution_base["position"], "locationDistribution": distribution}})
        accepted = FinalRecruitmentSheet.model_validate({**distribution_base, "position": {**distribution_base["position"], "locationDistribution": {"oran": 2, "TLEMCEN": 1}}})
        self.assertEqual(accepted.position.location_distribution, {"oran": 2, "TLEMCEN": 1})
        self.assertTrue(has_precise_language_expectation("Anglais écrit"))


if __name__ == "__main__":
    unittest.main()

