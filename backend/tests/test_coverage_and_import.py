from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.coverage_service import compute_coverage_from_cache
from app.services.station_import_service import StationImportService


class CoverageAndImportTests(unittest.TestCase):
    def test_cached_bee_dataset_covers_all_36_states_and_uts(self) -> None:
        cache_dir = Path(".data_cache")
        if not (cache_dir / "bee_oct2025_stations.json").exists():
            self.skipTest("Cached BEE dataset not present in environment.")

        report = compute_coverage_from_cache(cache_dir=cache_dir)
        self.assertEqual(report["total_states_and_uts"], 36)
        self.assertEqual(report["states_and_uts_covered"], 36)
        self.assertGreater(report["valid_stations"], 28500)
        self.assertGreater(report["suspect_coords"], 0)

    def test_import_dry_run_on_cached_bee_dataset(self) -> None:
        cache_dir = Path(".data_cache")
        if not (cache_dir / "bee_oct2025_stations.json").exists():
            self.skipTest("Cached BEE dataset not present in environment.")

        svc = StationImportService()
        summary = svc.run_import(
            source_key="bee_ev_yatra",
            cache_dir=cache_dir,
            dry_run=True,
            prefer_live_api=False,
        )
        self.assertEqual(summary.records_fetched, 29184)
        self.assertGreater(summary.records_inserted, 28500)
        self.assertGreater(summary.records_quarantined, 100)


if __name__ == "__main__":
    unittest.main()
