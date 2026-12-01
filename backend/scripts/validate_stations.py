#!/usr/bin/env python3
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.integrations.bee_provider import BeeEvYatraProvider
from app.services.station_validation import validate_station_record


def main() -> int:
    cache_dir = Path(".data_cache")
    provider = BeeEvYatraProvider()
    res = provider.fetch_all(cache_dir=cache_dir, prefer_live_api=False)
    reason_counts: Counter[str] = Counter()
    valid_count = 0
    quarantined_count = 0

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
        if val.is_map_valid:
            valid_count += 1
        else:
            quarantined_count += 1
            for code in (val.errors + val.warnings) or ["SUSPECT_COORDINATE"]:
                reason_counts[code] += 1

    print(
        json.dumps(
            {
                "source_key": res.source_key,
                "status": res.status,
                "total_records": len(res.stations),
                "valid_map_stations": valid_count,
                "quarantined_records": quarantined_count,
                "source_overflow_rejects": len(res.rejected_records),
                "quarantine_reasons": dict(reason_counts),
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
