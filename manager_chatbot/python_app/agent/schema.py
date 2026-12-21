"""Pydantic schemas and deterministic final-sheet rules."""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from .models import (
    FinalRecruitmentSheet,
    RecruitmentDraft,
)

VAGUE_TITLE_PATTERN = re.compile(
    r"\b(polyvalent|multi-?t[aâ]ches|couteau suisse|touche[- ]?à[- ]?tout|profil tech|profil commercial|renfort|quelqu'un)\b|^\s*(?:d[eé]velopp(?:eur|euse)s?|developpers?)\s*$",
    re.IGNORECASE,
)
VAGUE_MISSION_PATTERN = re.compile(
    r"(?<!\w)(?:g[eé]rer le projet(?!\s+(?:de|d['’]|pour|sur|concernant)\s+[\w\d])|faire du d[eé]veloppement|aider l'?[eé]quipe|s'occuper des clients|t[aâ]ches diverses|diverses missions|support g[eé]n[eé]ral|un peu de tout)(?!\w)",
    re.IGNORECASE,
)
VAGUE_MOTIF_DETAIL_PATTERN = re.compile(
    r"^(?:besoin de renfort|pour renforcer l'?[eé]quipe|parce qu'on en a besoin|besoin urgent|motif personnel|raison inconnue|[aà]\s+voir|non pr[eé]cis[eé])\.?$",
    re.IGNORECASE,
)
VAGUE_START_DATE_PATTERN = re.compile(r"^(?:bient[oô]t|rapidement|au plus vite|d[eè]s que possible|asap|urgent(?:e)?)\.?$", re.IGNORECASE)
VAGUE_EDUCATION_PATTERN = re.compile(r"^(?:formation|dipl[oô]me|formation classique|bonne formation|peu importe|n'importe|non pr[eé]cis[eé])\.?$", re.IGNORECASE)
VAGUE_CONTRACT_TYPE_PATTERN = re.compile(r"^(?:flexible|[aà]\s+voir|[aà]\s+d[eé]finir|n'importe|aucune id[eé]e|pas encore d[eé]cid[eé])\.?$", re.IGNORECASE)
VAGUE_EXPERIENCE_LEVEL_PATTERN = re.compile(r"^(?:exp[eé]riment[eé]|bon profil|niveau d'exp[eé]rience)\.?$", re.IGNORECASE)
VAGUE_SKILL_PATTERN = re.compile(
    r"(?<![\w\d])(?:polyvalent|dynamique|motiv[eé]|autonome(?!\s+sur\s+[\w\d+#.-]+)|s[eé]rieux|bon relationnel|esprit d'?[eé]quipe|bon niveau informatique|ma[iî]trise de l'?informatique|outils bureautiques?|tech)(?![\w\d])",
    re.IGNORECASE,
)
VAGUE_DEPARTMENT_PATTERN = re.compile(
    r"^(l'?entreprise|entreprise|interne|(?:mon|notre)\s+(?:[eé]quipe|d[eé]partement|service)(?:\s+[\w\d]+)?|ici|tous|tout|soci[eé]t[eé])$",
    re.IGNORECASE,
)
VAGUE_LOCATION_PATTERN = re.compile(
    r"^(?:alg[eé]rie|france|europe|r[eé]gion|(?:dans\s+le\s+)?(?:ouest|est|nord|sud)(?:\s+(?:du pays|de l'?alg[eé]rie|de france))?|à voir|indiff[eé]rent|n'?importe)$",
    re.IGNORECASE,
)
VAGUE_TOOL_PATTERN = re.compile(r"\b(outils? standards?|logiciels? de base|outils? classiques?|bureautique)\b", re.IGNORECASE)
TECHNICAL_ROLE_PATTERN = re.compile(
    r"(?<![\w\d])(?:d[eé]velopp(?:eur|euse|er)s?|developpers?|ing[eé]nieur(?:es|e|s)?|data|analyst(?:e|es|s)?|bi|devops|cloud|sysadmin|s[eé]curit[eé]|qa|test(?:eur|euse)s?|architecte(?:s)?|crm|technicien(?:ne)?s?\s+informatique|fullstack|backend|frontend)(?![\w\d])",
    re.IGNORECASE,
)
EDUCATION_REQUIRED_PATTERN = re.compile(
    r"(?<![\w\d])(?:dipl[oô]me requis|formation obligatoire|certification obligatoire|licence exig[eé]e|master exig[eé])(?![\w\d])",
    re.IGNORECASE,
)
LANGUAGE_EXPECTATION_PATTERN = re.compile(
    r"(?<![\w\d])(?:courant(?:e)?|professionnel(?:le)?|op[eé]rationnel(?:le)?|notions?|lecture|oral|[eé]crit|appels?|r[eé]unions?|client(?:s|e)?|n[eé]gociation|a1|a2|b1|b2|c1|c2)(?![\w\d])",
    re.IGNORECASE,
)
CLIENT_OR_INTL_ROLE_PATTERN = re.compile(
    r"\b(commercial|charg[eé] de client[eè]le|business developer|account manager|support client|service client|relation client|international|export|accueil|r[eé]ceptionniste|chef de projet client)\b",
    re.IGNORECASE,
)
CONTRACT_IMPLIED_PATTERN = re.compile(r"\b(stage|stagiaire|alternance|alternant|apprentissage|freelance|int[eé]rim|mission courte|cdd)\b", re.IGNORECASE)
DATE_PRESSURE_PATTERN = re.compile(r"\b(avant le|au plus tard|d[eè]s le|pour le|d[eè]s que possible|au prochain trimestre|date limite|urgence|urgent)\b", re.IGNORECASE)
MISSION_ACTION_PATTERN = re.compile(
    r"(?<![\w\d])(?:concevoir|d[eé]velopper|maintenir|analyser|piloter|r[eé]diger|n[eé]gocier|traiter|assurer|conduire|g[eé]rer|organiser|d[eé]ployer|corriger|optimiser|conseiller|planifier|produire|former|suivre|tester|automatiser|administrer|accompagner|cr[eé]er|[eé]crire|[eé]tablir|pr[eé]parer|r[eé]aliser|contr[oô]ler|v[eé]rifier|int[eé]grer|impl[eé]menter|participer|contribuer|collaborer|encadrer|superviser|recruter|accueillir|r[eé]soudre|vendre|mettre en place)(?![\w\d])",
    re.IGNORECASE,
)
MISSION_STOP_WORDS = {"a", "au", "aux", "avec", "de", "des", "du", "en", "et", "la", "le", "les", "pour", "un", "une"}


