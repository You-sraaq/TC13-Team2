"""Deterministic offline provider for local demos and unittest."""

from __future__ import annotations

import re
from typing import Any

from ..models import ClarificationPromptInput, ExtractionResult, RecruitmentDraft, WorkflowStep
from ..validators import build_deterministic_question


def _clean_tokens(value: str) -> list[str]:
    parts = re.split(r",|;|\bet\b|\bainsi que\b|/", value, flags=re.IGNORECASE)
    return [part.strip(" .!?\t\r\n") for part in parts if 0 < len(part.strip(" .!?\t\r\n")) <= 80]


def _detect_motif(text: str) -> str | None:
    if re.search(r"\b(d[eé]part|remplac|quitte|d[eé]mission|retraite)\b", text, re.IGNORECASE):
        return "depart"
    if re.search(r"\b(cr[eé]ation|nouveau poste|nouvelle activit[eé]|ouvrir un poste)\b", text, re.IGNORECASE):
        return "creation"
    if re.search(r"\b(hausse|augmentation|surcharge|croissance|nouveaux? contrats?|pic d'activit[eé])\b", text, re.IGNORECASE):
        return "hausse_activite"
    return None


def _detect_work_mode(text: str) -> str | None:
    if re.search(r"\b(full\s*remote|100\s*%?\s*t[eé]l[eé]travail|t[eé]l[eé]travail complet|distanciel total)\b", text, re.IGNORECASE):
        return "remote"
    if re.search(r"\b(hybride|hybrid|t[eé]l[eé]travail partiel)\b", text, re.IGNORECASE):
        return "hybrid"
    if re.search(r"\b(sur site|pr[eé]sentiel|100\s*%?\s*pr[eé]sentiel)\b", text, re.IGNORECASE):
        return "onsite"
    return None


