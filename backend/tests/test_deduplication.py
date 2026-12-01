from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.station_deduplication import (
    StationMatchCandidate,
    evaluate_station_duplicate,
)


class DeduplicationTests(unittest.TestCase):
    def test_exact_provider_id_merges(self) -> None:
        existing = [
            StationMatchCandidate(
                id="st-1",
                name="Statiq Cyber Hub",
                operator_name="Statiq",
                address="DLF CyberHub, Gurugram",
                lat=28.4950,
                lng=77.0890,
                source_key="bee_ev_yatra",
                source_record_id="BEE-1001",
            )
        ]
        dec = evaluate_station_duplicate(
            incoming_name="Statiq Cyber Hub",
            incoming_operator="Statiq",
            incoming_address="DLF CyberHub, Gurugram",
            incoming_lat=28.4950,
            incoming_lng=77.0890,
            incoming_connectors=["CCS2"],
            incoming_source_key="bee_ev_yatra",
            incoming_source_record_id="BEE-1001",
            existing_candidates=existing,
        )
        self.assertEqual(dec.action, "merge")
        self.assertEqual(dec.matched_station_id, "st-1")
        self.assertEqual(dec.confidence_score, 1.0)

    def test_colocated_different_operators_not_auto_merged(self) -> None:
        existing = [
            StationMatchCandidate(
                id="st-2",
                name="Tata Power Mall Charger",
                operator_name="Tata Power",
                address="Select Citywalk Saket, New Delhi",
                lat=28.5286,
                lng=77.2190,
                source_key="bee_ev_yatra",
                source_record_id="BEE-2002",
            )
        ]
        dec = evaluate_station_duplicate(
            incoming_name="Zeon Charging Saket",
            incoming_operator="Zeon Charging",
            incoming_address="Select Citywalk Saket, New Delhi",
            incoming_lat=28.5287,
            incoming_lng=77.2191,
            incoming_connectors=["CCS2"],
            incoming_source_key="open_charge_map",
            incoming_source_record_id="OCM-999",
            existing_candidates=existing,
        )
        self.assertNotEqual(dec.action, "merge")

    def test_same_operator_same_site_across_providers_merges(self) -> None:
        existing = [
            StationMatchCandidate(
                id="st-3",
                name="Tata Power Phoenix Marketcity",
                operator_name="Tata Power",
                address="Whitefield Main Rd, Bengaluru",
                lat=12.9968,
                lng=77.6964,
                source_key="bee_ev_yatra",
                source_record_id="BEE-3003",
            )
        ]
        dec = evaluate_station_duplicate(
            incoming_name="Tata Power Phoenix Marketcity EV Hub",
            incoming_operator="Tata Power",
            incoming_address="Whitefield Main Rd, Bengaluru",
            incoming_lat=12.99685,
            incoming_lng=77.69642,
            incoming_connectors=["CCS2"],
            incoming_source_key="open_charge_map",
            incoming_source_record_id="OCM-555",
            existing_candidates=existing,
        )
        self.assertEqual(dec.action, "merge")
        self.assertEqual(dec.matched_station_id, "st-3")


if __name__ == "__main__":
    unittest.main()
