"""Two-level deterministic completeness, precision, and consistency checks."""

from __future__ import annotations

import re
from typing import Any, Literal

from .completeness_grid import (
    COMPLETENESS_GRID,
    REQUIRED_FIELD_KEYS,
    check_location_distribution_consistency,
    get_active_conditional_fields,
    get_field_spec,
    has_precise_missions,
    is_vague_department,
    is_vague_location,
    is_vague_motif_detail,
    is_vague_start_date,
    is_vague_tool,
    requires_location_distribution_field,
    requires_motif_detail_field,
)
from .models import (
    AmbiguityIssue,
    ClarificationEntry,
    CompletenessValidationResult,
    FinalRecruitmentSheet,
    InconsistencyIssue,
    QualityValidationResult,
    RecruitmentDraft,
    ValidationReport,
)
from .schema import (
    VAGUE_CONTRACT_TYPE_PATTERN,
    VAGUE_EDUCATION_PATTERN,
    VAGUE_EXPERIENCE_LEVEL_PATTERN,
    VAGUE_SKILL_PATTERN,
    VAGUE_TITLE_PATTERN,
    get_work_mode_notes_conflict,
    has_precise_language_expectation,
    normalize_text,
)

REQUIRED_FIELDS = REQUIRED_FIELD_KEYS
FIELD_TO_ATTR = {field.key: field.key for field in COMPLETENESS_GRID}
FIELD_TO_ATTR.update({
    "motifDetail": "motif_detail",
    "requiredSkills": "required_skills", "desirableSkills": "desirable_skills",
    "acquirableSkills": "acquirable_skills", "unclearSkills": "unclear_skills",
    "locationDistribution": "location_distribution", "workMode": "work_mode",
    "contractType": "contract_type", "experienceMinYears": "experience_min_years",
    "experienceFlexible": "experience_flexible", "experienceLevelLabel": "experience_level_label",
    "targetStartDate": "target_start_date",
})
CONDITIONAL_FIELDS = ("tools", "languages", "contractType", "experienceMinYears", "education", "targetStartDate")


def _coerce_item_to_str(item: Any) -> str:
    if isinstance(item, str):
        return item.strip()
    if isinstance(item, dict):
        lang = item.get("language") or item.get("langue") or item.get("name") or item.get("label") or item.get("title")
        level = item.get("level") or item.get("niveau")
        if lang and level:
            return f"{str(lang).strip()} ({str(level).strip()})"
        if lang:
            return str(lang).strip()
        parts = [str(v).strip() for v in item.values() if v is not None and str(v).strip()]
        return " - ".join(parts)
    if item is None:
        return ""
    return str(item).strip()


def _as_str_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, (list, tuple, set)):
        return [_coerce_item_to_str(item) for item in value]
    single = _coerce_item_to_str(value)
    return [single] if single else []


def _dedupe(items: list[Any] | None) -> list[str]:
    result: list[str] = []
    seen: set[str] = set()
    for item in items or []:
        cleaned = _coerce_item_to_str(item)
        key = normalize_text(cleaned)
        if cleaned and key not in seen:
            result.append(cleaned)
            seen.add(key)
    return result


def _draft_data(draft: RecruitmentDraft) -> dict[str, Any]:
    return draft.model_dump(by_alias=True, exclude_none=False)


