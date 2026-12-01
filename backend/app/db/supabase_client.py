from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any, Optional

from ..config import Settings, get_settings

try:
    import psycopg  # type: ignore
    from psycopg.rows import dict_row  # type: ignore
except ImportError:  # pragma: no cover - optional runtime dependency
    psycopg = None
    dict_row = None

try:
    from supabase import create_client  # type: ignore
except ImportError:  # pragma: no cover - optional runtime dependency
    create_client = None


class DatabaseClient:
    """
    Unified data-access gateway targeting Supabase PostgreSQL/PostGIS in production
    and supporting read/write inspection against local voltpath.db when PostgreSQL
    credentials are not yet configured.
    """

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    @property
    def backend_mode(self) -> str:
        if self.settings.is_postgres_configured and psycopg is not None:
            return "supabase_postgis"
        return "sqlite_fallback"

    def get_supabase_sdk(self) -> Any:
        if not self.settings.is_supabase_configured or create_client is None:
            return None
        return create_client(self.settings.supabase_url, self.settings.supabase_service_role_key)

    def get_pg_connection(self) -> Any:
        if not self.settings.is_postgres_configured or psycopg is None:
            raise RuntimeError("DATABASE_URL or psycopg driver is not configured.")
        return psycopg.connect(self.settings.database_url, row_factory=dict_row)

    def get_sqlite_connection(self) -> sqlite3.Connection:
        db_path = Path(self.settings.sqlite_fallback_path)
        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def query_stations_viewport(
        self,
        north: float,
        south: float,
        east: float,
        west: float,
        search: str = "",
        state: str = "",
        city: str = "",
        connector_type: str = "",
        operator_name: str = "",
        include_unverified: bool = False,
        limit: int = 500,
    ) -> list[dict[str, Any]]:
        safe_limit = min(max(int(limit), 1), 2500)
        if self.backend_mode == "supabase_postgis":
            with self.get_pg_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT * FROM public.get_stations_in_viewport(
                            %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                        )
                        """,
                        (
                            north,
                            south,
                            east,
                            west,
                            search or None,
                            state or None,
                            city or None,
                            connector_type or None,
                            operator_name or None,
                            bool(include_unverified),
                            safe_limit,
                        ),
                    )
                    return [dict(r) for r in cur.fetchall()]

        if not Path(self.settings.sqlite_fallback_path).exists():
            return []

        clauses = [
            "is_active = 1",
            "location_quality = 'ok'",
            "lat BETWEEN ? AND ?",
            "lng BETWEEN ? AND ?",
        ]
        params: list[Any] = [south, north, west, east]
        if not include_unverified:
            clauses.append("verification_status = 'verified'")
        if state:
            clauses.append("LOWER(state) = LOWER(?)")
            params.append(state.strip())
        if city:
            clauses.append("LOWER(city) = LOWER(?)")
            params.append(city.strip())
        if connector_type:
            clauses.append("LOWER(connector_types_cached) LIKE LOWER(?)")
            params.append(f"%{connector_type.strip()}%")
        if operator_name:
            clauses.append("LOWER(operator_name) LIKE LOWER(?)")
            params.append(f"%{operator_name.strip()}%")
        if search:
            q = f"%{search.strip()}%"
            clauses.append("(name LIKE ? OR city LIKE ? OR state LIKE ? OR pincode LIKE ? OR operator_name LIKE ?)")
            params.extend([q, q, q, q, q])

        params.append(safe_limit)
        sql = f"SELECT * FROM stations WHERE {' AND '.join(clauses)} LIMIT ?"
        with self.get_sqlite_connection() as conn:
            rows = conn.execute(sql, params).fetchall()
            return [dict(r) for r in rows]

    def query_nearby_stations(
        self,
        lat: float,
        lng: float,
        radius_km: float = 25.0,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        safe_limit = min(max(int(limit), 1), 500)
        if self.backend_mode == "supabase_postgis":
            with self.get_pg_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT * FROM public.get_nearby_stations(%s, %s, %s, %s)",
                        (lat, lng, float(radius_km), safe_limit),
                    )
                    return [dict(r) for r in cur.fetchall()]

        if not Path(self.settings.sqlite_fallback_path).exists():
            return []

        lat_delta = radius_km / 111.0
        lng_delta = radius_km / 95.0
        with self.get_sqlite_connection() as conn:
            rows = conn.execute(
                """
                SELECT * FROM stations
                WHERE is_active = 1
                  AND location_quality = 'ok'
                  AND verification_status = 'verified'
                  AND lat BETWEEN ? AND ?
                  AND lng BETWEEN ? AND ?
                LIMIT ?
                """,
                (lat - lat_delta, lat + lat_delta, lng - lng_delta, lng + lng_delta, safe_limit * 4),
            ).fetchall()
            return [dict(r) for r in rows][:safe_limit]