def normalize_text(value: str) -> str:
    normalized = unicodedata.normalize("NFD", value.strip().lower())
    return "".join(char for char in normalized if unicodedata.category(char) != "Mn")


def has_precise_language_expectation(value: str) -> bool:
    return bool(LANGUAGE_EXPECTATION_PATTERN.search(value.strip()))


def has_concrete_mission(value: str) -> bool:
    value = value.strip()
    if not value or VAGUE_MISSION_PATTERN.search(value):
        return False
    match = MISSION_ACTION_PATTERN.search(value)
    if not match:
        return False
    tail = value[match.end():]
    words = re.findall(r"[\w\d][\w\d+#.-]*", tail, re.UNICODE)
    return any(normalize_text(word) not in MISSION_STOP_WORDS for word in words)


def get_location_distribution_issues(
    locations: list[str] | tuple[str, ...], distribution: dict[str, int], headcount: int | None = None
) -> list[str]:
    issues: list[str] = []
    total = sum(distribution.values())
    if headcount is not None and total != headcount:
        issues.append(f"La somme de la répartition par lieu ({total}) ne correspond pas au nombre total de postes ({headcount}).")
    normalized_locations = {normalize_text(location) for location in locations}
    first_key: dict[str, str] = {}
    for location in distribution:
        normalized = normalize_text(location)
        if normalized in first_key:
            issues.append(f"Les clés « {first_key[normalized]} » et « {location} » de la répartition désignent le même lieu.")
        else:
            first_key[normalized] = location
    unknown = [location for location in distribution if normalize_text(location) not in normalized_locations]
    if unknown:
        issues.append(f"Lieu(x) dans la répartition absent(s) de la liste des lieux : {', '.join(dict.fromkeys(unknown))}.")
    missing = [location for location in locations if normalize_text(location) not in first_key]
    if missing:
        issues.append(f"Lieu(x) sans répartition : {', '.join(dict.fromkeys(missing))}.")
    return issues


