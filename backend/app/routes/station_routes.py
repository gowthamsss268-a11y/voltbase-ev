from __future__ import annotations

from typing import Any

from flask import Blueprint, jsonify, request

from ..db.supabase_client import DatabaseClient
from ..services.coverage_service import get_national_coverage_report
from ..services.geographic_service import INDIAN_STATES_AND_UTS
from ..services.station_validation import CONNECTOR_CANONICAL_MAP

station_bp = Blueprint("stations", __name__, url_prefix="/api/v1")


def _parse_bool(raw: Any, default: bool = False) -> bool:
    if raw is None:
        return default
    return str(raw).strip().lower() in ("1", "true", "yes")


@station_bp.get("/stations")
def list_stations():
    client = DatabaseClient()
    search = request.args.get("search", "").strip()
    state = request.args.get("state", "").strip()
    city = request.args.get("city", "").strip()
    connector_type = request.args.get("connectorType", "").strip()
    operator_name = request.args.get("operator", "").strip()
    include_unverified = _parse_bool(request.args.get("includeUnverified"), default=False)
    limit = min(max(int(request.args.get("limit", 100)), 1), 1000)

    stations = client.query_stations_viewport(
        north=37.6,
        south=6.4,
        east=97.6,
        west=68.0,
        search=search,
        state=state,
        city=city,
        connector_type=connector_type,
        operator_name=operator_name,
        include_unverified=include_unverified,
        limit=limit,
    )
    return jsonify({"stations": stations, "count": len(stations)})


@station_bp.get("/stations/viewport")
def stations_in_viewport():
    client = DatabaseClient()
    try:
        north = float(request.args.get("north", 37.6))
        south = float(request.args.get("south", 6.4))
        east = float(request.args.get("east", 97.6))
        west = float(request.args.get("west", 68.0))
    except ValueError:
        return jsonify({"error": "Invalid viewport bounding box coordinates."}), 400

    limit = min(max(int(request.args.get("limit", 500)), 1), 2500)
    stations = client.query_stations_viewport(
        north=north,
        south=south,
        east=east,
        west=west,
        search=request.args.get("search", "").strip(),
        state=request.args.get("state", "").strip(),
        city=request.args.get("city", "").strip(),
        connector_type=request.args.get("connectorType", "").strip(),
        operator_name=request.args.get("operator", "").strip(),
        include_unverified=_parse_bool(request.args.get("includeUnverified"), default=False),
        limit=limit,
    )
    return jsonify({"stations": stations, "totalCount": len(stations)})


@station_bp.get("/stations/nearby")
def nearby_stations():
    client = DatabaseClient()
    try:
        lat = float(request.args.get("lat", ""))
        lng = float(request.args.get("lng", ""))
        radius_km = float(request.args.get("radiusKm", 25))
    except ValueError:
        return jsonify({"error": "Valid numeric lat, lng, and radiusKm parameters are required."}), 400

    limit = min(max(int(request.args.get("limit", 50)), 1), 500)
    stations = client.query_nearby_stations(lat=lat, lng=lng, radius_km=radius_km, limit=limit)
    return jsonify({"stations": stations, "count": len(stations)})


@station_bp.get("/stations/<station_id>")
def get_station_detail(station_id: str):
    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT s.*, COALESCE(o.name, '') AS operator_name
                    FROM public.charging_stations s
                    LEFT JOIN public.operators o ON o.id = s.operator_id
                    WHERE s.id::text = %s OR s.external_id = %s
                    LIMIT 1
                    """,
                    (station_id, station_id),
                )
                row = cur.fetchone()
                if not row:
                    return jsonify({"error": "Station not found."}), 404
                return jsonify({"station": dict(row)})

    with client.get_sqlite_connection() as conn:
        row = conn.execute(
            "SELECT * FROM stations WHERE id = ? OR external_id = ? LIMIT 1",
            (station_id, station_id),
        ).fetchone()
        if not row:
            return jsonify({"error": "Station not found."}), 404
        return jsonify({"station": dict(row)})


@station_bp.get("/states")
def list_indian_states():
    report = get_national_coverage_report()
    return jsonify(
        {
            "statesAndUts": report["regions"],
            "totalStatesAndUts": len(INDIAN_STATES_AND_UTS),
            "statesCovered": report["states_and_uts_covered"],
        }
    )


@station_bp.get("/cities")
def list_cities():
    state = request.args.get("state", "").strip()
    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT city, state, COUNT(*) AS station_count
                    FROM public.charging_stations
                    WHERE is_active = TRUE AND is_map_valid = TRUE AND verification_status = 'verified'
                      AND (%s = '' OR LOWER(state) = LOWER(%s))
                      AND city != ''
                    GROUP BY city, state
                    ORDER BY station_count DESC, city ASC
                    LIMIT 250
                    """,
                    (state, state),
                )
                return jsonify({"cities": [dict(r) for r in cur.fetchall()]})

    with client.get_sqlite_connection() as conn:
        rows = conn.execute(
            """
            SELECT city, state, COUNT(*) AS station_count
            FROM stations
            WHERE is_active = 1 AND location_quality = 'ok' AND verification_status = 'verified'
              AND (? = '' OR LOWER(state) = LOWER(?))
              AND city != ''
            GROUP BY city, state
            ORDER BY station_count DESC, city ASC
            LIMIT 250
            """,
            (state, state),
        ).fetchall()
        return jsonify({"cities": [dict(r) for r in rows]})


@station_bp.get("/operators")
def list_operators():
    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT o.id, o.name, o.code, COUNT(s.id) AS station_count
                    FROM public.operators o
                    JOIN public.charging_stations s ON s.operator_id = o.id
                    WHERE s.is_active = TRUE AND s.is_map_valid = TRUE AND s.verification_status = 'verified'
                    GROUP BY o.id, o.name, o.code
                    ORDER BY station_count DESC, o.name ASC
                    LIMIT 200
                    """
                )
                return jsonify({"operators": [dict(r) for r in cur.fetchall()]})

    with client.get_sqlite_connection() as conn:
        rows = conn.execute(
            """
            SELECT operator_name AS name, COUNT(*) AS station_count
            FROM stations
            WHERE is_active = 1 AND location_quality = 'ok' AND verification_status = 'verified'
            GROUP BY operator_name
            ORDER BY station_count DESC, operator_name ASC
            LIMIT 200
            """
        ).fetchall()
        return jsonify({"operators": [dict(r) for r in rows]})


@station_bp.get("/connectors")
def list_connector_standards():
    canonical = sorted({v[0]: {"connectorType": v[0], "currentType": v[1]} for v in CONNECTOR_CANONICAL_MAP.values()}.values(), key=lambda x: x["connectorType"])
    return jsonify({"connectors": canonical})
