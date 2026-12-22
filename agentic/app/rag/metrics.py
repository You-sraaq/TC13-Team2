from __future__ import annotations

from typing import Iterable
from pydantic import BaseModel

from app.schemas import FilterResponse


class BinaryClassificationMetrics(BaseModel):
    """Confusion matrix and IR/classification scores for KEEP (positive) vs REJECT (negative)."""

    tp: int
    fp: int
    tn: int
    fn: int
    support_positive: int
    support_negative: int
    precision: float
    recall: float
    f1: float
    f2: float
    accuracy: float
    specificity: float


class FilterEvaluationReport(BaseModel):
    """Stage-wise and end-to-end metrics for a `/rag/filter` run against ground truth."""

    total_evaluated: int
    field_stage: BinaryClassificationMetrics
    specialty_stage: BinaryClassificationMetrics
    end_to_end: BinaryClassificationMetrics


class CutoffSweepPoint(BaseModel):
    """Metrics at one candidate `field_cpu_cutoff` threshold."""

    cutoff: float
    metrics: BinaryClassificationMetrics


def _safe_div(num: float, den: float) -> float:
    return round(num / den, 4) if den > 0 else 0.0


def _f_beta(precision: float, recall: float, beta: float) -> float:
    b2 = beta * beta
    den = b2 * precision + recall
    return round((1.0 + b2) * precision * recall / den, 4) if den > 0 else 0.0


def compute_binary_metrics(
    y_true: Iterable[bool],
    y_pred: Iterable[bool],
) -> BinaryClassificationMetrics:
    """Compute TP/FP/TN/FN, Precision, Recall, F1, F2, Accuracy, and Specificity."""
    truth = list(y_true)
    pred = list(y_pred)
    if len(truth) != len(pred):
        raise ValueError(f"Length mismatch: y_true={len(truth)} vs y_pred={len(pred)}")

    tp = sum(1 for t, p in zip(truth, pred) if t and p)
    fp = sum(1 for t, p in zip(truth, pred) if (not t) and p)
    tn = sum(1 for t, p in zip(truth, pred) if (not t) and (not p))
    fn = sum(1 for t, p in zip(truth, pred) if t and (not p))

    precision = _safe_div(tp, tp + fp)
    recall = _safe_div(tp, tp + fn)
    f1 = _f_beta(precision, recall, beta=1.0)
    f2 = _f_beta(precision, recall, beta=2.0)
    accuracy = _safe_div(tp + tn, len(truth))
    specificity = _safe_div(tn, tn + fp)

    return BinaryClassificationMetrics(
        tp=tp,
        fp=fp,
        tn=tn,
        fn=fn,
        support_positive=tp + fn,
        support_negative=tn + fp,
        precision=precision,
        recall=recall,
        f1=f1,
        f2=f2,
        accuracy=accuracy,
        specificity=specificity,
    )


def evaluate_filter_predictions(
    *,
    ground_truth: dict[str, tuple[bool, bool]],
    response: FilterResponse,
) -> FilterEvaluationReport:
    """Score FIELD, SPECIALTY, and end-to-end KEEP/REJECT decisions.

    `ground_truth` maps `application_id -> (expected_field_keep, expected_final_keep)`.
    """
    field_pred = {
        s.applicationId: (s.verdict == "KEEP")
        for s in response.field_stage.suggestions
    }
    spec_pred = {
        s.applicationId: (s.verdict == "KEEP")
        for s in response.specialty_stage.suggestions
    }

    app_ids = sorted(ground_truth.keys())
    y_true_field = [ground_truth[aid][0] for aid in app_ids]
    y_pred_field = [field_pred.get(aid, False) for aid in app_ids]

    spec_ids = [aid for aid in app_ids if aid in spec_pred]
    y_true_spec = [ground_truth[aid][1] for aid in spec_ids]
    y_pred_spec = [spec_pred[aid] for aid in spec_ids]

    # End-to-end positive requires surviving BOTH FIELD and SPECIALTY.
    y_true_e2e = [ground_truth[aid][1] for aid in app_ids]
    y_pred_e2e = [bool(field_pred.get(aid, False) and spec_pred.get(aid, False)) for aid in app_ids]

    return FilterEvaluationReport(
        total_evaluated=len(app_ids),
        field_stage=compute_binary_metrics(y_true_field, y_pred_field),
        specialty_stage=compute_binary_metrics(y_true_spec, y_pred_spec),
        end_to_end=compute_binary_metrics(y_true_e2e, y_pred_e2e),
    )


def sweep_cpu_cutoffs(
    *,
    cutoffs: Iterable[float],
    cosine_scores: dict[str, float],
    expected_field_keep: dict[str, bool],
) -> list[CutoffSweepPoint]:
    """Evaluate Recall/Precision/F1/F2 across `field_cpu_cutoff` values with 0 LLM tokens."""
    app_ids = sorted(expected_field_keep.keys())
    y_true = [expected_field_keep[aid] for aid in app_ids]
    points: list[CutoffSweepPoint] = []
    for cutoff in cutoffs:
        y_pred = [cosine_scores.get(aid, 0.0) >= cutoff for aid in app_ids]
        points.append(
            CutoffSweepPoint(
                cutoff=round(cutoff, 4),
                metrics=compute_binary_metrics(y_true, y_pred),
            )
        )
    return points