def merge_draft(
    current: RecruitmentDraft, patch: dict[str, Any] | RecruitmentDraft, mode: Literal["append", "replace"] = "append"
) -> RecruitmentDraft:
    """Merge only explicitly supplied values; preserve prior validated information."""
    updates = patch.to_dict() if isinstance(patch, RecruitmentDraft) else dict(patch)
    for snake, camel in (("required_skills", "requiredSkills"), ("desirable_skills", "desirableSkills"), ("acquirable_skills", "acquirableSkills"), ("unclear_skills", "unclearSkills"), ("conditional_answers", "conditionalAnswers"), ("location_distribution", "locationDistribution"), ("work_mode", "workMode"), ("contract_type", "contractType"), ("experience_min_years", "experienceMinYears"), ("experience_flexible", "experienceFlexible"), ("experience_level_label", "experienceLevelLabel"), ("target_start_date", "targetStartDate"), ("motif_detail", "motifDetail")):
        if snake in updates and camel not in updates:
            updates[camel] = updates.pop(snake)
    next_data = _draft_data(current)
    scalar_keys = ("motif", "motifDetail", "title", "headcount", "department", "experienceMinYears", "experienceFlexible", "experienceLevelLabel", "education", "workMode", "contractType", "targetStartDate", "notes")
    for key in scalar_keys:
        if key in updates and (updates[key] is not None or mode == "replace"):
            next_data[key] = updates[key]

    if "locationDistribution" in updates:
        patch_dist = updates["locationDistribution"]
        next_data["locationDistribution"] = None if patch_dist is None else (
            dict(patch_dist) if mode == "replace" else {**(current.location_distribution or {}), **patch_dist}
        )
    for key in ("missions", "tools", "languages", "locations"):
        if key in updates:
            incoming = _as_str_list(updates[key])
            next_data[key] = _dedupe(incoming if mode == "replace" else [*getattr(current, FIELD_TO_ATTR[key]), *incoming])

    if "conditionalAnswers" in updates:
        prior = current.conditional_answers.explicit_dict()
        next_data["conditionalAnswers"] = dict(updates["conditionalAnswers"] or {}) if mode == "replace" else {**prior, **(updates["conditionalAnswers"] or {})}

    bucket_keys = ("requiredSkills", "desirableSkills", "acquirableSkills")
    old_buckets = {
        "requiredSkills": current.required_skills,
        "desirableSkills": current.desirable_skills,
        "acquirableSkills": current.acquirable_skills,
    }
    buckets: dict[str, list[str]] = {}
    for key in bucket_keys:
        incoming = _as_str_list(updates.get(key))
        values = incoming if mode == "replace" and key in updates else [*old_buckets[key], *incoming]
        buckets[key] = _dedupe(values)
    for destination in bucket_keys:
        explicit = {normalize_text(value) for value in _as_str_list(updates.get(destination))}
        if not explicit:
            continue
        for other in bucket_keys:
            if other == destination:
                continue
            also_explicit = {normalize_text(value) for value in _as_str_list(updates.get(other))}
            buckets[other] = [value for value in buckets[other] if normalize_text(value) not in explicit or normalize_text(value) in also_explicit]
    resolved = {normalize_text(value) for key in bucket_keys for value in buckets[key]}
    incoming_unclear = _as_str_list(updates.get("unclearSkills"))
    unclear_values = incoming_unclear if mode == "replace" and "unclearSkills" in updates else [*current.unclear_skills, *incoming_unclear]
    buckets["unclearSkills"] = [value for value in _dedupe(unclear_values) if normalize_text(value) not in resolved]
    next_data.update(buckets)

    # Supplying an explicit value resolves its previous no-preference answer.
    answers = dict(next_data.get("conditionalAnswers") or {})
    for key in CONDITIONAL_FIELDS:
        if key in updates and updates[key] is not None:
            answers.pop(key, None)
    next_data["conditionalAnswers"] = answers
    return RecruitmentDraft.model_validate(next_data)


def _is_present(draft: RecruitmentDraft, key: str) -> bool:
    value = getattr(draft, FIELD_TO_ATTR[key], None)
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, list):
        return bool(value)
    if isinstance(value, dict):
        return bool(value)
    return True


def get_missing_required_fields(draft: RecruitmentDraft) -> list[str]:
    missing: list[str] = []
    for key in REQUIRED_FIELD_KEYS:
        if key == "headcount":
            if not isinstance(draft.headcount, int) or isinstance(draft.headcount, bool) or draft.headcount < 1:
                missing.append(key)
        elif not _is_present(draft, key):
            missing.append(key)
    return missing


