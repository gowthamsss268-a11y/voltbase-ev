from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Optional

from .geographic_service import (
    INDIA_BOUNDS,
    IndianRegion,
    normalize_city_name,
    normalize_indian_region,
)

PINCODE_REGEX = re.compile(r"\b([1-8][0-9]{5})\b")

CONNECTOR_CANONICAL_MAP: dict[str, tuple[str, str]] = {
    "CCS2": ("CCS2", "DC"),
    "CCS-II": ("CCS2", "DC"),
    "CCS_2": ("CCS2", "DC"),
    "CCS": ("CCS2", "DC"),
    "CCS (TYPE 2)": ("CCS2", "DC"),
    "IEC 62196-3 TYPE 2 CCS": ("CCS2", "DC"),
    "CHADEMO": ("CHAdeMO", "DC"),
    "TYPE2": ("Type 2", "AC"),
    "TYPE-II": ("Type 2", "AC"),
    "TYPE 2": ("Type 2", "AC"),
    "IEC 62196-2 TYPE 2": ("Type 2", "AC"),
    "TYPE 2 (SOCKET ONLY)": ("Type 2", "AC"),
    "TYPE 2 (TETHERED CONNECTOR)": ("Type 2", "AC"),
    "BHARAT_DC": ("Bharat DC-001", "DC"),
    "BHARAT DC": ("Bharat DC-001", "DC"),
    "BHARAT DC-001": ("Bharat DC-001", "DC"),
    "BHARAT_AC": ("Bharat AC-001", "AC"),
    "BHARAT AC": ("Bharat AC-001", "AC"),
    "BHARAT AC-001": ("Bharat AC-001", "AC"),
    "LEV_DC": ("LEV DC", "DC"),
    "LEV DC": ("LEV DC", "DC"),
    "LEV_AC": ("LEV AC", "AC"),
    "LEV AC": ("LEV AC", "AC"),
    "GB/T": ("GB/T", "DC"),
    "GBT": ("GB/T", "DC"),
    "16A": ("16A Socket", "AC"),
    "15A": ("16A Socket", "AC"),
    "3-PIN": ("16A Socket", "AC"),
    "16A SOCKET": ("16A Socket", "AC"),
    "IEC 60309": ("16A Socket", "AC"),
}


@dataclass
class ValidationResult:
    valid: bool
    is_map_valid: bool
    location_quality: str  # "ok" | "suspect" | "rejected"
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    normalized_region: Optional[IndianRegion] = None
    normalized_city: str = ""
    extracted_pincode: str = ""


def standardize_connector_type(raw_type: Optional[str], current_hint: Optional[str] = None) -> tuple[str, str]:
    cleaned = " ".join((raw_type or "").upper().strip().split())
    if cleaned in CONNECTOR_CANONICAL_MAP:
        return CONNECTOR_CANONICAL_MAP[cleaned]

    for key, mapped in CONNECTOR_CANONICAL_MAP.items():
        if key in cleaned:
            return mapped

    current = (current_hint or "").upper().strip()
    if current in ("AC", "DC"):
        return (raw_type.strip() if raw_type and raw_type.strip() else "Type 2", current)
    return (raw_type.strip() if raw_type and raw_type.strip() else "Type 2", "DC" if "DC" in cleaned else "AC")


def extract_indian_pincode(*texts: Optional[str]) -> str:
    for txt in texts:
        if not txt:
            continue
        match = PINCODE_REGEX.search(str(txt))
        if match:
            return match.group(1)
    return ""


def validate_india_coordinate(
    lat: Any,
    lng: Any,
    state_hint: Optional[str] = None,
    state_code_hint: Optional[str] = None,
    strict_state_check: bool = False,
) -> tuple[bool, str, Optional[str]]:
    if lat is None or lng is None:
        return False, "rejected", "MISSING_COORDINATE"

    if isinstance(lat, str) and "#" in lat:
        return False, "rejected", "EXCEL_OVERFLOW_LAT"
    if isinstance(lng, str) and "#" in lng:
        return False, "rejected", "EXCEL_OVERFLOW_LNG"

    try:
        lat_f = float(lat)
        lng_f = float(lng)
    except (TypeError, ValueError):
        return False, "rejected", "NON_NUMERIC_COORDINATE"

    if not math.isfinite(lat_f) or not math.isfinite(lng_f):
        return False, "rejected", "INFINITE_COORDINATE"

    if abs(lat_f) < 0.001 and abs(lng_f) < 0.001:
        return False, "rejected", "NULL_ISLAND_ZERO_COORDINATE"

    if abs(lat_f - lng_f) < 1e-6:
        return False, "suspect", "EQUAL_LAT_LNG"

    if not (INDIA_BOUNDS["south"] <= lat_f <= INDIA_BOUNDS["north"]):
        return False, "suspect", "LATITUDE_OUTSIDE_INDIA_BOUNDS"
    if not (INDIA_BOUNDS["west"] <= lng_f <= INDIA_BOUNDS["east"]):
        return False, "suspect", "LONGITUDE_OUTSIDE_INDIA_BOUNDS"

    if strict_state_check and (state_hint or state_code_hint):
        region = normalize_indian_region(state_hint, state_code_hint)
        if region:
            pad = 0.35
            if not (
                (region.south - pad) <= lat_f <= (region.north + pad)
                and (region.west - pad) <= lng_f <= (region.east + pad)
            ):
                return True, "suspect", f"OUTSIDE_STATE_ENVELOPE:{region.code}"

    return True, "ok", None


def validate_station_record(record: dict[str, Any]) -> ValidationResult:
    errors: list[str] = []
    warnings: list[str] = []

    name = str(record.get("name") or "").strip()
    operator_name = str(record.get("operator_name") or record.get("operator") or "").strip()
    if not name and not operator_name:
        errors.append("MISSING_STATION_NAME_AND_OPERATOR")

    raw_state = str(record.get("state") or "").strip()
    raw_state_code = str(record.get("state_code") or "").strip()
    region = normalize_indian_region(raw_state, raw_state_code)
    if not region:
        warnings.append("UNRECOGNIZED_INDIAN_STATE_OR_UT")

    lat = record.get("lat") if record.get("lat") is not None else record.get("latitude")
    lng = record.get("lng") if record.get("lng") is not None else record.get("longitude")
    in_bounds, loc_quality, coord_reason = validate_india_coordinate(
        lat,
        lng,
        state_hint=raw_state,
        state_code_hint=raw_state_code,
        strict_state_check=False,
    )
    if coord_reason:
        if loc_quality == "rejected":
            errors.append(coord_reason)
        else:
            warnings.append(coord_reason)

    declared_quality = str(record.get("location_quality") or "").strip().lower()
    if declared_quality and declared_quality != "ok" and loc_quality == "ok":
        loc_quality = "suspect"
        warnings.append(f"DECLARED_QUALITY_{declared_quality.upper()}")

    raw_city = str(record.get("city") or record.get("district") or "").strip()
    normalized_city = normalize_city_name(raw_city)
    extracted_pin = extract_indian_pincode(
        record.get("pincode"),
        record.get("postcode"),
        record.get("address"),
    )

    is_map_valid = len(errors) == 0 and in_bounds and loc_quality == "ok"
    return ValidationResult(
        valid=len(errors) == 0,
        is_map_valid=is_map_valid,
        location_quality=loc_quality,
        errors=errors,
        warnings=warnings,
        normalized_region=region,
        normalized_city=normalized_city,
        extracted_pincode=extracted_pin,
    )
