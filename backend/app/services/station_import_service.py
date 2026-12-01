from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from ..config import Settings, get_settings
from ..db.supabase_client import DatabaseClient
from ..integrations.base_provider import NormalizedStation, ProviderFetchResult
from ..integrations.bee_provider import BeeEvYatraProvider
from ..integrations.openchargemap_provider import OpenChargeMapProvider
from ..integrations.osm_provider import OsmOverpassProvider
from .geographic_service import INDIAN_STATES_AND_UTS
from .station_deduplication import StationMatchCandidate, evaluate_station_duplicate
from .station_validation import validate_station_record


@dataclass
class ImportRunSummary:
    job_id: str
    source_key: str
    status: str  # "succeeded" | "partial" | "failed" | "unconfigured"
    records_fetched: int = 0
    records_inserted: int = 0
    records_updated: int = 0
    records_quarantined: int = 0
    duplicates_flagged: int = 0
    errors: list[dict[str, Any]] = field(default_factory=list)
    message: str = ""
    dry_run: bool = False


def _deterministic_station_uuid(source_key: str, source_record_id: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"voltpath:{source_key}:{source_record_id}"))


def _deterministic_operator_uuid(operator_name: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"voltpath-operator:{operator_name.lower().strip()}"))


class StationImportService:
    def __init__(
        self,
        settings: Optional[Settings] = None,
        db_client: Optional[DatabaseClient] = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.db_client = db_client or DatabaseClient(self.settings)

    def fetch_provider(
        self,
        source_key: str,
        cache_dir: Optional[Path] = None,
        prefer_live_api: bool = True,
    ) -> ProviderFetchResult:
        resolved_cache = cache_dir or (Path.cwd() / ".data_cache")
        if source_key == "bee_ev_yatra":
            return BeeEvYatraProvider(self.settings).fetch_all(
                cache_dir=resolved_cache,
                prefer_live_api=prefer_live_api,
            )
        if source_key == "open_charge_map":
            return OpenChargeMapProvider(self.settings).fetch_india_pois(by_state_boxes=False)
        if source_key in ("osm_overpass", "osm_odbl_supplement"):
            osm = OsmOverpassProvider(self.settings)
            if source_key == "osm_odbl_supplement":
                return osm.load_odbl_cache(cache_dir=resolved_cache)
            # Tile Delhi NCR first when called without bbox
            dl = next(r for r in INDIAN_STATES_AND_UTS if r.code == "DL")
            return osm.fetch_bounding_box(dl.south, dl.west, dl.north, dl.east)
        return ProviderFetchResult(
            source_key=source_key,
            source_name=source_key,
            status="error",
            message=f"Unknown provider source_key '{source_key}'.",
        )

    def run_import(
        self,
        source_key: str,
        cache_dir: Optional[Path] = None,
        dry_run: bool = False,
        triggered_by: str = "cli",
        prefer_live_api: bool = True,
    ) -> ImportRunSummary:
        job_id = str(uuid.uuid4())
        fetch_result = self.fetch_provider(
            source_key=source_key,
            cache_dir=cache_dir,
            prefer_live_api=prefer_live_api,
        )

        if fetch_result.status == "unconfigured":
            return ImportRunSummary(
                job_id=job_id,
                source_key=source_key,
                status="unconfigured",
                message=fetch_result.message,
                dry_run=dry_run,
            )

        if fetch_result.status == "error":
            return ImportRunSummary(
                job_id=job_id,
                source_key=source_key,
                status="failed",
                message=fetch_result.message,
                dry_run=dry_run,
            )

        valid_stations: list[tuple[NormalizedStation, Any]] = []
        import_errors: list[dict[str, Any]] = []

        for idx, st in enumerate(fetch_result.stations):
            val = validate_station_record(
                {
                    "name": st.name,
                    "operator_name": st.operator_name,
                    "state": st.state,
                    "state_code": st.state_code,
                    "city": st.city,
                    "district": st.district,
                    "address": st.address,
                    "pincode": st.pincode,
                    "lat": st.lat,
                    "lng": st.lng,
                    "location_quality": st.raw_payload.get("location_quality"),
                }
            )
            if not val.valid or not val.is_map_valid:
                import_errors.append(
                    {
                        "source_record_id": st.source_record_id,
                        "error_code": (val.errors or val.warnings or ["INVALID_STATION"])[0],
                        "error_message": "; ".join(val.errors + val.warnings),
                        "row_index": idx,
                    }
                )
            valid_stations.append((st, val))

        if dry_run or self.db_client.backend_mode != "supabase_postgis":
            quarantined = len(import_errors) + len(fetch_result.rejected_records)
            return ImportRunSummary(
                job_id=job_id,
                source_key=source_key,
                status="succeeded" if quarantined == 0 else "partial",
                records_fetched=len(fetch_result.stations),
                records_inserted=sum(1 for _, v in valid_stations if v.is_map_valid),
                records_updated=0,
                records_quarantined=quarantined,
                duplicates_flagged=0,
                errors=import_errors[:100],
                message=(
                    f"{'[DRY-RUN] ' if dry_run else ''}Validated {len(fetch_result.stations)} records "
                    f"from {fetch_result.source_name}. "
                    f"Database mode: {self.db_client.backend_mode}."
                ),
                dry_run=dry_run,
            )

        # Persist incrementally into Supabase PostgreSQL / PostGIS
        return self._persist_to_postgis(
            job_id=job_id,
            source_key=source_key,
            fetch_result=fetch_result,
            validated=valid_stations,
            import_errors=import_errors,
            triggered_by=triggered_by,
        )

    def _persist_to_postgis(
        self,
        job_id: str,
        source_key: str,
        fetch_result: ProviderFetchResult,
        validated: list[tuple[NormalizedStation, Any]],
        import_errors: list[dict[str, Any]],
        triggered_by: str,
    ) -> ImportRunSummary:
        inserted = 0
        updated = 0
        quarantined = 0
        duplicates_flagged = 0
        now_iso = datetime.now(timezone.utc).isoformat()

        with self.db_client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.station_import_jobs
                      (id, source_key, status, records_fetched, started_at, triggered_by)
                    VALUES (%s, %s, 'running', %s, %s, %s)
                    """,
                    (job_id, source_key, len(fetch_result.stations), now_iso, triggered_by),
                )

                for st, val in validated:
                    if st.lat is None or st.lng is None or not val.valid:
                        quarantined += 1
                        continue

                    region = val.normalized_region
                    state_name = region.name if region else st.state
                    state_code = region.code if region else st.state_code
                    city_name = val.normalized_city or st.city
                    pincode = val.extracted_pincode or st.pincode

                    # Check existing station within ~150m via PostGIS ST_DWithin
                    cur.execute(
                        """
                        SELECT s.id, s.name, COALESCE(o.name, '') AS operator_name, s.address,
                               s.latitude AS lat, s.longitude AS lng,
                               COALESCE(ss.source_key, '') AS source_key,
                               COALESCE(ss.source_record_id, '') AS source_record_id
                        FROM public.charging_stations s
                        LEFT JOIN public.operators o ON o.id = s.operator_id
                        LEFT JOIN public.station_sources ss
                          ON ss.station_id = s.id AND ss.source_key = %s
                        WHERE ST_DWithin(
                            s.location_geog,
                            ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                            150
                        )
                        LIMIT 25
                        """,
                        (source_key, st.lng, st.lat),
                    )
                    nearby_rows = cur.fetchall()
                    candidates = [
                        StationMatchCandidate(
                            id=str(r["id"]),
                            name=str(r["name"]),
                            operator_name=str(r["operator_name"]),
                            address=str(r["address"] or ""),
                            lat=float(r["lat"]),
                            lng=float(r["lng"]),
                            source_key=str(r["source_key"]),
                            source_record_id=str(r["source_record_id"]),
                        )
                        for r in nearby_rows
                    ]

                    decision = evaluate_station_duplicate(
                        incoming_name=st.name,
                        incoming_operator=st.operator_name,
                        incoming_address=st.address,
                        incoming_lat=st.lat,
                        incoming_lng=st.lng,
                        incoming_connectors=[c.connector_type for c in st.connectors],
                        incoming_source_key=source_key,
                        incoming_source_record_id=st.source_record_id,
                        existing_candidates=candidates,
                    )

                    op_id = _deterministic_operator_uuid(st.operator_name)
                    cur.execute(
                        """
                        INSERT INTO public.operators (id, name, code)
                        VALUES (%s, %s, %s)
                        ON CONFLICT (name) DO NOTHING
                        """,
                        (op_id, st.operator_name, st.operator_name.upper()[:24]),
                    )
                    cur.execute("SELECT id FROM public.operators WHERE name = %s", (st.operator_name,))
                    op_row = cur.fetchone()
                    resolved_op_id = str(op_row["id"]) if op_row else op_id

                    station_id = (
                        decision.matched_station_id
                        if decision.action == "merge" and decision.matched_station_id
                        else _deterministic_station_uuid(source_key, st.source_record_id)
                    )

                    connector_types = sorted({c.connector_type for c in st.connectors})
                    max_kw = max((c.max_power_kw or 0.0 for c in st.connectors), default=0.0)
                    has_ac = any(c.current_type == "AC" for c in st.connectors)
                    has_dc = any(c.current_type == "DC" for c in st.connectors)

                    if decision.action == "merge":
                        cur.execute(
                            """
                            UPDATE public.charging_stations
                            SET last_synced_at = NOW(),
                                updated_at = NOW()
                            WHERE id = %s
                            """,
                            (station_id,),
                        )
                        updated += 1
                    else:
                        cur.execute(
                            """
                            INSERT INTO public.charging_stations (
                              id, external_id, operator_id, name, address, city, district,
                              state, state_code, pincode, latitude, longitude, ownership,
                              access_type, operating_hours, pricing_text, pricing_verified,
                              availability_mode, verification_status, location_quality,
                              is_map_valid, is_active, has_ac, has_dc, max_power_kw_cached,
                              connector_types_cached, primary_source_key, source_updated_at, last_synced_at
                            )
                            VALUES (
                              %s, %s, %s, %s, %s, %s, %s,
                              %s, %s, %s, %s, %s, %s,
                              %s, %s, %s, %s,
                              %s, %s, %s,
                              %s, TRUE, %s, %s, %s,
                              %s, %s, %s, NOW()
                            )
                            ON CONFLICT (external_id) DO UPDATE SET
                              name = EXCLUDED.name,
                              address = EXCLUDED.address,
                              city = EXCLUDED.city,
                              district = EXCLUDED.district,
                              state = EXCLUDED.state,
                              state_code = EXCLUDED.state_code,
                              pincode = EXCLUDED.pincode,
                              latitude = EXCLUDED.latitude,
                              longitude = EXCLUDED.longitude,
                              location_quality = EXCLUDED.location_quality,
                              is_map_valid = EXCLUDED.is_map_valid,
                              has_ac = EXCLUDED.has_ac,
                              has_dc = EXCLUDED.has_dc,
                              max_power_kw_cached = EXCLUDED.max_power_kw_cached,
                              connector_types_cached = EXCLUDED.connector_types_cached,
                              last_synced_at = NOW(),
                              updated_at = NOW()
                            """,
                            (
                                station_id,
                                f"{source_key}:{st.source_record_id}",
                                resolved_op_id,
                                st.name,
                                st.address,
                                city_name,
                                st.district,
                                state_name,
                                state_code,
                                pincode,
                                st.lat,
                                st.lng,
                                st.ownership,
                                st.access_type,
                                st.operating_hours,
                                st.pricing_text,
                                st.pricing_verified,
                                st.availability_mode,
                                st.verification_status,
                                val.location_quality,
                                val.is_map_valid,
                                has_ac,
                                has_dc,
                                max_kw,
                                ", ".join(connector_types),
                                source_key,
                                st.source_updated_at or None,
                            ),
                        )
                        inserted += 1

                    raw_hash = hashlib.sha256(
                        json.dumps(st.raw_payload, sort_keys=True, default=str).encode("utf-8")
                    ).hexdigest()
                    cur.execute(
                        """
                        INSERT INTO public.station_sources (
                          station_id, source_key, source_name, source_record_id,
                          source_url, license_name, raw_payload_hash, last_imported_at
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                        ON CONFLICT (source_key, source_record_id) DO UPDATE SET
                          raw_payload_hash = EXCLUDED.raw_payload_hash,
                          last_imported_at = NOW()
                        """,
                        (
                            station_id,
                            source_key,
                            st.source_name,
                            st.source_record_id,
                            st.source_url,
                            st.license_name,
                            raw_hash,
                        ),
                    )

                    if decision.action == "review_candidate" and decision.matched_station_id:
                        cur.execute(
                            """
                            INSERT INTO public.station_duplicate_candidates
                              (station_a_id, station_b_id, distance_meters, similarity_score, status)
                            VALUES (%s, %s, %s, %s, 'pending')
                            ON CONFLICT (station_a_id, station_b_id) DO NOTHING
                            """,
                            (
                                min(station_id, decision.matched_station_id),
                                max(station_id, decision.matched_station_id),
                                decision.distance_meters,
                                decision.confidence_score,
                            ),
                        )
                        duplicates_flagged += 1

                for err in import_errors[:500]:
                    cur.execute(
                        """
                        INSERT INTO public.station_import_errors
                          (job_id, source_key, source_record_id, error_code, error_message)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (
                            job_id,
                            source_key,
                            err.get("source_record_id"),
                            err["error_code"],
                            err["error_message"],
                        ),
                    )

                final_status = "succeeded" if quarantined == 0 and not import_errors else "partial"
                cur.execute(
                    """
                    UPDATE public.station_import_jobs
                    SET status = %s,
                        records_inserted = %s,
                        records_updated = %s,
                        records_quarantined = %s,
                        duplicates_flagged = %s,
                        finished_at = NOW()
                    WHERE id = %s
                    """,
                    (final_status, inserted, updated, quarantined, duplicates_flagged, job_id),
                )
                conn.commit()

        return ImportRunSummary(
            job_id=job_id,
            source_key=source_key,
            status=final_status,
            records_fetched=len(fetch_result.stations),
            records_inserted=inserted,
            records_updated=updated,
            records_quarantined=quarantined,
            duplicates_flagged=duplicates_flagged,
            errors=import_errors[:50],
            message=f"Completed PostGIS import for {source_key}: inserted={inserted}, updated={updated}, quarantined={quarantined}.",
        )
