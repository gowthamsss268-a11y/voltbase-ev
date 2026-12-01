from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings
from app.integrations.bee_provider import BeeEvYatraProvider
from app.integrations.openchargemap_provider import OpenChargeMapProvider
from app.integrations.operator_provider import OCPI_STATUS_MAP, AuthorisedOperatorProvider
from app.integrations.osm_provider import OsmOverpassProvider


class ProviderAdapterTests(unittest.TestCase):
    def test_bee_provider_reports_missing_live_credentials_honestly(self) -> None:
        empty_settings = Settings(bee_ev_yatra_api_url="", bee_ev_yatra_api_key="")
        provider = BeeEvYatraProvider(empty_settings)
        res = provider.fetch_all(cache_dir=Path(".nonexistent_cache_dir"))
        self.assertEqual(res.status, "unconfigured")
        self.assertIn("BEE_EV_YATRA_API_URL", res.message)

    def test_bee_csv_upload_normalizes_connectors(self) -> None:
        provider = BeeEvYatraProvider(Settings())
        csv_text = (
            "station_id,name,operator,state,city,address,latitude,longitude,standards,max_power_kw\n"
            'BEE-99,IOCL Highway Hub,IOCL,Maharashtra,Pune,"NH48 Wakad Pune 411057",18.591,73.761,CCS2,60\n'
        )
        rows = provider.parse_csv_upload(csv_text)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].state, "Maharashtra")
        self.assertEqual(rows[0].pincode, "411057")
        self.assertEqual(rows[0].connectors[0].connector_type, "CCS2")
        self.assertEqual(rows[0].connectors[0].status, "UNKNOWN")

    def test_open_charge_map_requires_key_and_normalizes_poi(self) -> None:
        ocm_no_key = OpenChargeMapProvider(Settings(open_charge_map_api_key=""))
        res = ocm_no_key.fetch_india_pois()
        self.assertEqual(res.status, "unconfigured")

        sample_poi = [
            {
                "ID": 288801,
                "AddressInfo": {
                    "Title": "Ather Grid Indiranagar",
                    "AddressLine1": "100 Feet Road",
                    "Town": "Bangalore",
                    "StateOrProvince": "Karnataka",
                    "Postcode": "560038",
                    "Latitude": 12.9784,
                    "Longitude": 77.6408,
                },
                "OperatorInfo": {"Title": "Ather Energy"},
                "UsageType": {"Title": "Public"},
                "StatusType": {"IsOperational": True},
                "Connections": [
                    {
                        "ConnectionType": {"Title": "Type 2 (Socket Only)"},
                        "CurrentType": {"Title": "AC (Single-Phase)"},
                        "PowerKW": 7.4,
                        "Quantity": 2,
                    }
                ],
            }
        ]
        normalized = ocm_no_key.normalize_pois(sample_poi)
        self.assertEqual(len(normalized), 1)
        self.assertEqual(normalized[0].city, "Bengaluru")
        self.assertEqual(len(normalized[0].connectors), 2)
        self.assertEqual(normalized[0].connectors[0].connector_type, "Type 2")

    def test_osm_overpass_ql_and_odbl_normalization(self) -> None:
        ql = OsmOverpassProvider.build_overpass_ql(28.4, 76.8, 28.9, 77.35)
        self.assertIn('node["amenity"="charging_station"]', ql)
        osm = OsmOverpassProvider(Settings())
        stations = osm.normalize_overpass_elements(
            [
                {
                    "type": "node",
                    "id": 123456,
                    "lat": 28.6139,
                    "lon": 77.2090,
                    "tags": {
                        "name": "NDMC EV Station",
                        "operator": "EESL",
                        "addr:city": "New Delhi",
                        "addr:state": "Delhi",
                        "socket:ccs": "2",
                    },
                }
            ]
        )
        self.assertEqual(len(stations), 1)
        self.assertEqual(len(stations[0].connectors), 2)
        self.assertEqual(stations[0].connectors[0].connector_type, "CCS2")

    def test_ocpi_status_mapping_never_fabricates(self) -> None:
        self.assertEqual(OCPI_STATUS_MAP["CHARGING"], "OCCUPIED")
        self.assertEqual(OCPI_STATUS_MAP["INOPERATIVE"], "OUT_OF_SERVICE")
        op = AuthorisedOperatorProvider(Settings(ocpi_partner_base_url="", ocpi_partner_token=""))
        res = op.fetch_live_evse_statuses()
        self.assertEqual(res["status"], "unconfigured")


if __name__ == "__main__":
    unittest.main()
