from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Iterable, Optional

from .geographic_service import haversine_km

_TOKEN_CLEAN = re.compile(r"[^a-z0-9\s]+")
_NOISE_WORDS = frozenset({"ev", "charging", "station", "charger", "pcs", "point", "hub", "india", "pvt", "ltd"})


def normalize_match_text(text: Optional[str]) -> str:
    if not text:
        return ""
    cleaned = _TOKEN_CLEAN.sub(" ", text.lower())
    tokens = [t for t in cleaned.split() if t and t not in _NOISE_WORDS]
    return " ".join(tokens)


def text_similarity(a: Optional[str], b: Optional[str]) -> float:
    na = normalize_match_text(a)
    nb = normalize_match_text(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    return SequenceMatcher(None, na, nb).ratio()


@dataclass(frozen=True)
class StationMatchCandidate:
    id: str
    name: str
    operator_name: str
    address: str
    lat: float
    lng: float
    source_key: str = ""
    source_record_id: str = ""
    connector_types: tuple[str, ...] = ()


@dataclass(frozen=True)
class DeduplicationDecision:
    action: str  # "merge" | "review_candidate" | "insert_new"
    matched_station_id: Optional[str]
    confidence_score: float
    distance_meters: float
    reason: str


def evaluate_station_duplicate(
    incoming_name: str,
    incoming_operator: str,
    incoming_address: str,
    incoming_lat: float,
    incoming_lng: float,
    incoming_connectors: Iterable[str],
    incoming_source_key: str,
    incoming_source_record_id: str,
    existing_candidates: Iterable[StationMatchCandidate],
) -> DeduplicationDecision:
    incoming_conn_set = {c.upper().strip() for c in incoming_connectors if c}
    best_review: Optional[DeduplicationDecision] = None

    for existing in existing_candidates:
        # 1. Exact provider record ID match
        if (
            incoming_source_key
            and incoming_source_record_id
            and existing.source_key == incoming_source_key
            and existing.source_record_id == incoming_source_record_id
        ):
            dist_m = haversine_km(incoming_lat, incoming_lng, existing.lat, existing.lng) * 1000.0
            return DeduplicationDecision(
                action="merge",
                matched_station_id=existing.id,
                confidence_score=1.0,
                distance_meters=round(dist_m, 2),
                reason="EXACT_PROVIDER_RECORD_ID",
            )

        dist_m = haversine_km(incoming_lat, incoming_lng, existing.lat, existing.lng) * 1000.0
        if dist_m > 150.0:
            continue

        name_sim = text_similarity(incoming_name, existing.name)
        op_sim = text_similarity(incoming_operator, existing.operator_name)
        addr_sim = text_similarity(incoming_address, existing.address)
        existing_conn_set = {c.upper().strip() for c in existing.connector_types if c}
        conn_overlap = (
            len(incoming_conn_set & existing_conn_set) / max(len(incoming_conn_set | existing_conn_set), 1)
            if (incoming_conn_set and existing_conn_set)
            else 0.0
        )

        # Composite score tuned to avoid merging genuinely co-located different operators
        dist_score = max(0.0, 1.0 - (dist_m / 150.0))
        score = round(
            0.35 * dist_score + 0.30 * name_sim + 0.20 * op_sim + 0.10 * addr_sim + 0.05 * conn_overlap,
            4,
        )

        # High-confidence automatic merge across providers requires close proximity + operator/name match
        if dist_m <= 40.0 and op_sim >= 0.75 and (name_sim >= 0.70 or addr_sim >= 0.65):
            return DeduplicationDecision(
                action="merge",
                matched_station_id=existing.id,
                confidence_score=max(score, 0.85),
                distance_meters=round(dist_m, 2),
                reason="PROXIMITY_AND_OPERATOR_NAME_MATCH",
            )

        if dist_m <= 80.0 and score >= 0.45:
            candidate_decision = DeduplicationDecision(
                action="review_candidate",
                matched_station_id=existing.id,
                confidence_score=score,
                distance_meters=round(dist_m, 2),
                reason="NEARBY_PROXIMITY_REVIEW",
            )
            if best_review is None or candidate_decision.confidence_score > best_review.confidence_score:
                best_review = candidate_decision

    if best_review is not None:
        return best_review

    return DeduplicationDecision(
        action="insert_new",
        matched_station_id=None,
        confidence_score=0.0,
        distance_meters=0.0,
        reason="NO_MATCH",
    )
