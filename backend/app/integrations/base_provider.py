from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class NormalizedConnector:
    connector_number: int
    connector_type: str
    current_type: str  # "AC" | "DC"
    max_power_kw: Optional[float]
    status: str = "UNKNOWN"
    status_source: str = "STATIC_UNMONITORED"
    evse_uid: Optional[str] = None


@dataclass
class NormalizedStation:
    source_key: str
    source_name: str
    source_record_id: str
    name: str
    operator_name: str
    state: str
    state_code: str
    district: str
    city: str
    address: str
    pincode: str
    lat: Optional[float]
    lng: Optional[float]
    ownership: str = ""
    access_type: str = "public"
    operating_hours: str = "24x7"
    pricing_text: str = "Tariff unverified from source"
    pricing_per_kwh_inr: Optional[float] = None
    pricing_verified: bool = False
    contact_phone: str = ""
    availability_mode: str = "unavailable"
    verification_status: str = "verified"
    license_name: str = ""
    source_url: str = ""
    source_updated_at: str = ""
    connectors: list[NormalizedConnector] = field(default_factory=list)
    vehicle_classes: list[str] = field(default_factory=list)
    raw_payload: dict[str, Any] = field(default_factory=dict)


@dataclass
class ProviderFetchResult:
    source_key: str
    source_name: str
    status: str  # "ok" | "unconfigured" | "error"
    message: str
    stations: list[NormalizedStation] = field(default_factory=list)
    rejected_records: list[dict[str, Any]] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)