class MockProvider:
    name = "mock:deterministic"

    async def extract_requirements(
        self, *, user_message: str, current_draft: RecruitmentDraft,
        last_assistant_question: str | None, current_step: WorkflowStep
    ) -> ExtractionResult:
        text = user_message.strip()
        patch: dict[str, Any] = {}
        lower = text.lower()
        question = last_assistant_question or ""
        rejection = bool(re.search(r"\b(non|pas encore|refuse|annule|modifier|change|corrige|attends?)\b", text, re.IGNORECASE))
        modifying = bool(re.search(r"\b(modifi|change|corrige|remplace|finalement|plut[oô]t|ajoute[rz]?)\b", text, re.IGNORECASE))
        can_use_question_fallback = not rejection and current_step not in {"REVIEW", "CONFIRM"}
        confirm = current_step in {"REVIEW", "CONFIRM"} and bool(re.search(r"\b(oui|je confirme|confirm[eé]|je valide|valid[eé]|parfait.*transmettre|ok.*transmettre|transmets?)\b", text, re.IGNORECASE)) and not rejection
        no_preference = bool(re.search(r"\b(pas de pr[eé]f[eé]rence|sans pr[eé]f[eé]rence|aucune pr[eé]f[eé]rence|indiff[eé]rent(?:e)?)\b", text, re.IGNORECASE))
        no_applicable = bool(re.search(r"\b(non applicable|aucun(?:e)? outil(?:s)?(?: sp[eé]cifique(?:s)?)?|aucun logiciel(?: sp[eé]cifique)?|aucune technologie(?: sp[eé]cifique)?|aucune langue(?: suppl[eé]mentaire)?|pas d['’]outil(?:s)?|pas de technologie|pas de langue(?: suppl[eé]mentaire)?|aucun dipl[oô]me(?: sp[eé]cifique)?|aucune [eé]ch[eé]ance|aucune date cible|pas d['’][eé]ch[eé]ance)\b", text, re.IGNORECASE))

        if re.search(r"type de contrat", question, re.IGNORECASE) and no_preference:
            patch["conditionalAnswers"] = {"contractType": "no_preference"}
        if re.search(r"outils?.*technologies?", question, re.IGNORECASE) and (no_applicable or no_preference):
            patch.setdefault("conditionalAnswers", {})["tools"] = "not_applicable"
        if re.search(r"langues?.*(?:n[eé]cessaires|requises|niveau)", question, re.IGNORECASE) and (no_applicable or no_preference):
            patch.setdefault("conditionalAnswers", {})["languages"] = "not_applicable"
        if re.search(r"dipl[oô]me|certification", question, re.IGNORECASE) and (no_applicable or no_preference):
            patch.setdefault("conditionalAnswers", {})["education"] = "not_applicable"
        if re.search(r"date ou p[eé]riode cible|[eé]ch[eé]ance.*prise de poste", question, re.IGNORECASE) and (no_applicable or no_preference):
            patch.setdefault("conditionalAnswers", {})["targetStartDate"] = "not_applicable"
        if re.search(r"seuil d['’]exp[eé]rience", question, re.IGNORECASE):
            if re.search(r"\b(strict|[eé]liminatoire)\b", text, re.IGNORECASE):
                patch["experienceFlexible"] = False
            elif re.search(r"\b(indicatif|[eé]quivalent|souplesse|flexible)\b", text, re.IGNORECASE):
                patch["experienceFlexible"] = True
        if confirm:
            return ExtractionResult(intent="confirm", patch={}, confirmedExplicitly=True)

        motif = _detect_motif(text)
        if motif:
            patch["motif"] = motif
        detail = re.search(r"(?:motif\s*d[eé]tail|justification|contexte|raison)\s*[:=-]\s*([^\n]+)", text, re.IGNORECASE)
        if detail:
            detail_text = re.split(r"\.\s*(?=(?:intitul[eé]|poste|d[eé]partement|missions?|comp[eé]tences?|outils?|langues?|lieux?|mode|contrat)\b)", detail.group(1), maxsplit=1, flags=re.IGNORECASE)[0]
            patch["motifDetail"] = detail_text.strip(" .!?\t")
        elif not rejection and current_step != "REVIEW" and question and re.search(r"raison de cette cr[eé]ation|plusieurs d[eé]parts", question, re.IGNORECASE) and len(text) >= 10:
            patch["motifDetail"] = text.strip(" .!?")

        # Exact short requests and labelled role names are kept without embellishment.
        count_role = re.search(r"(?:besoin|besion)\s+(?:de\s+)?(\d+)\s+([\wÀ-ÿ][\wÀ-ÿ .+#-]{1,90}?)(?=\s*(?:[.!?]|$))", text, re.IGNORECASE)
        if count_role:
            patch["headcount"] = int(count_role.group(1))
            patch["title"] = count_role.group(2).strip()
        else:
            title_match = re.search(r"(?:intitul[eé]|poste\s+de|recruter|cherch(?:e|ons)|cr[eé]ation\s+de\s+poste\s+pour|d[eé]part\s+[àa]\s+remplacer\s*[:=-]?)\s*(?:[:=-]\s*)?(?:d['’]?un[e]?|de|un[e]?)?\s*(\d+\s+)?([^\n,;]+)", text, re.IGNORECASE)
            if title_match:
                candidate = title_match.group(2).strip()
                candidate = re.split(r"\s+(?:au département|au service|au sein|dans le|dans l'|en CDI|en CDD|avec|à partir|suite|pour le)\b", candidate, maxsplit=1, flags=re.IGNORECASE)[0].strip(" .!?")
                if candidate and len(candidate) <= 100 and candidate.lower() not in {"depart", "départ", "creation", "création", "hausse", "poste", "de poste"}:
                    patch["title"] = candidate
                if title_match.group(1):
                    patch["headcount"] = int(title_match.group(1).strip())
        headcount = re.search(r"\b(\d+)\s*(?:postes?|personnes?|collaborateurs?|candidats?|d[eé]veloppeurs?|developpers?|charg[eé]s?|ing[eé]nieurs?|analystes?|chefs?|techniciens?|comptables?)(?=\s|$|[,.;!?])", text, re.IGNORECASE)
        if headcount:
            value = int(headcount.group(1))
            if 1 <= value <= 200:
                patch["headcount"] = value
        elif re.search(r"nombre de postes?|nb\s*postes?", text, re.IGNORECASE):
            number = re.search(r"(?:nombre de postes?|nb\s*postes?)\s*[:=-]?\s*(\d+)", text, re.IGNORECASE)
            if number:
                patch["headcount"] = int(number.group(1))

        department = re.search(r"(?:d[eé]partement|service|équipe|direction|p[oô]le)\s*(?:[:=-]|\s+du|\s+de la|\s+des|\s+d['’])?\s*([^\n.,;]+)", text, re.IGNORECASE)
        if department:
            patch["department"] = re.split(r"\b(pour|avec|suite)\b", department.group(1), maxsplit=1, flags=re.IGNORECASE)[0].strip()
        elif can_use_question_fallback and question and re.search(r"d[eé]partement|service", question, re.IGNORECASE) and 2 <= len(text) <= 80 and not motif:
            patch["department"] = text.strip(" .!?")

        missions = re.search(r"missions?(?:\s+principales?)?\s*[:=-]\s*([^\n]+)", text, re.IGNORECASE)
        if missions:
            patch["missions"] = [item.strip(" .!?") for item in re.split(r";|\s+\|\s+", missions.group(1)) if len(item.strip()) >= 4]
        elif can_use_question_fallback and question and re.search(r"\bmissions?\b", question, re.IGNORECASE) and len(text) >= 5:
            patch["missions"] = [item.strip(" .!?") for item in re.split(r";|\s+-\s+", text) if len(item.strip()) >= 4]

        categories = (
            ("requiredSkills", r"(?:comp[eé]tences?\s+)?(?:indispensables?|requises?|obligatoires?)\s*[:=-]\s*([^\n]+)"),
            ("desirableSkills", r"(?:comp[eé]tences?\s+)?(?:souhaitables?|souhait[eé]es?|bonus)\s*[:=-]\s*([^\n]+)"),
            ("acquirableSkills", r"(?:comp[eé]tences?\s+)?(?:acqu[eé]rables?|pouvant\s+[eê]tre\s+acquises?|à apprendre)\s*[:=-]\s*([^\n]+)"),
        )
        for key, pattern in categories:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                patch[key] = _clean_tokens(match.group(1))
        if not any(key in patch for key, _ in categories):
            inline_patterns = (("requiredSkills", r"([^.;]+?)\s+(?:est|sont)\s+(?:indispensables?|requis(?:e|es)?|obligatoires?)"), ("desirableSkills", r"([^.;]+?)\s+(?:est|sont)\s+(?:souhaitables?|un bonus|souhait[eé]es?)"), ("acquirableSkills", r"([^.;]+?)\s+(?:est|sont|peut\s+[eê]tre|peuvent\s+[eê]tre|peut|peuvent)\s+(?:acqu[eé]rables?|appris(?:e|es)?|en\s+bonus|acquis(?:e|es)?)"))
            for key, pattern in inline_patterns:
                match = re.search(pattern, text, re.IGNORECASE)
                if match:
                    patch[key] = _clean_tokens(match.group(1))
            if not any(key in patch for key, _ in inline_patterns) and can_use_question_fallback and question and re.search(r"indispensables?.*acqu[eé]r|acquises?", question, re.IGNORECASE) and len(text) >= 2:
                patch["requiredSkills"] = _clean_tokens(text)
        if not any(key in patch for key, _ in categories):
            generic = re.search(r"comp[eé]tences?\s*[:=-]\s*([^\n.]+)", text, re.IGNORECASE)
            if generic:
                patch["unclearSkills"] = _clean_tokens(generic.group(1))

        experience = re.search(r"(\d+)\s*ans?\b\s*(?:d['’]?exp[eé]rience|min(?:imum)?)?", text, re.IGNORECASE)
        if experience:
            patch["experienceMinYears"] = int(experience.group(1))
        if re.search(r"\b(souplesse|flexible|ouvert aux d[eé]butants)\b", text, re.IGNORECASE):
            patch["experienceFlexible"] = True
        level = re.search(r"\b(junior|d[eé]butant|confirm[eé]|senior|s[eé]nior|expert|lead)\b", text, re.IGNORECASE)
        if level:
            patch["experienceLevelLabel"] = level.group(1).lower()
        education = re.search(r"(?:formation|dipl[oô]me)\s*[:=-]\s*([^\n.;]+)|\b(bac\s*\+\s*\d|master|licence|dipl[oô]me\s+d['’]ing[eé]nieur)\b", text, re.IGNORECASE)
        if education and "education" not in patch.get("conditionalAnswers", {}):
            patch["education"] = (education.group(1) or education.group(2) or "").strip()

        tools_match = re.search(r"outils?(?:\s+et\s+technologies?)?\s*[:=-]\s*([^\n]+)", text, re.IGNORECASE)
        if tools_match and "tools" not in patch.get("conditionalAnswers", {}):
            patch["tools"] = _clean_tokens(tools_match.group(1))
        elif can_use_question_fallback and question and re.search(r"outils.*technologies?", question, re.IGNORECASE) and text and not no_applicable and not no_preference:
            patch["tools"] = _clean_tokens(text)
        languages_match = re.search(r"langues?\s*[:=-]\s*([^\n]+)", text, re.IGNORECASE)
        if languages_match and "languages" not in patch.get("conditionalAnswers", {}):
            patch["languages"] = _clean_tokens(languages_match.group(1))
        elif can_use_question_fallback and question and re.search(r"langues?.*(?:n[eé]cessaires|requises|niveau)", question, re.IGNORECASE) and text and not no_applicable and not no_preference:
            patch["languages"] = _clean_tokens(text)

        location = re.search(r"lieu(?:x)?(?:\s+de\s+travail)?\s*[:=-]\s*([^\n]+?)(?=\.\s*(?:mode|contrat|notes?|formation|date|outils?|langues?|missions?|comp[eé]tences?)\b|$)", text, re.IGNORECASE)
        if location:
            patch["locations"] = _clean_tokens(location.group(1))
        elif can_use_question_fallback and question and re.search(r"ville|site", question, re.IGNORECASE) and 2 <= len(text) <= 80:
            patch["locations"] = _clean_tokens(text)
        distribution = re.findall(r"\b(\d+)\s+à\s+([A-ZÀ-Ÿa-zà-ÿ][A-ZÀ-Ÿa-zà-ÿ\s-]{1,30}?)(?=\s*(?:,|;|\bet\b|\.(?:\s|$)|$))", text, re.IGNORECASE)
        if distribution:
            patch["locationDistribution"] = {city.strip(): int(count) for count, city in distribution}
            patch["locations"] = list(patch["locationDistribution"])
        work_mode = _detect_work_mode(text)
        if work_mode:
            patch["workMode"] = work_mode
            if work_mode == "remote" and not patch.get("locations") and not current_draft.locations:
                patch["locations"] = ["Télétravail"]
        contract = re.search(r"\b(CDI|CDD|stage|alternance|apprentissage|freelance|int[eé]rim)\b", text, re.IGNORECASE)
        if contract:
            raw = contract.group(1)
            patch["contractType"] = raw.upper() if raw.upper() in {"CDI", "CDD"} else raw.lower()
        start = re.search(r"(?:date|prise de poste|d[eé]marrage)\s*[:=-]\s*([^\n.;]+)", text, re.IGNORECASE)
        if start:
            patch["targetStartDate"] = start.group(1).strip()
        notes = re.search(r"notes?\s*[:=-]\s*([^\n]+)", text, re.IGNORECASE)
        if notes:
            patch["notes"] = notes.group(1).strip()
        elif re.search(r"100\s*%?\s*pr[eé]sentiel|full\s*remote", text, re.IGNORECASE) and work_mode and re.search(r"100\s*%?\s*pr[eé]sentiel", text, re.IGNORECASE) and re.search(r"full\s*remote|t[eé]l[eé]travail", text, re.IGNORECASE):
            patch["notes"] = text

        if not patch and can_use_question_fallback and question and re.search(r"intitul[eé]", question, re.IGNORECASE) and 3 <= len(text) <= 100:
            patch["title"] = text.strip(" .!?")
        if text.endswith("?") and not patch:
            return ExtractionResult(intent="ask_question", patch={}, directAnswer="Je vous aide à structurer votre fiche de recrutement pour la DRH. Une fois confirmée, elle passera en statut ready_for_drh afin que la DRH examine et autorise ou refuse le lancement.")
        intent = "reject_or_reopen" if rejection and not patch else "modify" if modifying and patch else "provide_info" if patch else "unclear"
        return ExtractionResult(intent=intent, patch=patch, confirmedExplicitly=False)

    async def generate_clarification_question(self, input: ClarificationPromptInput) -> str:
        return build_deterministic_question(input.validation, input.draft)