def get_missing_conditional_fields(draft: RecruitmentDraft) -> list[str]:
    missing: list[str] = []
    for spec in get_active_conditional_fields(draft):
        if spec.key == "unclearSkills":
            if draft.unclear_skills:
                missing.append(spec.key)
            continue
        answers = draft.conditional_answers.explicit_dict()
        if not _is_present(draft, spec.key) and spec.key not in answers:
            missing.append(spec.key)
    return missing


def validate_completeness(draft: RecruitmentDraft) -> CompletenessValidationResult:
    missing_required = get_missing_required_fields(draft)
    missing_conditional = get_missing_conditional_fields(draft)
    return CompletenessValidationResult(
        passed=not missing_required and not missing_conditional,
        missingRequiredFields=missing_required,
        missingConditionalFields=missing_conditional,
    )


def detect_ambiguities(draft: RecruitmentDraft) -> list[AmbiguityIssue]:
    issues: list[AmbiguityIssue] = []

    def add(field: str, term: str, reason: str, question: str) -> None:
        issues.append(AmbiguityIssue(field=field, term=term, reason=reason, suggestedQuestion=question))

    if draft.title and (len(draft.title.strip()) < 3 or VAGUE_TITLE_PATTERN.search(draft.title)):
        add("title", draft.title, "Intitulé de poste trop vague pour rédiger une offre claire et évaluer les candidats.", "Vous mentionnez un profil assez large. Pouvez-vous préciser l’intitulé exact du poste et son domaine principal (ex. développeur backend Node.js, chargé de clientèle B2B) ?")
    if draft.department and is_vague_department(draft.department):
        add("department", draft.department, "Nom de département trop générique pour rattacher correctement la demande.", "Pouvez-vous indiquer le nom exact du département ou service concerné (ex. Commercial, Ingénierie, Finance) ?")
    if requires_motif_detail_field(draft) and draft.motif_detail and is_vague_motif_detail(draft.motif_detail):
        add("motifDetail", draft.motif_detail, "La justification ne décrit pas le contexte métier qui rend ce recrutement nécessaire.", "Quel projet, quelle activité ou quel contexte concret justifie ce recrutement ?")
    vague_mission = next((mission for mission in draft.missions if not has_precise_missions([mission])), None)
    if vague_mission:
        add("missions", vague_mission, "La mission ne nomme pas une activité concrète et son objet ou domaine de travail.", "Quelle action réalisera la personne et sur quel produit, service ou processus ?")
    for field, skills, label in (("requiredSkills", draft.required_skills, "indispensable"), ("desirableSkills", draft.desirable_skills, "souhaitable"), ("acquirableSkills", draft.acquirable_skills, "acquérable")):
        vague = next((skill for skill in skills if len(skill.strip()) < 2 or VAGUE_SKILL_PATTERN.search(skill)), None)
        if vague:
            add(field, vague, f"Compétence {label} trop vague pour établir un critère exploitable.", f"Pouvez-vous préciser le savoir-faire concret attendu pour la compétence {label} (ex. Node.js, SQL, négociation B2B) ?")
    vague_location = next((location for location in draft.locations if is_vague_location(location)), None)
    if vague_location:
        add("locations", vague_location, "Localisation trop large ou indéterminée pour publier l’offre et organiser les entretiens.", "Pouvez-vous préciser la ou les villes/sites exacts du poste ?")
    vague_tool = next((tool for tool in draft.tools if is_vague_tool(tool)), None)
    if vague_tool:
        add("tools", vague_tool, "Liste d’outils trop générique pour évaluer les compétences opérationnelles.", "Quels outils ou technologies précis devront être maîtrisés concrètement (ex. Node.js, PostgreSQL, Power BI, Salesforce) ?")
    vague_language = next((language for language in draft.languages if not has_precise_language_expectation(language)), None)
    if vague_language:
        add("languages", vague_language, "Le niveau ou l’usage professionnel de la langue n’est pas précisé.", "Dans quelles situations la langue sera-t-elle utilisée et quel niveau est nécessaire ?")
    if draft.target_start_date and is_vague_start_date(draft.target_start_date):
        add("targetStartDate", draft.target_start_date, "La date cible ne permet pas de planifier le recrutement.", "Quelle date ou période précise visez-vous, ou confirmez-vous qu’aucune échéance n’est fixée ?")
    if draft.education and VAGUE_EDUCATION_PATTERN.fullmatch(draft.education.strip()):
        add("education", draft.education, "La qualification indiquée ne nomme pas un diplôme, une formation ou une certification.", "Quelle qualification précise est exigée, ou confirmez-vous qu’aucun diplôme spécifique n’est requis ?")
    if draft.contract_type and VAGUE_CONTRACT_TYPE_PATTERN.fullmatch(draft.contract_type.strip()):
        add("contractType", draft.contract_type, "Le type de contrat doit être nommé ou enregistré comme sans préférence.", "Quel type de contrat envisagez-vous, ou confirmez-vous explicitement ne pas avoir de préférence ?")
    if draft.experience_level_label and VAGUE_EXPERIENCE_LEVEL_PATTERN.fullmatch(draft.experience_level_label.strip()):
        add("experienceLevelLabel", draft.experience_level_label, "Le niveau d’expérience est formulé sans niveau ou critère identifiable.", "Quel niveau d’autonomie ou de séniorité recherchez-vous (junior, confirmé, senior) ?")
    if draft.unclear_skills:
        values = ", ".join(draft.unclear_skills)
        add("unclearSkills", values, "Chaque compétence citée doit être classée comme indispensable, souhaitable ou acquérable après le recrutement.", f"Pour chaque compétence mentionnée ({values}), indiquez si elle est indispensable dès l’arrivée, souhaitable, ou peut être acquise après le recrutement.")
    return issues


