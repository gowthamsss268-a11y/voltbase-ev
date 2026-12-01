from __future__ import annotations

import os
from dataclasses import dataclass


def _normalize_supabase_url(raw: str) -> str:
    cleaned = raw.strip().rstrip("/")
    if cleaned.endswith("/rest/v1"):
        cleaned = cleaned[: -len("/rest/v1")]
    return cleaned


@dataclass(frozen=True)
class Settings:
    supabase_url: str = _normalize_supabase_url(os.getenv("SUPABASE_URL", ""))
    supabase_publishable_key: str = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or ""
    ).strip()
    supabase_service_role_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    database_url: str = os.getenv("DATABASE_URL", "").strip()
    open_charge_map_api_key: str = os.getenv("OPEN_CHARGE_MAP_API_KEY", "").strip()
    bee_ev_yatra_api_url: str = os.getenv("BEE_EV_YATRA_API_URL", "").strip()
    bee_ev_yatra_api_key: str = os.getenv("BEE_EV_YATRA_API_KEY", "").strip()
    overpass_api_url: str = os.getenv(
        "OVERPASS_API_URL", "https://overpass-api.de/api/interpreter"
    ).strip()
    ocpi_partner_base_url: str = os.getenv("OCPI_PARTNER_BASE_URL", "").strip()
    ocpi_partner_token: str = os.getenv("OCPI_PARTNER_TOKEN", "").strip()
    admin_api_token: str = os.getenv("ADMIN_API_TOKEN", "").strip()
    flask_secret_key: str = os.getenv("FLASK_SECRET_KEY", "").strip()
    sqlite_fallback_path: str = os.getenv("VOLTPATH_SQLITE_PATH", "voltpath.db").strip()

    @property
    def is_postgres_configured(self) -> bool:
        return bool(self.database_url)

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def is_supabase_auth_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_publishable_key)


def get_settings() -> Settings:
    return Settings(
        supabase_url=_normalize_supabase_url(os.getenv("SUPABASE_URL", "")),
        supabase_publishable_key=(
            os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or ""
        ).strip(),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        database_url=os.getenv("DATABASE_URL", "").strip(),
        open_charge_map_api_key=os.getenv("OPEN_CHARGE_MAP_API_KEY", "").strip(),
        bee_ev_yatra_api_url=os.getenv("BEE_EV_YATRA_API_URL", "").strip(),
        bee_ev_yatra_api_key=os.getenv("BEE_EV_YATRA_API_KEY", "").strip(),
        overpass_api_url=os.getenv(
            "OVERPASS_API_URL", "https://overpass-api.de/api/interpreter"
        ).strip(),
        ocpi_partner_base_url=os.getenv("OCPI_PARTNER_BASE_URL", "").strip(),
        ocpi_partner_token=os.getenv("OCPI_PARTNER_TOKEN", "").strip(),
        admin_api_token=os.getenv("ADMIN_API_TOKEN", "").strip(),
        flask_secret_key=os.getenv("FLASK_SECRET_KEY", "").strip(),
        sqlite_fallback_path=os.getenv("VOLTPATH_SQLITE_PATH", "voltpath.db").strip(),
    )
