from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Any, Optional

from ..config import Settings, get_settings
from ..services.geographic_service import INDIAN_STATES_AND_UTS, normalize_city_name, normalize_indian_region
from ..services.station_validation import extract_indian_pincode, standardize_connector_type
from .base_provider import NormalizedConnector, NormalizedStation, ProviderFetchResult

OCM_ENDPOINT = "https://api.openchargemap.io/v3/poi/"


class OpenChargeMapProvider:
    source_key = "open_charge_map"
    source_name = "Open Charge Map (CC BY 4.0)"

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    def build_poi_url(
        self,
        max_results: int = 500,
        bounding_box: Optional[tuple[float, float, float, float]] = None,
        compact: bool = True,
        verbose: bool = False,
    ) -> str:
        params: dict[str, Any] = {
            "output": "json",
            "countrycode": "IN",
            "maxresults": min(max(max_results, 1), 2000),
            "compact": "true" if compact else "false",
            "verbose": "true" if verbose else "false",
            "opendata": "true",
        }
        if bounding_box:
            south, west, north, east = bounding_box
            params["boundingbox"] = f"({south},{west}),({north},{east})"
        return f"{OCM_ENDPOINT}?{urllib.parse.urlencode(params)}"

    def fetch_india_pois(
        self,
        max_results: int = 500,
        by_state_boxes: bool = False,
    ) -> ProviderFetchResult:
        api_key = self.settings.open_charge_map_api_key
        if not api_key:
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="unconfigured",
                message="OPEN_CHARGE_MAP_API_KEY is not configured in server environment.",
                metadata={"missing_env": ["OPEN_CHARGE_MAP_API_KEY"]},
            )

        headers = {
            "X-API-Key": api_key,
            "User-Agent": "VoltPath-India-Ingestion/1.0",
            "Accept": "application/json",
        }

        all_pois: list[dict[str, Any]] = []
        seen_ids: set[str] = set()

        boxes: list[Optional[tuple[float, float, float, float]]] = (
            [(r.south, r.west, r.north, r.east) for r in INDIAN_STATES_AND_UTS]
            if by_state_boxes
            else [None]
        )

        try:
            for box in boxes:
                url = self.build_poi_url(max_results=max_results, bounding_box=box)
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=25) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                if not isinstance(payload, list):
                    continue
                for poi in payload:
                    pid = str(poi.get("ID") or "")
                    if pid and pid not in seen_ids:
                        seen_ids.add(pid)
                        all_pois.append(poi)

            stations = self.normalize_pois(all_pois)
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="ok",
                message=f"Fetched {len(stations)} India POIs from Open Charge Map API v3.",
                stations=stations,
                metadata={"fetched_raw": len(all_pois)},
            )
        except Exception as exc:
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="error",
                message=f"Open Charge Map request failed: {exc}",
            )

    def normalize_pois(self, pois: list[dict[str, Any]]) -> list[NormalizedStation]:
        normalized: list[NormalizedStation] = []
        for poi in pois:
            poi_id = str(poi.get("ID") or "").strip()
            addr = poi.get("AddressInfo") or {}
            op_info = poi.get("OperatorInfo") or {}
            usage_info = poi.get("UsageType") or {}
            status_info = poi.get("StatusType") or {}

            raw_state = str(addr.get("StateOrProvince") or "").strip()
            region = normalize_indian_region(raw_state)
            city = normalize_city_name(str(addr.get("Town") or "").strip())
            address_line = ", ".join(
                p for p in [addr.get("AddressLine1"), addr.get("AddressLine2"), addr.get("Town")] if p
            )
            pincode = extract_indian_pincode(addr.get("Postcode"), address_line)

            usage_title = str(usage_info.get("Title") or "").lower()
            access_type = "private" if "private" in usage_title else ("restricted" if "restricted" in usage_title else "public")

            connectors: list[NormalizedConnector] = []
            for idx, conn in enumerate(poi.get("Connections") or [], start=1):
                ctype_title = (conn.get("ConnectionType") or {}).get("Title") or "Type 2"
                curr_title = (conn.get("CurrentType") or {}).get("Title") or ""
                curr_hint = "DC" if "DC" in str(curr_title).upper() else "AC"
                c_type, c_curr = standardize_connector_type(ctype_title, current_hint=curr_hint)
                qty = max(int(conn.get("Quantity") or 1), 1)
                for _ in range(qty):
                    connectors.append(
                        NormalizedConnector(
                            connector_number=len(connectors) + 1,
                            connector_type=c_type,
                            current_type=c_curr,
                            max_power_kw=conn.get("PowerKW"),
                            status="UNKNOWN",
                            status_source="STATIC_UNMONITORED",
                            evse_uid=f"OCM-{poi_id}-{idx}-{len(connectors) + 1}",
                        )
                    )

            is_operational = status_info.get("IsOperational")
            verification = "verified" if is_operational is not False else "unverified"

            normalized.append(
                NormalizedStation(
                    source_key=self.source_key,
                    source_name=self.source_name,
                    source_record_id=poi_id,
                    name=str(addr.get("Title") or op_info.get("Title") or f"OCM Station #{poi_id}").strip(),
                    operator_name=str(op_info.get("Title") or "Independent Operator").strip(),
                    state=region.name if region else raw_state,
                    state_code=region.code if region else "",
                    district="",
                    city=city,
                    address=address_line,
                    pincode=pincode,
                    lat=float(addr["Latitude"]) if addr.get("Latitude") is not None else None,
                    lng=float(addr["Longitude"]) if addr.get("Longitude") is not None else None,
                    access_type=access_type,
                    pricing_text=str(poi.get("UsageCost") or "Tariff not verified via OCM").strip(),
                    pricing_verified=False,
                    contact_phone=str(addr.get("ContactTelephone1") or "").strip(),
                    availability_mode="unavailable",
                    verification_status=verification,
                    license_name="CC BY 4.0 (Open Charge Map)",
                    source_url=f"https://openchargemap.org/site/poi/details/{poi_id}" if poi_id else OCM_ENDPOINT,
                    source_updated_at=str(poi.get("DateLastStatusUpdate") or ""),
                    connectors=connectors,
                    raw_payload=poi,
                )
            )
        return normalized
