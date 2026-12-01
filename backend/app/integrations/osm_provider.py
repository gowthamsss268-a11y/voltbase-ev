from __future__ import annotations

import json
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Optional

from ..config import Settings, get_settings
from ..services.geographic_service import normalize_city_name, normalize_indian_region
from ..services.station_validation import extract_indian_pincode, standardize_connector_type
from .base_provider import NormalizedConnector, NormalizedStation, ProviderFetchResult


class OsmOverpassProvider:
    source_key = "osm_overpass"
    source_name = "OpenStreetMap Overpass / ODbL India EV Index"

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    @staticmethod
    def build_overpass_ql(south: float, west: float, north: float, east: float, timeout_sec: int = 25) -> str:
        bbox = f"{south:.4f},{west:.4f},{north:.4f},{east:.4f}"
        return (
            f"[out:json][timeout:{timeout_sec}];\n"
            f"(\n"
            f'  node["amenity"="charging_station"]({bbox});\n'
            f'  way["amenity"="charging_station"]({bbox});\n'
            f");\n"
            f"out center tags;"
        )

    def fetch_bounding_box(
        self, south: float, west: float, north: float, east: float
    ) -> ProviderFetchResult:
        query = self.build_overpass_ql(south, west, north, east)
        encoded = urllib.parse.urlencode({"data": query}).encode("utf-8")
        req = urllib.request.Request(
            self.settings.overpass_api_url,
            data=encoded,
            headers={"User-Agent": "VoltPath-India-Ingestion/1.0"},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            elements = payload.get("elements") or []
            stations = self.normalize_overpass_elements(elements)
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="ok",
                message=f"Fetched {len(stations)} charging stations from Overpass bounding box.",
                stations=stations,
            )
        except Exception as exc:
            return ProviderFetchResult(
                source_key=self.source_key,
                source_name=self.source_name,
                status="error",
                message=f"Overpass query failed: {exc}",
            )

    def load_odbl_cache(self, cache_dir: Optional[Path] = None) -> ProviderFetchResult:
        resolved = cache_dir or (Path.cwd() / ".data_cache")
        cache_file = resolved / "odbl_india_stations.json"
        if not cache_file.exists():
            return ProviderFetchResult(
                source_key="osm_odbl_supplement",
                source_name="India EV ODbL Supplement (OSM Contributors)",
                status="unconfigured",
                message=".data_cache/odbl_india_stations.json not present; query Overpass API by region bbox instead.",
            )
        with cache_file.open("r", encoding="utf-8") as fh:
            records = json.load(fh)
        stations = self.normalize_odbl_records(records if isinstance(records, list) else [])
        return ProviderFetchResult(
            source_key="osm_odbl_supplement",
            source_name="India EV ODbL Supplement (OSM Contributors)",
            status="ok",
            message=f"Loaded {len(stations)} ODbL 1.0 records from local supplement cache.",
            stations=stations,
        )

    def normalize_overpass_elements(self, elements: list[dict[str, Any]]) -> list[NormalizedStation]:
        normalized: list[NormalizedStation] = []
        for el in elements:
            tags = el.get("tags") or {}
            el_type = str(el.get("type") or "node")
            el_id = str(el.get("id") or "")
            center = el.get("center") or {}
            lat = el.get("lat") if el.get("lat") is not None else center.get("lat")
            lng = el.get("lon") if el.get("lon") is not None else center.get("lon")

            raw_state = str(tags.get("addr:state") or "").strip()
            region = normalize_indian_region(raw_state)
            city = normalize_city_name(str(tags.get("addr:city") or tags.get("addr:district") or "").strip())
            address = ", ".join(
                p
                for p in [tags.get("addr:full"), tags.get("addr:street"), tags.get("addr:suburb"), city]
                if p
            )
            pincode = extract_indian_pincode(tags.get("addr:postcode"), address)
            operator = str(tags.get("operator") or tags.get("brand") or tags.get("network") or "OSM Community Entry").strip()
            name = str(tags.get("name") or f"{operator} Charging Station").strip()

            connectors: list[NormalizedConnector] = []
            socket_keys = [
                ("socket:ccs", "CCS2", "DC"),
                ("socket:type2_combo", "CCS2", "DC"),
                ("socket:type2", "Type 2", "AC"),
                ("socket:chademo", "CHAdeMO", "DC"),
                ("socket:bharat_dc", "Bharat DC-001", "DC"),
                ("socket:bharat_ac", "Bharat AC-001", "AC"),
            ]
            for tag_key, c_type, c_curr in socket_keys:
                raw_cnt = tags.get(tag_key)
                if raw_cnt and str(raw_cnt).lower() not in ("no", "0", "false"):
                    try:
                        count = max(int(raw_cnt), 1)
                    except ValueError:
                        count = 1
                    for _ in range(min(count, 16)):
                        connectors.append(
                            NormalizedConnector(
                                connector_number=len(connectors) + 1,
                                connector_type=c_type,
                                current_type=c_curr,
                                max_power_kw=None,
                                status="UNKNOWN",
                                status_source="STATIC_UNMONITORED",
                                evse_uid=f"OSM-{el_type}-{el_id}-{len(connectors) + 1}",
                            )
                        )

            normalized.append(
                NormalizedStation(
                    source_key=self.source_key,
                    source_name=self.source_name,
                    source_record_id=f"{el_type}/{el_id}",
                    name=name,
                    operator_name=operator,
                    state=region.name if region else raw_state,
                    state_code=region.code if region else "",
                    district=str(tags.get("addr:district") or "").strip(),
                    city=city,
                    address=address,
                    pincode=pincode,
                    lat=float(lat) if lat is not None else None,
                    lng=float(lng) if lng is not None else None,
                    access_type=str(tags.get("access") or "public").lower(),
                    operating_hours=str(tags.get("opening_hours") or "24x7"),
                    pricing_text=str(tags.get("fee") or "Unverified via OSM"),
                    pricing_verified=False,
                    availability_mode="unavailable",
                    verification_status="unverified",
                    license_name="ODbL 1.0 (OpenStreetMap Contributors)",
                    source_url=f"https://www.openstreetmap.org/{el_type}/{el_id}" if el_id else "",
                    connectors=connectors,
                    raw_payload=el,
                )
            )
        return normalized

    def normalize_odbl_records(self, rows: list[dict[str, Any]]) -> list[NormalizedStation]:
        normalized: list[NormalizedStation] = []
        for idx, row in enumerate(rows, start=1):
            raw_state = str(row.get("state") or "").strip()
            region = normalize_indian_region(raw_state)
            city = normalize_city_name(str(row.get("city") or row.get("district") or "").strip())
            address = str(row.get("address") or "").strip()
            pincode = extract_indian_pincode(row.get("postcode"), address)
            operator = str(row.get("operator") or row.get("network") or "Community Listed CPO").strip()
            name = str(row.get("name") or f"{operator} ({city or raw_state or 'India'})").strip()

            connectors: list[NormalizedConnector] = []
            for raw_conn in row.get("connectors") or []:
                if isinstance(raw_conn, str):
                    c_type, c_curr = standardize_connector_type(raw_conn)
                    kw = row.get("max_power_kw")
                elif isinstance(raw_conn, dict):
                    c_type, c_curr = standardize_connector_type(raw_conn.get("type") or raw_conn.get("standard"))
                    kw = raw_conn.get("power_kw") or row.get("max_power_kw")
                else:
                    continue
                connectors.append(
                    NormalizedConnector(
                        connector_number=len(connectors) + 1,
                        connector_type=c_type,
                        current_type=c_curr,
                        max_power_kw=float(kw) if kw not in (None, "") else None,
                        status="UNKNOWN",
                        status_source="STATIC_UNMONITORED",
                        evse_uid=f"ODBL-{idx}-{len(connectors) + 1}",
                    )
                )

            normalized.append(
                NormalizedStation(
                    source_key="osm_odbl_supplement",
                    source_name="India EV ODbL Supplement (OSM Contributors)",
                    source_record_id=f"odbl-{idx}",
                    name=name,
                    operator_name=operator,
                    state=region.name if region else raw_state,
                    state_code=region.code if region else "",
                    district=str(row.get("district") or "").strip(),
                    city=city,
                    address=address,
                    pincode=pincode,
                    lat=float(row["lat"]) if row.get("lat") is not None else None,
                    lng=float(row["lng"]) if row.get("lng") is not None else None,
                    access_type=str(row.get("access") or "public").lower(),
                    pricing_text=str(row.get("pricing") or "Tariff unverified").strip(),
                    pricing_verified=False,
                    contact_phone=str(row.get("phone") or "").strip(),
                    availability_mode="unavailable",
                    verification_status="unverified",
                    license_name="ODbL 1.0",
                    source_url=str(row.get("url") or ""),
                    source_updated_at=str(row.get("last_updated") or ""),
                    connectors=connectors,
                    raw_payload=dict(row),
                )
            )
        return normalized
