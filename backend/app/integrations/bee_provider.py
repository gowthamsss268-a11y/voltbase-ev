from __future__ import annotations

import csv
import io
import json
import urllib.request
from pathlib import Path
from typing import Any, Iterable, Optional

from ..config import Settings, get_settings
from ..services.geographic_service import normalize_city_name, normalize_indian_region
from ..services.station_validation import extract_indian_pincode, standardize_connector_type
from .base_provider import NormalizedConnector, NormalizedStation, ProviderFetchResult

BEE_ATTRIBUTION_URL = "https://beeindia.gov.in/"
BEE_SNAPSHOT_DATE = "2025-10-26"


class BeeEvYatraProvider:
    source_key = "bee_ev_yatra"
    source_name = "BEE / EV Yatra National Public Charging Index"

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    def status_summary(self, cache_dir: Path) -> dict[str, Any]:
        bee_cache = cache_dir / "bee_oct2025_stations.json"
        live_api_configured = bool(self.settings.bee_ev_yatra_api_url)
        return {
            "source_key": self.source_key,
            "source_name": self.source_name,
            "live_api_configured": live_api_configured,
            "snapshot_dataset_available": bee_cache.exists(),
            "snapshot_date": BEE_SNAPSHOT_DATE,
            "missing_credentials": []
            if live_api_configured
            else ["BEE_EV_YATRA_API_URL", "BEE_EV_YATRA_API_KEY"],
        }

    def fetch_all(
        self,
        cache_dir: Optional[Path] = None,
        prefer_live_api: bool = True,
    ) -> ProviderFetchResult:
        # 1. Use authorised BEE / EV Yatra REST API when configured
        if prefer_live_api and self.settings.bee_ev_yatra_api_url:
            headers = {"User-Agent": "VoltPath-India-Ingestion/1.0", "Accept": "application/json"}
            if self.settings.bee_ev_yatra_api_key:
                headers["Authorization"] = f"Bearer {self.settings.bee_ev_yatra_api_key}"
            req = urllib.request.Request(self.settings.bee_ev_yatra_api_url, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                rows = payload.get("stations") if isinstance(payload, dict) else payload
                stations = self.normalize_records(rows if isinstance(rows, list) else [])
                return ProviderFetchResult(
                    source_key=self.source_key,
                    source_name=self.source_name,
                    status="ok",
                    message=f"Fetched {len(stations)} records from configured BEE / EV Yatra API.",
                    stations=stations,
                    metadata={"mode": "live_api"},
                )
            except Exception as exc:
                return ProviderFetchResult(
                    source_key=self.source_key,
                    source_name=self.source_name,
                    status="error",
                    message=f"BEE / EV Yatra API request failed: {exc}",
                )

        # 2. Fall back to cached official BEE Oct 26, 2025 verified snapshot dataset if present
        resolved_cache = cache_dir or (Path.cwd() / ".data_cache")
        bee_cache = resolved_cache / "bee_oct2025_stations.json"
        rejects_cache = resolved_cache / "bee_oct2025_rejects.json"

        if not bee_cache.exists():
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="unconfigured",
                message=(
                    "BEE_EV_YATRA_API_URL is not configured and .data_cache/bee_oct2025_stations.json "
                    "was not found. Supply official BEE/EV Yatra API credentials or structured export."
                ),
                metadata={"missing_env": ["BEE_EV_YATRA_API_URL", "BEE_EV_YATRA_API_KEY"]},
            )

        with bee_cache.open("r", encoding="utf-8") as fh:
            raw_records = json.load(fh)

        rejects: list[dict[str, Any]] = []
        if rejects_cache.exists():
            with rejects_cache.open("r", encoding="utf-8") as rfh:
                loaded_rejects = json.load(rfh)
                if isinstance(loaded_rejects, list):
                    rejects = loaded_rejects

        stations = self.normalize_records(raw_records if isinstance(raw_records, list) else [])
        return ProviderFetchResult(
            source_key=self.source_key,
            source_name=self.source_name,
            status="ok",
            message=(
                f"Loaded {len(stations)} official BEE National Public Charging Stations records "
                f"(published {BEE_SNAPSHOT_DATE}). Live EV Yatra real-time API credentials are not configured."
            ),
            stations=stations,
            rejected_records=rejects,
            metadata={
                "mode": "verified_official_snapshot",
                "snapshot_date": BEE_SNAPSHOT_DATE,
                "rejects_count": len(rejects),
            },
        )

    def parse_csv_upload(self, csv_text: str) -> list[NormalizedStation]:
        reader = csv.DictReader(io.StringIO(csv_text))
        return self.normalize_records(list(reader))

    def normalize_records(self, rows: Iterable[dict[str, Any]]) -> list[NormalizedStation]:
        normalized: list[NormalizedStation] = []
        for idx, row in enumerate(rows, start=1):
            raw_id = str(row.get("id") or row.get("station_id") or f"BEE-{idx}").strip()
            operator = str(row.get("operator") or row.get("operator_name") or "Public Charging Operator").strip()
            raw_state = str(row.get("state") or "").strip()
            raw_code = str(row.get("state_code") or "").strip()
            region = normalize_indian_region(raw_state, raw_code)
            state_name = region.name if region else (raw_state or "Unknown")
            state_code = region.code if region else raw_code

            district = str(row.get("district") or "").strip()
            city = normalize_city_name(str(row.get("city") or district or "").strip())
            address = str(row.get("address") or "").strip()
            pincode = extract_indian_pincode(row.get("pincode"), address)

            name_candidate = str(row.get("name") or row.get("station_name") or "").strip()
            if not name_candidate:
                locality = address.split(",")[0].strip()[:48] if address else (city or district or state_name)
                name_candidate = f"{operator} — {locality}" if locality else operator

            lat = row.get("latitude") if row.get("latitude") is not None else row.get("lat")
            lng = row.get("longitude") if row.get("longitude") is not None else row.get("lng")

            connectors: list[NormalizedConnector] = []
            conn_num = 1
            for ch in row.get("chargers") or []:
                guns = ch.get("guns") or []
                count = max(int(ch.get("count") or 1), 1)
                if guns:
                    for _ in range(count):
                        for g in guns:
                            c_type, c_curr = standardize_connector_type(g.get("standard"))
                            connectors.append(
                                NormalizedConnector(
                                    connector_number=conn_num,
                                    connector_type=c_type,
                                    current_type=c_curr,
                                    max_power_kw=g.get("kw") or ch.get("charger_kw"),
                                    status="UNKNOWN",
                                    status_source="STATIC_UNMONITORED",
                                    evse_uid=f"{raw_id}-E{conn_num}",
                                )
                            )
                            conn_num += 1
                else:
                    stds = ch.get("standards") or ["Type 2"]
                    for _ in range(count):
                        for std in stds:
                            c_type, c_curr = standardize_connector_type(std)
                            connectors.append(
                                NormalizedConnector(
                                    connector_number=conn_num,
                                    connector_type=c_type,
                                    current_type=c_curr,
                                    max_power_kw=ch.get("charger_kw"),
                                    status="UNKNOWN",
                                    status_source="STATIC_UNMONITORED",
                                    evse_uid=f"{raw_id}-E{conn_num}",
                                )
                            )
                            conn_num += 1

            raw_stds = row.get("standards")
            if not connectors and raw_stds:
                std_list = (
                    [s.strip() for s in str(raw_stds).replace(";", ",").split(",") if s.strip()]
                    if isinstance(raw_stds, str)
                    else list(raw_stds)
                )
                for std in std_list:
                    c_type, c_curr = standardize_connector_type(std)
                    connectors.append(
                        NormalizedConnector(
                            connector_number=conn_num,
                            connector_type=c_type,
                            current_type=c_curr,
                            max_power_kw=row.get("max_power_kw"),
                            status="UNKNOWN",
                            status_source="STATIC_UNMONITORED",
                            evse_uid=f"{raw_id}-E{conn_num}",
                        )
                    )
                    conn_num += 1

            normalized.append(
                NormalizedStation(
                    source_key=self.source_key,
                    source_name=self.source_name,
                    source_record_id=raw_id,
                    name=name_candidate,
                    operator_name=operator,
                    state=state_name,
                    state_code=state_code,
                    district=district,
                    city=city,
                    address=address,
                    pincode=pincode,
                    lat=float(lat) if lat not in (None, "") else None,
                    lng=float(lng) if lng not in (None, "") else None,
                    ownership=str(row.get("ownership") or "Public").strip(),
                    access_type=str(row.get("access_type") or "public").strip().lower(),
                    operating_hours="24x7",
                    pricing_text="Tariff not published by BEE dataset",
                    pricing_verified=False,
                    availability_mode="unavailable",
                    verification_status="verified",
                    license_name="Government of India Open Data / BEE Public Registry",
                    source_url=BEE_ATTRIBUTION_URL,
                    source_updated_at=f"{BEE_SNAPSHOT_DATE}T00:00:00Z",
                    connectors=connectors,
                    vehicle_classes=list(row.get("vehicle_classes") or []),
                    raw_payload=dict(row),
                )
            )
        return normalized