def detect_inconsistencies(draft: RecruitmentDraft) -> list[InconsistencyIssue]:
    issues: list[InconsistencyIssue] = []

    def add(code: str, fields: list[str], message: str, question: str) -> None:
        issues.append(InconsistencyIssue(code=code, fields=fields, message=message, severity="blocking", suggestedQuestion=question))

    seen: dict[str, str] = {}
    for field, skills in (("requiredSkills", draft.required_skills), ("desirableSkills", draft.desirable_skills), ("acquirableSkills", draft.acquirable_skills)):
        for skill in skills:
            normalized = normalize_text(skill)
            if normalized in seen:
                previous = seen[normalized]
                same = previous == field
                add("SKILL_CLASSIFICATION_CONFLICT", [previous, field], f"La compétence « {skill} » est répétée dans la catégorie {field}." if same else f"La compétence « {skill} » apparaît dans plusieurs catégories ({previous}, {field}).", f"La compétence « {skill} » apparaît plusieurs fois dans la catégorie {field}. Faut-il supprimer le doublon ?" if same else "La compétence est classée dans plusieurs catégories. Est-elle indispensable, souhaitable ou acquérable après le recrutement ?")
            else:
                seen[normalized] = field
    values = {
        "tools": bool(draft.tools), "languages": bool(draft.languages), "contractType": bool((draft.contract_type or "").strip()),
        "experienceMinYears": draft.experience_min_years is not None, "education": bool((draft.education or "").strip()),
        "targetStartDate": bool((draft.target_start_date or "").strip()),
    }
    answers = draft.conditional_answers.explicit_dict()
    for field, has_value in values.items():
        if has_value and field in answers:
            add("CONDITIONAL_ANSWER_CONFLICT", [field, "conditionalAnswers"], f"Le champ {field} contient une valeur et une réponse explicite d’absence de préférence/non-pertinence.", "Vous avez renseigné ce champ et indiqué qu’il n’y avait pas de préférence ou qu’il ne s’appliquait pas. Quelle information faut-il conserver ?")
    if draft.headcount is not None and len(draft.locations) > draft.headcount:
        add("HEADCOUNT_LOCATIONS_MISMATCH", ["headcount", "locations"], f"{draft.headcount} poste(s) demandé(s) mais {len(draft.locations)} lieux différents listés ({', '.join(draft.locations)}).", f"Vous demandez {draft.headcount} poste(s) mais citez {len(draft.locations)} lieux ({', '.join(draft.locations)}). S’agit-il de choix alternatifs ou faut-il ajuster le nombre de postes/lieux ?")
    if draft.location_distribution:
        valid, reason = check_location_distribution_consistency(draft)
        if not valid:
            add("LOCATION_DISTRIBUTION_SUM_MISMATCH", ["locationDistribution", "headcount"], reason or "Répartition par lieu incohérente.", f"{reason} Pouvez-vous confirmer la répartition exacte des {draft.headcount or '?'} postes par lieu ?")
    if draft.work_mode and draft.notes:
        conflict = get_work_mode_notes_conflict(draft.work_mode, draft.notes)
        if conflict:
            add("WORK_MODE_CONFLICT", ["workMode", "notes"], conflict, "Les notes décrivent un mode de travail incompatible avec le mode indiqué. Quel mode faut-il retenir pour la fiche DRH ?")
    if draft.work_mode in {"onsite", "hybrid"} and any(re.search(r"\b(remote|t[eé]l[eé]travail|distanciel)\b", location, re.IGNORECASE) for location in draft.locations):
        add("REMOTE_LOCATION_MISMATCH", ["workMode", "locations"], 'Un poste présentiel ou hybride nécessite une ville/site physique et non uniquement "télétravail".', f'Le poste est en mode "{draft.work_mode}" mais la localisation mentionne télétravail. Sur quelle ville ou site physique le poste est-il rattaché ?')
    return issues


