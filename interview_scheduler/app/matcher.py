from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from app.schemas import CandidateSlotOption
from app.security import normalize_text


def _parse_iso(value: datetime | str) -> datetime:
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc)
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def rank_evaluators_by_skills(
    evaluators: list[dict[str, Any]],
    required_skills: list[str],
    exclude_evaluator_ids: set[str] | None = None,
    preferred_evaluator_ids: list[str] | None = None,
) -> list[dict[str, Any]]:
    """Rank active evaluators by skill overlap first, then lowest active booked count."""
    excluded = exclude_evaluator_ids or set()
    preferred = set(preferred_evaluator_ids or [])
    req_norm = {normalize_text(s): s for s in required_skills if s.strip()}

    scored: list[tuple[tuple[int, int, int, str], dict[str, Any]]] = []
    for ev in evaluators:
        ev_id = str(ev["id"])
        if ev_id in excluded:
            continue
        if preferred and ev_id not in preferred:
            continue
        ev_skills = ev.get("skills", [])
        ev_norm = {normalize_text(s): s for s in ev_skills}
        matched = sorted(
            {req_norm[k] for k in req_norm if k in ev_norm}
            | {
                ev_norm[es]
                for es in ev_norm
                for rs in req_norm
                if rs in es or es in rs
            },
            key=normalize_text,
        )
        booked_count = len(ev.get("booked", []))
        if req_norm and not matched and not preferred:
            continue
        sort_key = (-len(matched), booked_count, 0 if ev.get("availabilities") else 1, ev_id)
        scored.append((sort_key, {**ev, "_skill_matches": matched, "_booked_count": booked_count}))

    scored.sort(key=lambda item: item[0])
    return [item[1] for item in scored]


def rank_and_filter_slots(
    *,
    raw_slots: list[dict[str, Any]],
    selected_evaluators: list[dict[str, Any]],
    default_timezone: str = "Africa/Algiers",
    preferred_date: date | None = None,
    preferred_time: time | None = None,
    excluded_starts: set[datetime] | None = None,
    buffer_minutes: int = 15,
    limit: int = 3,
) -> list[CandidateSlotOption]:
    """Rank common slots by time preference, enforcing buffer & excluding previously refused starts."""
    tz = ZoneInfo(default_timezone)
    excluded = {dt.astimezone(timezone.utc) for dt in (excluded_starts or set())}
    buffer = timedelta(minutes=buffer_minutes)

    eval_ids = [str(ev["id"]) for ev in selected_evaluators]
    eval_names = [
        f"{ev.get('firstName', '')} {ev.get('lastName', '')}".strip() or str(ev["id"])
        for ev in selected_evaluators
    ]
    skill_matches = sorted(
        {s for ev in selected_evaluators for s in ev.get("_skill_matches", [])},
        key=normalize_text,
    )
    daily_load_sum = sum(int(ev.get("_booked_count", 0)) for ev in selected_evaluators)

    anchor = datetime.now(tz)
    if preferred_date and preferred_time:
        anchor = datetime.combine(preferred_date, preferred_time, tz)
    elif preferred_date:
        anchor = datetime.combine(preferred_date, time(10, 0), tz)
    elif preferred_time:
        anchor = datetime.combine(anchor.date(), preferred_time, tz)

    ranked: list[tuple[tuple[int, float, datetime], datetime, datetime]] = []
    for raw in raw_slots:
        s_utc = _parse_iso(raw["startsAt"])
        e_utc = _parse_iso(raw["endsAt"])
        if s_utc in excluded:
            continue

        # Respect buffer around evaluators' existing booked interviews
        booked_clash = False
        for ev in selected_evaluators:
            for b in ev.get("booked", []):
                bs = _parse_iso(b["startsAt"])
                be = _parse_iso(b["endsAt"])
                if s_utc < be + buffer and e_utc > bs - buffer:
                    booked_clash = True
                    break
            if booked_clash:
                break
        if booked_clash:
            continue

        local_start = s_utc.astimezone(tz)
        date_mismatch = 0 if (preferred_date is None or local_start.date() == preferred_date) else 1
        distance = abs((local_start - anchor).total_seconds())
        ranked.append(((date_mismatch, distance, s_utc), s_utc, e_utc))

    ranked.sort(key=lambda item: item[0])
    chosen: list[CandidateSlotOption] = []
    for (_, distance, _), s_utc, e_utc in ranked:
        if len(chosen) >= limit:
            break
        # Offer distinct non-overlapping alternatives to the coordinator
        if any(s_utc < prev.ends_at + buffer and e_utc > prev.starts_at - buffer for prev in chosen):
            continue
        chosen.append(
            CandidateSlotOption(
                rank=len(chosen) + 1,
                starts_at=s_utc,
                ends_at=e_utc,
                evaluator_ids=eval_ids,
                evaluator_names=eval_names,
                skill_matches=skill_matches,
                daily_load_sum=daily_load_sum,
                distance_seconds=round(distance, 1),
            )
        )
    return chosen


def batch_slots_have_person_conflict(
    candidate_id: str,
    evaluator_ids: list[str],
    starts_at: datetime,
    ends_at: datetime,
    planned_batch: list[dict[str, Any]],
    buffer_minutes: int = 15,
) -> bool:
    """Only reject overlapping batch slots when they share the SAME candidate OR any evaluator."""
    buffer = timedelta(minutes=buffer_minutes)
    eval_set = set(evaluator_ids)
    for item in planned_batch:
        same_candidate = item["candidate_id"] == candidate_id
        same_evaluator = bool(eval_set & set(item.get("evaluator_ids", [])))
        if not (same_candidate or same_evaluator):
            continue
        other_start = _parse_iso(item["starts_at"])
        other_end = _parse_dt_or_self(item["ends_at"])
        if starts_at < other_end + buffer and ends_at > other_start - buffer:
            return True
    return False


def _parse_dt_or_self(value: datetime | str) -> datetime:
    return _parse_iso(value)
