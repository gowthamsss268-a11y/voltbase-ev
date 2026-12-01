from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import Any, Optional

from ..db.supabase_client import DatabaseClient
from ..integrations.bee_provider import BeeEvYatraProvider
from .geographic_service import INDIAN_STATES_AND_UTS, normalize_indian_region
from .station_validation import validate_station_record


def compute_coverage_from_sqlite(db_client: DatabaseClient) -> Optional[dict[str, Any]]:
    sqlite_path = Path(db_client.settings.sqlite_fallback_path)
    if not sqlite_path.exists():
        return None

    with db_client.get_sqlite_connection() as conn:
        rows = conn.execute(
            """
            SELECT state, state_code, district, is_active, location_quality, verification_status,
                   has_dc, has_ac, supports_voltpath_booking
            FROM stations
            """
        ).fetchall()

    if not rows:
        return None

    by_code: dict[str, dict[str, Any]] = {
        r.code: {
            "code": r.code,
            "iso": r.iso,
            "name": r.name,
            "region_type": r.region_type,
            "verified_stations": 0,
            "valid_stations": 0,
            "suspect_coords": 0,
            "dc_stations": 0,
            "ac_stations": 0,
            "bookable_stations": 0,
            "districts": set(),
        }
        for r in INDIAN_STATES_AND_UTS
    }

    for row in rows:
        region = normalize_indian_region(row["state"], row["state_code"])
        if not region:
            continue
        bucket = by_code[region.code]
        if row["is_active"] == 1 and row["location_quality"] == "ok":
            bucket["valid_stations"] += 1
            if row["verification_status"] == "verified":
                bucket["verified_stations"] += 1
            if row["has_dc"] == 1:
                bucket["dc_stations"] += 1
            if row["has_ac"] == 1:
                bucket["ac_stations"] += 1
            if row["supports_voltpath_booking"] == 1:
                bucket["bookable_stations"] += 1
            if row["district"]:
                bucket["districts"].add(str(row["district"]).strip())
        elif row["location_quality"] != "ok":
            bucket["suspect_coords"] += 1

    regions_list = []
    for item in by_code.values():
        regions_list.append(
            {
                "code": item["code"],
                "iso": item["iso"],
                "name": item["name"],
                "region_type": item["region_type"],
                "verified_stations": item["verified_stations"],
                "valid_stations": item["valid_stations"],
                "suspect_coords": item["suspect_coords"],
                "dc_stations": item["dc_stations"],
                "ac_stations": item["ac_stations"],
                "bookable_stations": item["bookable_stations"],
                "districts_covered": len(item["districts"]),
            }
        )

    regions_list.sort(key=lambda x: (-x["verified_stations"], x["name"]))
    states_with_data = sum(1 for r in regions_list if r["valid_stations"] > 0)
    return {
        "source": "sqlite_database",
        "total_records": len(rows),
        "valid_stations": sum(r["valid_stations"] for r in regions_list),
        "verified_stations": sum(r["verified_stations"] for r in regions_list),
        "suspect_coords": sum(r["suspect_coords"] for r in regions_list),
        "states_and_uts_covered": states_with_data,
        "total_states_and_uts": len(INDIAN_STATES_AND_UTS),
        "regions": regions_list,
    }


def compute_coverage_from_postgres(db_client: DatabaseClient) -> dict[str, Any]:
    with db_client.get_pg_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.get_india_state_coverage()")
            regions = [dict(r) for r in cur.fetchall()]

    states_with_data = sum(1 for r in regions if (r.get("valid_stations") or 0) > 0)
    return {
        "source": "supabase_postgis",
        "valid_stations": sum(int(r.get("valid_stations") or 0) for r in regions),
        "verified_stations": sum(int(r.get("verified_stations") or 0) for r in regions),
        "suspect_coords": sum(int(r.get("suspect_coords") or 0) for r in regions),
        "states_and_uts_covered": states_with_data,
        "total_states_and_uts": len(INDIAN_STATES_AND_UTS),
        "regions": regions,
    }


def compute_coverage_from_cache(cache_dir: Optional[Path] = None) -> dict[str, Any]:
    provider = BeeEvYatraProvider()
    res = provider.fetch_all(cache_dir=cache_dir, prefer_live_api=False)
    by_code: dict[str, dict[str, Any]] = {
        r.code: {
            "code": r.code,
            "iso": r.iso,
            "name": r.name,
            "region_type": r.region_type,
            "valid_stations": 0,
            "suspect_coords": 0,
            "dc_stations": 0,
            "ac_stations": 0,
            "connectors": 0,
            "districts": set(),
            "operators": defaultdict(int),
        }
        for r in INDIAN_STATES_AND_UTS
    }

    for st in res.stations:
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
        region = val.normalized_region or normalize_indian_region(st.state, st.state_code)
        if not region:
            continue
        bucket = by_code[region.code]
        if val.is_map_valid:
            bucket["valid_stations"] += 1
            if any(c.current_type == "DC" for c in st.connectors):
                bucket["dc_stations"] += 1
            if any(c.current_type == "AC" for c in st.connectors):
                bucket["ac_stations"] += 1
            bucket["connectors"] += len(st.connectors)
            if st.district:
                bucket["districts"].add(st.district)
            bucket["operators"][st.operator_name] += 1
        else:
            bucket["suspect_coords"] += 1

    regions_list = []
    for item in by_code.values():
        regions_list.append(
            {
                "code": item["code"],
                "iso": item["iso"],
                "name": item["name"],
                "region_type": item["region_type"],
                "valid_stations": item["valid_stations"],
                "suspect_coords": item["suspect_coords"],
                "dc_stations": item["dc_stations"],
                "ac_stations": item["ac_stations"],
                "connectors": item["connectors"],
                "districts_covered": len(item["districts"]),
            }
        )
    regions_list.sort(key=lambda x: (-x["valid_stations"], x["name"]))
    return {
        "source": "bee_snapshot_cache",
        "snapshot_status": res.status,
        "total_records": len(res.stations),
        "valid_stations": sum(r["valid_stations"] for r in regions_list),
        "suspect_coords": sum(r["suspect_coords"] for r in regions_list),
        "rejected_source_rows": len(res.rejected_records),
        "states_and_uts_covered": sum(1 for r in regions_list if r["valid_stations"] > 0),
        "total_states_and_uts": len(INDIAN_STATES_AND_UTS),
        "regions": regions_list,
    }


def get_national_coverage_report(
    db_client: Optional[DatabaseClient] = None,
    cache_dir: Optional[Path] = None,
) -> dict[str, Any]:
    client = db_client or DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        return compute_coverage_from_postgres(client)
    sqlite_cov = compute_coverage_from_sqlite(client)
    if sqlite_cov and sqlite_cov["total_records"] > 100:
        return sqlite_cov
    return compute_coverage_from_cache(cache_dir=cache_dir)
