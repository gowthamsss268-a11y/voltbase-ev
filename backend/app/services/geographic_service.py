from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

INDIA_BOUNDS = {
    "center_lat": 22.5,
    "center_lng": 79.0,
    "initial_zoom": 5,
    "north": 37.6,
    "south": 6.4,
    "east": 97.6,
    "west": 68.0,
}


@dataclass(frozen=True)
class IndianRegion:
    code: str
    iso: str
    name: str
    region_type: str  # "state" | "ut"
    center_lat: float
    center_lng: float
    north: float
    south: float
    east: float
    west: float


INDIAN_STATES_AND_UTS: tuple[IndianRegion, ...] = (
    IndianRegion("AP", "IN-AP", "Andhra Pradesh", "state", 15.9129, 79.7400, 19.16, 12.62, 84.77, 76.76),
    IndianRegion("AR", "IN-AR", "Arunachal Pradesh", "state", 28.2180, 94.7278, 29.46, 26.64, 97.42, 91.55),
    IndianRegion("AS", "IN-AS", "Assam", "state", 26.2006, 92.9376, 27.97, 24.13, 96.02, 89.68),
    IndianRegion("BR", "IN-BR", "Bihar", "state", 25.0961, 85.3131, 27.52, 24.28, 88.29, 83.32),
    IndianRegion("CT", "IN-CT", "Chhattisgarh", "state", 21.2787, 81.8661, 24.12, 17.78, 84.40, 80.24),
    IndianRegion("GA", "IN-GA", "Goa", "state", 15.2993, 74.1240, 15.80, 14.89, 74.34, 73.68),
    IndianRegion("GJ", "IN-GJ", "Gujarat", "state", 22.2587, 71.1924, 24.71, 20.12, 74.48, 68.16),
    IndianRegion("HR", "IN-HR", "Haryana", "state", 29.0588, 76.0856, 30.92, 27.65, 77.59, 74.46),
    IndianRegion("HP", "IN-HP", "Himachal Pradesh", "state", 31.1048, 77.1734, 33.24, 30.38, 79.00, 75.59),
    IndianRegion("JH", "IN-JH", "Jharkhand", "state", 23.6102, 85.2799, 25.35, 21.97, 87.95, 83.33),
    IndianRegion("KA", "IN-KA", "Karnataka", "state", 15.3173, 75.7139, 18.45, 11.59, 78.59, 74.05),
    IndianRegion("KL", "IN-KL", "Kerala", "state", 10.8505, 76.2711, 12.79, 8.29, 77.41, 74.86),
    IndianRegion("MP", "IN-MP", "Madhya Pradesh", "state", 22.9734, 78.6569, 26.87, 21.08, 82.81, 74.03),
    IndianRegion("MH", "IN-MH", "Maharashtra", "state", 19.7515, 75.7139, 22.03, 15.60, 80.90, 72.65),
    IndianRegion("MN", "IN-MN", "Manipur", "state", 24.6637, 93.9063, 25.68, 23.83, 94.79, 92.97),
    IndianRegion("ML", "IN-ML", "Meghalaya", "state", 25.4670, 91.3662, 26.12, 25.03, 92.80, 89.82),
    IndianRegion("MZ", "IN-MZ", "Mizoram", "state", 23.1645, 92.9376, 24.52, 21.95, 93.44, 92.26),
    IndianRegion("NL", "IN-NL", "Nagaland", "state", 26.1584, 94.5624, 27.04, 25.20, 95.24, 93.33),
    IndianRegion("OR", "IN-OR", "Odisha", "state", 20.9517, 85.0985, 22.57, 17.78, 87.49, 81.37),
    IndianRegion("PB", "IN-PB", "Punjab", "state", 31.1471, 75.3412, 32.51, 29.55, 76.94, 73.88),
    IndianRegion("RJ", "IN-RJ", "Rajasthan", "state", 27.0238, 74.2179, 30.19, 23.06, 78.27, 69.48),
    IndianRegion("SK", "IN-SK", "Sikkim", "state", 27.5330, 88.5122, 28.13, 27.08, 88.92, 88.01),
    IndianRegion("TN", "IN-TN", "Tamil Nadu", "state", 11.1271, 78.6569, 13.56, 8.07, 80.35, 76.23),
    IndianRegion("TS", "IN-TS", "Telangana", "state", 18.1124, 79.0193, 19.92, 15.83, 81.34, 77.24),
    IndianRegion("TR", "IN-TR", "Tripura", "state", 23.9408, 91.9882, 24.54, 22.94, 92.34, 91.15),
    IndianRegion("UP", "IN-UP", "Uttar Pradesh", "state", 26.8467, 80.9462, 30.41, 23.87, 84.64, 77.09),
    IndianRegion("UK", "IN-UK", "Uttarakhand", "state", 30.0668, 79.0193, 31.46, 28.72, 81.03, 77.57),
    IndianRegion("WB", "IN-WB", "West Bengal", "state", 22.9868, 87.8550, 27.22, 21.52, 89.88, 85.82),
    IndianRegion("AN", "IN-AN", "Andaman and Nicobar Islands", "ut", 11.7401, 92.6586, 13.68, 6.75, 93.95, 92.19),
    IndianRegion("CH", "IN-CH", "Chandigarh", "ut", 30.7333, 76.7794, 30.80, 30.67, 76.85, 76.70),
    IndianRegion("DN", "IN-DN", "Dadra and Nagar Haveli and Daman and Diu", "ut", 20.3974, 72.8328, 20.75, 20.04, 73.22, 70.85),
    IndianRegion("DL", "IN-DL", "Delhi", "ut", 28.6139, 77.2090, 28.88, 28.40, 77.35, 76.84),
    IndianRegion("JK", "IN-JK", "Jammu and Kashmir", "ut", 33.7782, 76.5762, 35.10, 32.28, 77.80, 73.76),
    IndianRegion("LA", "IN-LA", "Ladakh", "ut", 34.1526, 77.5771, 36.10, 32.20, 79.90, 75.50),
    IndianRegion("LD", "IN-LD", "Lakshadweep", "ut", 10.5667, 72.6417, 11.75, 8.25, 73.72, 71.98),
    IndianRegion("PY", "IN-PY", "Puducherry", "ut", 11.9416, 79.8083, 16.75, 10.89, 82.25, 75.52),
)