def validate_quality(draft: RecruitmentDraft) -> QualityValidationResult:
    ambiguities = detect_ambiguities(draft)
    inconsistencies = detect_inconsistencies(draft)
    by_field = {issue.field: issue for issue in ambiguities}
    contradictory: dict[str, InconsistencyIssue] = {}
    for issue in inconsistencies:
        if issue.severity == "blocking":
            for field in issue.fields:
                contradictory.setdefault(field, issue)
    evaluations: list[dict[str, Any]] = []
    for spec in COMPLETENESS_GRID:
        active = spec.tier == "required" or (spec.tier == "conditional" and bool(spec.applies_when and spec.applies_when(draft)))
        if spec.key in contradictory:
            evaluations.append({"field": spec.key, "tier": spec.tier, "status": "CONTRADICTORY", "reason": contradictory[spec.key].message})
            continue
        if spec.key == "unclearSkills" and draft.unclear_skills:
            evaluations.append({"field": spec.key, "tier": spec.tier, "status": "VAGUE", "reason": "Compétences non classées comme indispensables, souhaitables ou acquérables."})
            continue
        if not _is_present(draft, spec.key):
            decision = draft.conditional_answers.explicit_dict().get(spec.key)
            if decision:
                evaluations.append({"field": spec.key, "tier": spec.tier, "status": "NO_PREFERENCE" if decision == "no_preference" else "NOT_APPLICABLE", "reason": "Réponse conditionnelle explicitement enregistrée par le manager."})
            elif spec.tier == "conditional" and not active:
                evaluations.append({"field": spec.key, "tier": spec.tier, "status": "NOT_APPLICABLE", "reason": "La condition métier qui active ce champ n’est pas présente dans la demande."})
            else:
                evaluations.append({"field": spec.key, "tier": spec.tier, "status": "ABSENT", **({"reason": spec.why_needed} if active else {})})
        elif spec.key in by_field:
            evaluations.append({"field": spec.key, "tier": spec.tier, "status": "VAGUE", "reason": by_field[spec.key].reason})
        else:
            evaluations.append({"field": spec.key, "tier": spec.tier, "status": "PRECISE"})
    return QualityValidationResult(passed=not ambiguities and not any(i.severity == "blocking" for i in inconsistencies) and not draft.unclear_skills, ambiguities=ambiguities, inconsistencies=inconsistencies, fieldEvaluations=evaluations)


