"""Central DOXA completeness grid and conditional-field predicates."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Callable

from .models import RecruitmentDraft
from .schema import (
    EDUCATION_REQUIRED_PATTERN,
    TECHNICAL_ROLE_PATTERN,
    VAGUE_DEPARTMENT_PATTERN,
    VAGUE_LOCATION_PATTERN,
    VAGUE_MOTIF_DETAIL_PATTERN,
    VAGUE_START_DATE_PATTERN,
    VAGUE_TOOL_PATTERN,
    get_location_distribution_issues,
    has_concrete_mission,
)

FieldTier = str


@dataclass(frozen=True)
class FieldSpec:
    key: str
    label: str
    tier: FieldTier
    why_needed: str
    question_when_missing: Callable[[RecruitmentDraft], str]
    applies_when: Callable[[RecruitmentDraft], bool] | None = None


CLIENT_OR_INTL_ROLE_PATTERN = re.compile(
    r"\b(commercial|charg[eé] de client[eè]le|business developer|account manager|support client|service client|relation client|international|export|accueil|r[eé]ceptionniste|chef de projet client)\b",
    re.IGNORECASE,
)
CONTRACT_IMPLIED_PATTERN = re.compile(r"\b(stage|stagiaire|alternance|alternant|apprentissage|freelance|int[eé]rim|mission courte|cdd)\b", re.IGNORECASE)
DATE_PRESSURE_PATTERN = re.compile(r"\b(avant le|au plus tard|d[eè]s le|pour le|d[eè]s que possible|au prochain trimestre|date limite|urgence|urgent)\b", re.IGNORECASE)


def requires_tools_field(draft: RecruitmentDraft) -> bool:
    hay = " ".join([draft.title or "", *draft.missions, draft.department or ""])
    return bool(TECHNICAL_ROLE_PATTERN.search(hay))


def requires_languages_field(draft: RecruitmentDraft) -> bool:
    hay = " ".join([draft.title or "", *draft.missions, draft.department or ""])
    return bool(CLIENT_OR_INTL_ROLE_PATTERN.search(hay))


def requires_motif_detail_field(draft: RecruitmentDraft) -> bool:
    return bool(draft.motif == "creation" or draft.motif == "hausse_activite" or (draft.motif == "depart" and (draft.headcount or 0) > 1))


def requires_location_distribution_field(draft: RecruitmentDraft) -> bool:
    return (draft.headcount or 0) > 1 and len(draft.locations) > 1


def requires_contract_type_field(draft: RecruitmentDraft) -> bool:
    return bool(draft.contract_type) or bool(CONTRACT_IMPLIED_PATTERN.search(f"{draft.title or ''} {draft.notes or ''}"))


def requires_experience_flexibility_field(draft: RecruitmentDraft) -> bool:
    return draft.experience_min_years is not None


def requires_education_field(draft: RecruitmentDraft) -> bool:
    return bool(draft.education) or bool(EDUCATION_REQUIRED_PATTERN.search(" ".join([draft.title or "", *draft.missions])))


def requires_target_start_date_field(draft: RecruitmentDraft) -> bool:
    return bool(draft.target_start_date) or bool(DATE_PRESSURE_PATTERN.search(draft.notes or ""))


COMPLETENESS_GRID: list[FieldSpec] = [
    FieldSpec("motif", "Motif du recrutement", "required", "La DRH doit connaître la situation à l’origine de la demande.", lambda _: "Quel est le motif du recrutement : un départ, une création de poste ou une augmentation de l’activité ?"),
    FieldSpec("title", "Intitulé du poste", "required", "La DRH et le recruteur en ont besoin pour qualifier le besoin et rédiger l’offre.", lambda _: "Quel est l’intitulé précis du poste recherché (et sa spécialité principale si nécessaire) ?"),
    FieldSpec("headcount", "Nombre de postes", "required", "Cela permet de dimensionner le budget et la campagne de recrutement.", lambda _: "Combien de postes exactement souhaitez-vous pourvoir ?"),
    FieldSpec("department", "Département / service", "required", "La DRH doit rattacher la demande à la bonne structure.", lambda _: "Quel département ou service est concerné par ce recrutement ?"),
    FieldSpec("missions", "Missions principales", "required", "Des missions concrètes évitent les allers-retours DRH et servent à rédiger l’annonce.", lambda _: "Quelle activité concrète la personne réalisera-t-elle, et sur quel produit, service ou processus ?"),
    FieldSpec("requiredSkills", "Compétences indispensables", "required", "La DRH distingue ce qui doit être maîtrisé dès le premier jour de ce qui peut s’apprendre ensuite.", lambda d: (f"Pour chaque compétence citée ({', '.join(d.unclear_skills)}), indiquez si elle est indispensable dès l’arrivée, souhaitable, ou peut être acquise après le recrutement." if d.unclear_skills else "Quelles compétences techniques ou métier concrètes sont indispensables dès le premier jour ?")),
    FieldSpec("locations", "Localisation du poste", "required", "Le lieu de travail est indispensable pour publier l’offre et organiser les entretiens.", lambda d: "Confirmez-vous que le poste est 100 % en télétravail (sans ville de rattachement imposée)?" if d.work_mode == "remote" else "Dans quelle ville ou sur quel site le poste est-il basé ?"),
    FieldSpec("workMode", "Mode de travail", "required", "Les conditions d’exercice (présentiel, hybride, télétravail) doivent être claires dès l’annonce.", lambda _: "Quel mode de travail prévoyez-vous pour ce poste : sur site (présentiel), hybride ou télétravail complet ?"),
    FieldSpec("motifDetail", "Justification du motif", "conditional", "Une création de poste ou un départ multiple doit être brièvement justifié pour la validation DRH.", lambda d: "Pouvez-vous préciser brièvement la raison de cette création de poste (nouvelle activité, nouveau projet, réorganisation) ?" if d.motif == "creation" else f"Vous indiquez un départ pour {d.headcount} postes : s’agit-il de plusieurs départs à remplacer ou d’un remplacement combiné à une création de poste ?", requires_motif_detail_field),
    FieldSpec("locationDistribution", "Répartition par lieu", "conditional", "Lorsqu’il y a plusieurs postes et plusieurs sites, la DRH doit connaître l’effectif par site.", lambda d: f"Vous recrutez {d.headcount} postes sur plusieurs lieux ({', '.join(d.locations)}). Quelle est la répartition exacte du nombre de postes par lieu ?", requires_location_distribution_field),
    FieldSpec("unclearSkills", "Classification des compétences", "conditional", "Chaque compétence doit être classée comme indispensable, souhaitable ou acquérable après le recrutement.", lambda d: f"Pour chaque compétence citée ({', '.join(d.unclear_skills)}), indiquez si elle est indispensable dès l’arrivée, souhaitable, ou acquérable après le recrutement.", lambda d: bool(d.unclear_skills)),
    FieldSpec("tools", "Outils et technologies", "conditional", "Pour les postes techniques, data ou outillés, préciser les outils évite de présélectionner des profils non opérationnels.", lambda _: "Quels outils ou technologies précis sont nécessaires, ou confirmez-vous qu’aucun outil spécifique n’est requis ?", requires_tools_field),
    FieldSpec("languages", "Langues requises", "conditional", "Pour les postes en relation client ou internationaux, les langues impactent directement le tri des CV.", lambda _: "Quelles langues et quel niveau ou usage sont nécessaires, ou confirmez-vous qu’aucune langue supplémentaire n’est requise ?", requires_languages_field),
    FieldSpec("contractType", "Type de contrat", "conditional", "Les conditions contractuelles doivent être vérifiées lorsqu’un contrat spécifique est évoqué.", lambda _: "Quel type de contrat envisagez-vous ? Si vous n’avez pas de préférence, dites-le explicitement pour que ce soit enregistré.", requires_contract_type_field),
    FieldSpec("experienceFlexible", "Souplesse sur le seuil d’expérience", "conditional", "La DRH doit savoir si le seuil annoncé est éliminatoire ou indicatif.", lambda _: "Le seuil d’expérience indiqué est-il strict ou une expérience équivalente peut-elle convenir ?", requires_experience_flexibility_field),
    FieldSpec("education", "Formation ou diplôme exigé", "conditional", "Une qualification ne doit être utilisée comme filtre que si elle est réellement nécessaire.", lambda _: "Quel diplôme ou quelle certification est requis, ou confirmez-vous qu’aucun diplôme spécifique n’est exigé ?", requires_education_field),
    FieldSpec("targetStartDate", "Date cible de prise de poste", "conditional", "Une échéance métier doit être assez précise pour planifier le recrutement.", lambda _: "Quelle date ou période cible s’applique à ce besoin ? Si aucune échéance n’est fixée, indiquez-le explicitement.", requires_target_start_date_field),
    FieldSpec("desirableSkills", "Compétences souhaitables", "optional", "Elles aident à départager les profils sans devenir un critère éliminatoire.", lambda _: "Y a-t-il des compétences souhaitables qui ne sont pas indispensables ?"),
    FieldSpec("acquirableSkills", "Compétences acquérables", "optional", "Permet d’élargir le vivier de candidats.", lambda _: "Y a-t-il des compétences souhaitables qui pourraient être apprises après l’intégration ?"),
    FieldSpec("experienceMinYears", "Années d’expérience minimum", "optional", "Aide au cadrage du profil recherché.", lambda _: "Avez-vous un nombre d’années d’expérience souhaité ?"),
    FieldSpec("experienceLevelLabel", "Niveau de séniorité", "optional", "Complète le positionnement du poste.", lambda _: "Quel niveau de séniorité visez-vous (junior, confirmé, senior) ?"),
    FieldSpec("notes", "Notes complémentaires", "optional", "Permet d’ajouter tout contexte utile au recruteur.", lambda _: "Avez-vous des informations complémentaires à signaler ?"),
]

REQUIRED_FIELD_KEYS = [field.key for field in COMPLETENESS_GRID if field.tier == "required"]


def get_active_conditional_fields(draft: RecruitmentDraft) -> list[FieldSpec]:
    return [field for field in COMPLETENESS_GRID if field.tier == "conditional" and field.applies_when and field.applies_when(draft)]


def get_field_spec(key: str) -> FieldSpec | None:
    return next((field for field in COMPLETENESS_GRID if field.key == key), None)


def is_vague_department(value: str) -> bool:
    return len(value.strip()) < 2 or bool(VAGUE_DEPARTMENT_PATTERN.fullmatch(value.strip()))


def is_vague_location(value: str) -> bool:
    return len(value.strip()) < 2 or bool(VAGUE_LOCATION_PATTERN.fullmatch(value.strip()))


def is_vague_tool(value: str) -> bool:
    return len(value.strip()) < 2 or bool(VAGUE_TOOL_PATTERN.search(value.strip()))


def is_vague_motif_detail(value: str) -> bool:
    return not value.strip() or bool(VAGUE_MOTIF_DETAIL_PATTERN.fullmatch(value.strip()))


def is_vague_start_date(value: str) -> bool:
    return not value.strip() or bool(VAGUE_START_DATE_PATTERN.fullmatch(value.strip()))


def has_precise_missions(missions: list[str] | None) -> bool:
    return bool(missions) and all(has_concrete_mission(mission) for mission in missions or [])


def check_location_distribution_consistency(draft: RecruitmentDraft) -> tuple[bool, str | None]:
    distribution = draft.location_distribution
    if not distribution:
        if requires_location_distribution_field(draft):
            return False, "Répartition par lieu manquante pour plusieurs postes multi-sites."
        return True, None
    issues = get_location_distribution_issues(draft.locations, distribution, draft.headcount)
    return (False, issues[0]) if issues else (True, None)

