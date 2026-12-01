from __future__ import annotations

import json
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

from ..config import Settings, get_settings

OCPI_STATUS_MAP: dict[str, str] = {
    "AVAILABLE": "AVAILABLE",
    "CHARGING": "OCCUPIED",
    "BLOCKED": "OUT_OF_SERVICE",
    "INOPERATIVE": "OUT_OF_SERVICE",
    "OUTOFORDER": "OUT_OF_SERVICE",
    "RESERVED": "RESERVED",
    "PLANNED": "UNKNOWN",
    "REMOVED": "OUT_OF_SERVICE",
    "UNKNOWN": "UNKNOWN",
}


@dataclass(frozen=True)
class LiveStatusSnapshot:
    evse_uid: str
    status: str  # AVAILABLE | OCCUPIED | RESERVED | OUT_OF_SERVICE | UNKNOWN | STALE
    freshness_status: str  # LIVE | STALE | UNKNOWN
    reported_at: str
    provider: str


class AuthorisedOperatorProvider:
    source_key = "ocpi_partner"
    source_name = "Authorised OCPI / Partner Operator Feed"

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    @property
    def is_configured(self) -> bool:
        return bool(self.settings.ocpi_partner_base_url and self.settings.ocpi_partner_token)

    def fetch_live_evse_statuses(self, stale_threshold_minutes: int = 15) -> dict[str, Any]:
        if not self.is_configured:
            return {
                "status": "unconfigured",
                "message": "OCPI_PARTNER_BASE_URL / OCPI_PARTNER_TOKEN not configured; static existence only.",
                "missing_env": ["OCPI_PARTNER_BASE_URL", "OCPI_PARTNER_TOKEN"],
                "snapshots": [],
            }

        url = f"{self.settings.ocpi_partner_base_url.rstrip('/')}/locations"
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Token {self.settings.ocpi_partner_token}",
                "Accept": "application/json",
                "User-Agent": "VoltPath-OCPI-Poller/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            locations = payload.get("data") if isinstance(payload, dict) else payload
            snapshots: list[LiveStatusSnapshot] = []
            now = datetime.now(timezone.utc)

            for loc in locations or []:
                for evse in loc.get("evses") or []:
                    uid = str(evse.get("uid") or "").strip()
                    if not uid:
                        continue
                    raw_status = str(evse.get("status") or "UNKNOWN").upper().strip()
                    mapped_status = OCPI_STATUS_MAP.get(raw_status, "UNKNOWN")
                    last_updated = str(evse.get("last_updated") or loc.get("last_updated") or "")

                    freshness = "LIVE"
                    if last_updated:
                        try:
                            parsed = datetime.fromisoformat(last_updated.replace("Z", "+00:00"))
                            age_min = (now - parsed).total_seconds() / 60.0
                            if age_min > stale_threshold_minutes:
                                freshness = "STALE"
                                mapped_status = "STALE"
                        except ValueError:
                            freshness = "UNKNOWN"

                    snapshots.append(
                        LiveStatusSnapshot(
                            evse_uid=uid,
                            status=mapped_status,
                            freshness_status=freshness,
                            reported_at=last_updated or now.isoformat(),
                            provider=self.source_key,
                        )
                    )
            return {"status": "ok", "snapshots": snapshots}
        except Exception as exc:
            return {"status": "error", "message": f"OCPI partner poll failed: {exc}", "snapshots": []}