def validate_draft(draft: RecruitmentDraft | dict[str, Any]) -> ValidationReport:
    if isinstance(draft, dict):
        draft = RecruitmentDraft.model_validate(draft)
    completeness = validate_completeness(draft)
    quality = validate_quality(draft)
    blocking = [item for item in quality.inconsistencies if item.severity == "blocking"]
    next_field: str | None = None
    next_reason: str | None = None
    if blocking:
        next_field = blocking[0].fields[0] if blocking[0].fields else "inconsistency"
        next_reason = blocking[0].message
    elif completeness.missing_required_fields:
        next_field = completeness.missing_required_fields[0]
        next_reason = get_field_spec(next_field).why_needed if get_field_spec(next_field) else None
    elif completeness.missing_conditional_fields:
        next_field = completeness.missing_conditional_fields[0]
        next_reason = get_field_spec(next_field).why_needed if get_field_spec(next_field) else None
    elif quality.ambiguities:
        next_field = quality.ambiguities[0].field
        next_reason = quality.ambiguities[0].reason
    return ValidationReport(
        isComplete=completeness.passed and quality.passed,
        missingFields=completeness.missing_required_fields,
        missingConditionalFields=completeness.missing_conditional_fields,
        ambiguities=quality.ambiguities,
        inconsistencies=quality.inconsistencies,
        blockingIssuesCount=len(completeness.missing_required_fields) + len(completeness.missing_conditional_fields) + len(blocking) + len(quality.ambiguities),
        hasUnclearSkills=bool(draft.unclear_skills),
        nextPriorityField=next_field,
        nextQuestionReason=next_reason,
        level1Completeness=completeness,
        level2Quality=quality,
    )


def build_deterministic_question(validation: ValidationReport, draft: RecruitmentDraft) -> str:
    issue = next((item for item in validation.inconsistencies if item.severity == "blocking"), None)
    if issue:
        return issue.suggested_question
    missing = set(validation.missing_fields)
    if validation.next_priority_field == "title" and "missions" in missing:
        return (
            "Pouvez-vous préciser l’intitulé exact du poste et ses 2 ou 3 missions principales ? "
            "(Ces deux éléments structurent la fiche de poste pour la DRH.)"
        )
    if validation.next_priority_field == "locations" and "workMode" in missing:
        return (
            "Dans quelle(s) ville(s) et selon quel mode de travail (présentiel, hybride ou télétravail) "
            "ce poste sera-t-il basé ? (Indispensable pour préparer l’annonce.)"
        )
    for key in [*validation.missing_fields, *validation.missing_conditional_fields]:
        spec = get_field_spec(key)
        if spec:
            return f"{spec.question_when_missing(draft)} ({spec.why_needed})"
    if validation.ambiguities:
        issue = validation.ambiguities[0]
        return f"{issue.suggested_question} ({issue.reason})"
    return format_review_summary(draft, validation)


MOTIF_LABELS = {"depart": "Départ d’un collaborateur", "creation": "Création de poste", "hausse_activite": "Augmentation de l’activité"}


