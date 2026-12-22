"""Deterministic Python conflict-detection rules (Step 1 before any LLM call)."""

from __future__ import annotations

from collections import defaultdict

from app.schemas import (
    DeterministicConflictCheck,
    EvaluationPV,
    MediationStatus,
    PVKpiRow,
    ScoreGapDetail,
)


def run_deterministic_checks(pvs: list[EvaluationPV]) -> DeterministicConflictCheck:
    """Evaluate 3-block PVs deterministically for JD drift, scope gaps, score deltas, lenses, and trainable objections."""
    app_ids = {pv.metadata.application_id for pv in pvs}
    if len(app_ids) > 1:
        raise ValueError(f"All PVs must belong to the same application_id, got {sorted(app_ids)}")

    jd_versions = sorted({pv.metadata.jd_version_id for pv in pvs})
    jd_version_mismatch = len(jd_versions) > 1

    verdicts = {pv.overall.overall_verdict for pv in pvs}
    verdict_divergence = "advance" in verdicts and "do_not_advance" in verdicts

    assessed_by_criterion: dict[str, list[tuple[EvaluationPV, PVKpiRow]]] = defaultdict(list)
    missing_evidence_notes: list[str] = []
    trainable_objections: list[str] = []

    for pv in pvs:
        for row in pv.kpi_rows:
            is_assessed = row.scope_status == "assigned" and isinstance(row.score, int)
            if not is_assessed:
                continue

            assessed_by_criterion[row.criterion_id].append((pv, row))

            # Scoring-first UX: require a short description on extreme scores (1 or 4)
            # or whenever the evaluator gave an overall do_not_advance verdict with low score.
            needs_note = row.score in (1, 4) or (pv.overall.overall_verdict == "do_not_advance" and row.score <= 2)
            if needs_note and len(row.evidence_note.strip()) < 8:
                missing_evidence_notes.append(
                    f"{pv.metadata.pv_id}:{row.criterion_id} (score={row.score})"
                )

            if row.requirement_type == "trainable" and (
                row.score <= 2 or pv.overall.overall_verdict == "do_not_advance"
            ):
                if row.score <= 2:
                    trainable_objections.append(
                        f"{pv.metadata.evaluator_role}({pv.metadata.evaluator_id}) scored trainable '{row.label}'={row.score}/4"
                    )

    overlapping_ids = sorted(
        cid for cid, entries in assessed_by_criterion.items() if len(entries) >= 2
    )
    scope_mismatch_only = len(overlapping_ids) == 0 and (verdict_divergence or len(verdicts) > 1)

    score_gaps: list[ScoreGapDetail] = []
    scoring_lens_gaps: list[str] = []
    has_essential_gap_ge_2 = False

    for cid in overlapping_ids:
        entries = assessed_by_criterion[cid]
        scores_map: dict[str, int] = {}
        lenses: set[str] = set()
        label = entries[0][1].label
        req_type = entries[0][1].requirement_type

        for pv, row in entries:
            assert isinstance(row.score, int)
            scores_map[f"{pv.metadata.evaluator_role}:{pv.metadata.evaluator_id}"] = row.score
            lenses.add(row.scoring_lens)

        vals = list(scores_map.values())
        delta = max(vals) - min(vals)
        if delta >= 2:
            score_gaps.append(
                ScoreGapDetail(
                    criterion_id=cid,
                    label=label,
                    requirement_type=req_type,
                    scores=scores_map,
                    delta=delta,
                )
            )
            if req_type == "essential":
                has_essential_gap_ge_2 = True

        if len(lenses) > 1 and delta >= 1:
            scoring_lens_gaps.append(
                f"{cid} ({label}): lenses={sorted(lenses)}, delta={delta}"
            )

    trigger_reasons: list[str] = []
    if jd_version_mismatch:
        trigger_reasons.append(f"JD version mismatch across PVs: {jd_versions}")
    if has_essential_gap_ge_2:
        trigger_reasons.append("Score gap >= 2 on overlapping essential criterion")
    if verdict_divergence and not scope_mismatch_only:
        trigger_reasons.append("Opposing overall verdicts (advance vs do_not_advance) on shared criteria")
    if scope_mismatch_only:
        trigger_reasons.append("Zero overlapping assessed criteria across differing evaluator verdicts (scope mismatch)")
    for gap in score_gaps:
        if gap.requirement_type == "trainable":
            trigger_reasons.append(f"Score gap >= 2 on trainable criterion '{gap.label}' (delta={gap.delta})")
    if trainable_objections:
        trigger_reasons.extend(trainable_objections)
    if scoring_lens_gaps:
        trigger_reasons.append(f"Scoring lens mismatch: {'; '.join(scoring_lens_gaps)}")
    if missing_evidence_notes:
        trigger_reasons.append(f"Missing short description on key/extreme score: {', '.join(missing_evidence_notes)}")

    # Exact escalation policy:
    # ESCALATE_TO_HR: structural JD drift OR essential skill gap >= 2 OR opposing verdicts on overlapping skills.
    # NEEDS_CLARIFICATION: scope mismatch only, trainable-skill objection, lens mismatch, or missing description.
    # ALIGNED: none of the above.
    if jd_version_mismatch or has_essential_gap_ge_2 or (verdict_divergence and not scope_mismatch_only):
        recommended_status: MediationStatus = "ESCALATE_TO_HR"
    elif trigger_reasons or len(verdicts) > 1:
        if not trigger_reasons and len(verdicts) > 1:
            trigger_reasons.append(f"Verdicts differ slightly ({sorted(verdicts)}) without major score gaps")
        recommended_status = "NEEDS_CLARIFICATION"
    else:
        recommended_status = "ALIGNED"

    return DeterministicConflictCheck(
        jd_version_ids=jd_versions,
        jd_version_mismatch=jd_version_mismatch,
        overlapping_criterion_ids=overlapping_ids,
        scope_mismatch_only=scope_mismatch_only,
        verdict_divergence=verdict_divergence,
        score_gaps=score_gaps,
        scoring_lens_gaps=scoring_lens_gaps,
        missing_evidence_notes=missing_evidence_notes,
        trainable_objections=trainable_objections,
        recommended_status=recommended_status,
        trigger_reasons=trigger_reasons,
    )