_REGION_BY_CODE = {r.code.upper(): r for r in INDIAN_STATES_AND_UTS}
_REGION_BY_NAME = {r.name.lower(): r for r in INDIAN_STATES_AND_UTS}

_STATE_ALIASES: dict[str, str] = {
    "nct of delhi": "Delhi",
    "new delhi": "Delhi",
    "delhi ncr": "Delhi",
    "orissa": "Odisha",
    "uttaranchal": "Uttarakhand",
    "pondicherry": "Puducherry",
    "jammu & kashmir": "Jammu and Kashmir",
    "j&k": "Jammu and Kashmir",
    "andaman & nicobar islands": "Andaman and Nicobar Islands",
    "andaman & nicobar": "Andaman and Nicobar Islands",
    "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
    "dadra and nagar haveli & daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "dnhdd": "Dadra and Nagar Haveli and Daman and Diu",
    "telengana": "Telangana",
    "tg": "TS",
    "od": "OR",
    "cg": "CT",
    "ua": "UK",
    "ut": "UK",
}

_CITY_ALIASES: dict[str, str] = {
    "bangalore": "Bengaluru",
    "bengaluru urban": "Bengaluru",
    "bombay": "Mumbai",
    "calcutta": "Kolkata",
    "madras": "Chennai",
    "gurgaon": "Gurugram",
    "poona": "Pune",
    "trivandrum": "Thiruvananthapuram",
    "cochin": "Kochi",
    "baroda": "Vadodara",
    "benares": "Varanasi",
    "mysore": "Mysuru",
    "mangalore": "Mangaluru",
    "pondicherry": "Puducherry",
    "vizag": "Visakhapatnam",
}


def normalize_indian_region(raw_state: Optional[str], raw_code: Optional[str] = None) -> Optional[IndianRegion]:
    if raw_code:
        code = raw_code.strip().upper().removeprefix("IN-")
        if code in _REGION_BY_CODE:
            return _REGION_BY_CODE[code]
        alias = _STATE_ALIASES.get(code.lower())
        if alias and alias.upper() in _REGION_BY_CODE:
            return _REGION_BY_CODE[alias.upper()]

    if not raw_state:
        return None
    cleaned = " ".join(raw_state.strip().split())
    lowered = cleaned.lower()
    if lowered in _REGION_BY_NAME:
        return _REGION_BY_NAME[lowered]
    alias = _STATE_ALIASES.get(lowered)
    if alias:
        if alias.upper() in _REGION_BY_CODE:
            return _REGION_BY_CODE[alias.upper()]
        if alias.lower() in _REGION_BY_NAME:
            return _REGION_BY_NAME[alias.lower()]
    if cleaned.upper() in _REGION_BY_CODE:
        return _REGION_BY_CODE[cleaned.upper()]
    return None


def normalize_city_name(raw_city: Optional[str]) -> str:
    if not raw_city:
        return ""
    cleaned = " ".join(raw_city.strip().split())
    return _CITY_ALIASES.get(cleaned.lower(), cleaned)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius_km = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2.0) ** 2
    )
    return radius_km * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