def format_review_summary(draft: RecruitmentDraft, validation: ValidationReport | None = None) -> str:
    dist = " (" + ", ".join(f"{loc}: {count}" for loc, count in (draft.location_distribution or {}).items()) + ")" if draft.location_distribution else ""
    lines = [
        "Voici le récapitulatif de votre fiche de recrutement avant transmission à la DRH :", "",
        f"- **Poste** : {draft.title or 'Non précisé'} ({draft.headcount or '?'} poste{'s' if (draft.headcount or 1) > 1 else ''})",
        f"- **Département** : {draft.department or 'Non précisé'}",
        f"- **Motif** : {MOTIF_LABELS.get(draft.motif, 'Non précisé')}{' — ' + draft.motif_detail if draft.motif_detail else ''}",
        f"- **Localisation / Mode** : {', '.join(draft.locations) or 'Non précisée'}{dist} | {draft.work_mode or 'Non précisé'}",
        f"- **Missions principales** : {' ; '.join(draft.missions) if draft.missions else 'Non précisées'}",
        f"- **Compétences indispensables dès l’arrivée** : {', '.join(draft.required_skills) if draft.required_skills else 'Non précisées'}",
        f"- **Compétences souhaitables** : {', '.join(draft.desirable_skills) if draft.desirable_skills else 'Aucune précisée'}",
        f"- **Compétences pouvant être acquises après le recrutement** : {', '.join(draft.acquirable_skills) if draft.acquirable_skills else 'Aucune précisée'}",
    ]
    profile: list[str] = []
    if draft.experience_min_years is not None:
        profile.append(f"{draft.experience_min_years} an(s) min.{ ' (souplesse possible)' if draft.experience_flexible else ''}")
    if draft.experience_level_label:
        profile.append(draft.experience_level_label)
    if draft.education:
        profile.append(f"Formation : {draft.education}")
    if draft.tools:
        profile.append("Outils : " + ", ".join(draft.tools))
    if draft.languages:
        profile.append("Langues : " + ", ".join(draft.languages))
    if profile:
        lines.append("- **Profil recherché** : " + " | ".join(profile))
    extras = []
    if draft.contract_type:
        extras.append("Contrat : " + draft.contract_type)
    if draft.target_start_date:
        extras.append("Prise de poste : " + draft.target_start_date)
    if extras:
        lines.append("- **Modalités** : " + " | ".join(extras))
    if draft.notes:
        lines.append("- **Notes complémentaires** : " + draft.notes)
    labels = {"tools": "Outils spécifiques", "languages": "Langues supplémentaires", "contractType": "Type de contrat", "experienceMinYears": "Expérience minimale", "education": "Diplôme ou certification", "targetStartDate": "Échéance de prise de poste"}
    for key, decision in draft.conditional_answers.explicit_dict().items():
        lines.append(f"- **{labels[key]}** : {'Aucune préférence exprimée' if decision == 'no_preference' else 'Non applicable'}")
    warnings = [issue.message for issue in (validation.inconsistencies if validation else []) if issue.severity == "warning"]
    if warnings:
        lines.extend(["", "Point d’attention : " + " ".join(warnings)])
    lines.extend(["", "Souhaitez-vous modifier un élément, ou **confirmez-vous explicitement cette fiche** pour sa transmission à la DRH ? (La DRH restera chargée de l’examiner et d’autoriser ou refuser le lancement.)"])
    return "\n".join(lines)


def build_final_recruitment_sheet(
    *, request_id: str, version: int, created_at: str, confirmed_at: str, created_by: str,
    draft: RecruitmentDraft, clarifications_log: list[ClarificationEntry]
) -> FinalRecruitmentSheet:
    validation = validate_draft(draft)
    if not validation.is_complete:
        raise ValueError(
            f"Cannot finalize incomplete or inconsistent recruitment sheet. Missing required: [{', '.join(validation.missing_fields)}], missing conditional: [{', '.join(validation.missing_conditional_fields)}], ambiguities: {len(validation.ambiguities)}, blocking inconsistencies: {sum(i.severity == 'blocking' for i in validation.inconsistencies)}."
        )
    sheet = {
        "requestId": request_id, "version": version, "status": "ready_for_drh", "createdAt": created_at,
        "confirmedAt": confirmed_at, "createdBy": created_by,
        "context": {"motif": draft.motif, "motifDetail": draft.motif_detail, "department": draft.department, "targetStartDate": draft.target_start_date},
        "position": {"title": draft.title, "headcount": draft.headcount, "locations": draft.locations, "locationDistribution": draft.location_distribution if requires_location_distribution_field(draft) or draft.location_distribution else None, "workMode": draft.work_mode, "contractType": draft.contract_type},
        "missions": draft.missions,
        "skills": {"required": draft.required_skills, "desirable": draft.desirable_skills, "acquirable": draft.acquirable_skills},
        "profile": {"experienceMinYears": draft.experience_min_years, "experienceFlexible": draft.experience_flexible, "experienceLevelLabel": draft.experience_level_label, "education": draft.education, "tools": draft.tools, "languages": draft.languages},
        "additionalInfo": {"notes": draft.notes}, "conditionalAnswers": draft.conditional_answers.explicit_dict(),
        "clarificationsLog": [item.model_dump(mode="json", by_alias=True) for item in clarifications_log],
    }
    return FinalRecruitmentSheet.model_validate(sheet)