def get_work_mode_notes_conflict(work_mode: str, notes: str) -> str | None:
    normalized = normalize_text(notes)
    onsite = bool(re.search(r"\b(100\s*%?\s*presentiel|sur site uniquement)\b", normalized))
    remote = bool(re.search(r"\b(full\s*remote|100\s*%?\s*teletravail|teletravail complet|distanciel total)\b", normalized))
    if (work_mode == "remote" and onsite) or (work_mode == "onsite" and remote) or (work_mode == "hybrid" and (onsite or remote)):
        return f"Le mode de travail « {work_mode} » est incompatible avec les notes : {notes}."
    return None


def conditional_field_requirements(sheet: FinalRecruitmentSheet) -> list[str]:
    """Return deterministic Zod-equivalent final-sheet errors."""
    errors: list[str] = []
    answers = sheet.conditional_answers
    if VAGUE_TITLE_PATTERN.search(sheet.position.title):
        errors.append("Job title is too vague for DRH transmission.")
    if VAGUE_DEPARTMENT_PATTERN.fullmatch(sheet.context.department.strip()):
        errors.append("Department name is too vague.")
    if any(VAGUE_LOCATION_PATTERN.fullmatch(location.strip()) for location in sheet.position.locations):
        errors.append("Location is too vague for DRH transmission.")
    if any(not has_concrete_mission(mission) for mission in sheet.missions):
        errors.append("Each mission must name a concrete activity and its object or work area.")
    all_skills = [*sheet.skills.required, *sheet.skills.desirable, *sheet.skills.acquirable]
    if any(VAGUE_SKILL_PATTERN.search(skill) for skill in all_skills):
        errors.append("Skill is too vague to use as a recruitment criterion.")
    if any(VAGUE_TOOL_PATTERN.search(tool) for tool in sheet.profile.tools):
        errors.append("Tool name is too vague for DRH transmission.")
    if any(not has_precise_language_expectation(language) for language in sheet.profile.languages):
        errors.append("Language level or practical use is required.")
    if sheet.context.motif in {"creation", "hausse_activite"} or (sheet.context.motif == "depart" and sheet.position.headcount > 1):
        if not sheet.context.motif_detail or VAGUE_MOTIF_DETAIL_PATTERN.fullmatch(sheet.context.motif_detail.strip()):
            errors.append("A concrete justification is required for this recruitment motive.")

    buckets = (("required", sheet.skills.required), ("desirable", sheet.skills.desirable), ("acquirable", sheet.skills.acquirable))
    seen: dict[str, str] = {}
    duplicate_messages: list[str] = []
    for bucket, skills in buckets:
        for skill in skills:
            normalized = normalize_text(skill)
            if normalized in seen:
                previous = seen[normalized]
                duplicate_messages.append(
                    f"{skill} appears more than once in the {bucket} category"
                    if previous == bucket
                    else f"{skill} appears in multiple categories ({previous}/{bucket})"
                )
            else:
                seen[normalized] = bucket
    if duplicate_messages:
        errors.append("Skill classification conflict: " + "; ".join(duplicate_messages) + ".")

    values = {
        "tools": bool(sheet.profile.tools),
        "languages": bool(sheet.profile.languages),
        "contractType": bool((sheet.position.contract_type or "").strip()),
        "experienceMinYears": sheet.profile.experience_min_years is not None,
        "education": bool((sheet.profile.education or "").strip()),
        "targetStartDate": bool((sheet.context.target_start_date or "").strip()),
    }
    for field, decision in answers.explicit_dict().items():
        if values[field]:
            errors.append(f"{field} cannot have both a value and an explicit {decision} decision.")
    answered = answers.explicit_dict()

    hay = " ".join([sheet.position.title, *sheet.missions, sheet.context.department])
    conditions = (
        ("tools", bool(TECHNICAL_ROLE_PATTERN.search(hay)), values["tools"], "Specify the tools for this role or explicitly record that no specific tool is required."),
        ("languages", bool(CLIENT_OR_INTL_ROLE_PATTERN.search(hay)), values["languages"], "Specify the required languages or explicitly record that no additional language is required."),
        ("education", bool(EDUCATION_REQUIRED_PATTERN.search(" ".join([sheet.position.title, *sheet.missions]))), values["education"], "Specify the required qualification or explicitly record that no specific diploma is required."),
        ("contractType", bool(CONTRACT_IMPLIED_PATTERN.search(sheet.position.title + " " + (sheet.additional_info.notes or ""))), values["contractType"], "Specify the contract type or explicitly record no preference."),
        ("targetStartDate", bool(DATE_PRESSURE_PATTERN.search(sheet.additional_info.notes or "")), values["targetStartDate"], "Specify the target date/period or explicitly record that there is no fixed deadline."),
    )
    for field, applies, has_value, message in conditions:
        if applies and not has_value and field not in answered:
            errors.append(message)

    if sheet.profile.experience_min_years is not None and sheet.profile.experience_flexible is None and "experienceMinYears" not in answered:
        errors.append("Clarify whether the stated experience threshold is strict or flexible.")
    if sheet.profile.education and VAGUE_EDUCATION_PATTERN.fullmatch(sheet.profile.education.strip()):
        errors.append("Name the qualification or explicitly record that no specific diploma is required.")
    if sheet.profile.experience_level_label and VAGUE_EXPERIENCE_LEVEL_PATTERN.fullmatch(sheet.profile.experience_level_label.strip()):
        errors.append("Use a recognizable seniority level or a concrete experience criterion.")
    if sheet.position.contract_type and VAGUE_CONTRACT_TYPE_PATTERN.fullmatch(sheet.position.contract_type.strip()):
        errors.append("Use a concrete contract type or the explicit no_preference conditional answer.")
    if sheet.context.target_start_date and VAGUE_START_DATE_PATTERN.fullmatch(sheet.context.target_start_date.strip()):
        errors.append("The target start date or period is too vague to plan the recruitment.")
    if sheet.position.locations and len(sheet.position.locations) > sheet.position.headcount:
        errors.append("More locations listed than requested headcount.")
    if sheet.position.headcount > 1 and len(sheet.position.locations) > 1 and not sheet.position.location_distribution:
        errors.append("locationDistribution is required for multi-site multi-headcount requests.")
    if sheet.position.location_distribution:
        errors.extend(get_location_distribution_issues(sheet.position.locations, sheet.position.location_distribution, sheet.position.headcount))
    if sheet.position.contract_type and re.search(r"\b(stage|alternance|apprentissage)\b", sheet.position.contract_type, re.IGNORECASE) and (sheet.profile.experience_min_years or 0) > 0 and sheet.profile.experience_flexible is False:
        errors.append("The fixed experience requirement may conflict with the stated learning contract; manager clarification is required.")
    if sheet.additional_info.notes:
        conflict = get_work_mode_notes_conflict(sheet.position.work_mode, sheet.additional_info.notes)
        if conflict:
            errors.append(conflict)
    return errors


def validate_final_recruitment_sheet(value: Any) -> FinalRecruitmentSheet:
    return FinalRecruitmentSheet.model_validate(value)

