#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services.station_import_service import StationImportService


def main() -> int:
    parser = argparse.ArgumentParser(description="Run VoltPath India EV charging station import pipeline.")
    parser.add_argument(
        "--source",
        choices=["bee_ev_yatra", "open_charge_map", "osm_odbl_supplement", "osm_overpass"],
        default="bee_ev_yatra",
        help="Provider source key to ingest.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Validate & dry-run without writing DB changes.")
    parser.add_argument("--cache-dir", default=".data_cache", help="Directory containing cached datasets.")
    args = parser.parse_args()

    service = StationImportService()
    summary = service.run_import(
        source_key=args.source,
        cache_dir=Path(args.cache_dir),
        dry_run=args.dry_run,
        triggered_by="cli",
    )
    print(
        json.dumps(
            {
                "job_id": summary.job_id,
                "source_key": summary.source_key,
                "status": summary.status,
                "dry_run": summary.dry_run,
                "records_fetched": summary.records_fetched,
                "records_inserted": summary.records_inserted,
                "records_updated": summary.records_updated,
                "records_quarantined": summary.records_quarantined,
                "duplicates_flagged": summary.duplicates_flagged,
                "sample_errors": summary.errors[:5],
                "message": summary.message,
            },
            indent=2,
        )
    )
    return 0 if summary.status in ("succeeded", "partial") else 1


if __name__ == "__main__":
    raise SystemExit(main())
