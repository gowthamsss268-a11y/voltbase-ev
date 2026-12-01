from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.geographic_service import (
    INDIAN_STATES_AND_UTS,
    haversine_km,
    normalize_city_name,
    normalize_indian_region,
)
from app.services.station_validation import (
    extract_indian_pincode,
    standardize_connector_type,
    validate_india_coordinate,
    validate_station_record,
)


class ValidationAndGeographyTests(unittest.TestCase):
    def test_all_36_states_and_uts_present(self) -> None:
        states = [r for r in INDIAN_STATES_AND_UTS if r.region_type == "state"]
        uts = [r for r in INDIAN_STATES_AND_UTS if r.region_type == "ut"]
        self.assertEqual(len(states), 28)
        self.assertEqual(len(uts), 8)
        self.assertEqual(len(INDIAN_STATES_AND_UTS), 36)

    def test_state_and_city_alias_normalization(self) -> None:
        self.assertEqual(normalize_indian_region("NCT of Delhi").name, "Delhi")
        self.assertEqual(normalize_indian_region("Orissa").name, "Odisha")
        self.assertEqual(normalize_indian_region("Dadra & Nagar Haveli").code, "DN")
        self.assertEqual(normalize_indian_region(None, "IN-TS").name, "Telangana")
        self.assertEqual(normalize_city_name("Bangalore"), "Bengaluru")
        self.assertEqual(normalize_city_name("Gurgaon"), "Gurugram")

    def test_coordinate_validation_rules(self) -> None:
        self.assertEqual(validate_india_coordinate(28.6139, 77.2090)[:2], (True, "ok"))
        self.assertEqual(validate_india_coordinate(0.0, 0.0)[:2], (False, "rejected"))
        self.assertEqual(validate_india_coordinate(28.5, 28.5)[:2], (False, "suspect"))
        self.assertEqual(validate_india_coordinate("#####", 77.2)[:2], (False, "rejected"))
        self.assertEqual(validate_india_coordinate(51.5, -0.12)[:2], (False, "suspect"))

    def test_connector_and_pincode_standardization(self) -> None:
        self.assertEqual(standardize_connector_type("CCS_2"), ("CCS2", "DC"))
        self.assertEqual(standardize_connector_type("TYPE2"), ("Type 2", "AC"))
        self.assertEqual(standardize_connector_type("BHARAT_DC"), ("Bharat DC-001", "DC"))
        self.assertEqual(extract_indian_pincode("Sector 18, Gurugram 122015, Haryana"), "122015")

    def test_station_record_validation(self) -> None:
        res = validate_station_record(
            {
                "name": "Tata Power Connaught Place Hub",
                "operator_name": "Tata Power",
                "state": "NCT of Delhi",
                "city": "New Delhi",
                "address": "Connaught Place, New Delhi 110001",
                "lat": 28.6315,
                "lng": 77.2167,
            }
        )
        self.assertTrue(res.valid)
        self.assertTrue(res.is_map_valid)
        self.assertEqual(res.normalized_region.name, "Delhi")
        self.assertEqual(res.extracted_pincode, "110001")

    def test_haversine_distance_reasonable(self) -> None:
        km = haversine_km(28.6139, 77.2090, 19.0760, 72.8777)
        self.assertTrue(1100 < km < 1200)


if __name__ == "__main__":
    unittest.main()
