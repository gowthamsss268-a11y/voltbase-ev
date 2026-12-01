export interface IndianRegionDef {
  code: string;
  iso: string;
  name: string;
  type: 'state' | 'ut';
  centerLat: number;
  centerLng: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export const INDIA_BOUNDS = {
  centerLat: 22.5,
  centerLng: 79.0,
  zoom: 5,
  north: 37.6,
  south: 6.4,
  east: 97.6,
  west: 68.0,
};

// Complete 28 States + 8 Union Territories of India (36 ISO 3166-2:IN entities)
export const INDIAN_STATES_AND_UTS: IndianRegionDef[] = [
  // 28 States
  { code: 'AP', iso: 'IN-AP', name: 'Andhra Pradesh', type: 'state', centerLat: 15.9129, centerLng: 79.74, north: 19.15, south: 12.6, east: 84.8, west: 76.75 },
  { code: 'AR', iso: 'IN-AR', name: 'Arunachal Pradesh', type: 'state', centerLat: 28.218, centerLng: 94.7278, north: 29.5, south: 26.6, east: 97.45, west: 91.55 },
  { code: 'AS', iso: 'IN-AS', name: 'Assam', type: 'state', centerLat: 26.2006, centerLng: 92.9376, north: 28.0, south: 24.1, east: 96.02, west: 89.7 },
  { code: 'BR', iso: 'IN-BR', name: 'Bihar', type: 'state', centerLat: 25.0961, centerLng: 85.3131, north: 27.55, south: 24.28, east: 88.3, west: 83.3 },
  { code: 'CG', iso: 'IN-CG', name: 'Chhattisgarh', type: 'state', centerLat: 21.2787, centerLng: 81.8661, north: 24.12, south: 17.78, east: 84.4, west: 80.24 },
  { code: 'GA', iso: 'IN-GA', name: 'Goa', type: 'state', centerLat: 15.2993, centerLng: 74.124, north: 15.82, south: 14.88, east: 74.35, west: 73.67 },
  { code: 'GJ', iso: 'IN-GJ', name: 'Gujarat', type: 'state', centerLat: 22.2587, centerLng: 71.1924, north: 24.72, south: 20.1, east: 74.48, west: 68.15 },
  { code: 'HR', iso: 'IN-HR', name: 'Haryana', type: 'state', centerLat: 29.0588, centerLng: 76.0856, north: 30.93, south: 27.65, east: 77.6, west: 74.45 },
  { code: 'HP', iso: 'IN-HP', name: 'Himachal Pradesh', type: 'state', centerLat: 31.1048, centerLng: 77.1734, north: 33.25, south: 30.38, east: 79.05, west: 75.58 },
  { code: 'JH', iso: 'IN-JH', name: 'Jharkhand', type: 'state', centerLat: 23.6102, centerLng: 85.2799, north: 25.35, south: 21.95, east: 87.95, west: 83.32 },
  { code: 'KA', iso: 'IN-KA', name: 'Karnataka', type: 'state', centerLat: 15.3173, centerLng: 75.7139, north: 18.48, south: 11.58, east: 78.6, west: 74.05 },
  { code: 'KL', iso: 'IN-KL', name: 'Kerala', type: 'state', centerLat: 10.8505, centerLng: 76.2711, north: 12.8, south: 8.28, east: 77.42, west: 74.85 },
  { code: 'MP', iso: 'IN-MP', name: 'Madhya Pradesh', type: 'state', centerLat: 22.9734, centerLng: 78.6569, north: 26.87, south: 21.08, east: 82.81, west: 74.03 },
  { code: 'MH', iso: 'IN-MH', name: 'Maharashtra', type: 'state', centerLat: 19.7515, centerLng: 75.7139, north: 22.05, south: 15.6, east: 80.9, west: 72.6 },
  { code: 'MN', iso: 'IN-MN', name: 'Manipur', type: 'state', centerLat: 24.6637, centerLng: 93.9063, north: 25.68, south: 23.83, east: 94.78, west: 93.03 },
  { code: 'ML', iso: 'IN-ML', name: 'Meghalaya', type: 'state', centerLat: 25.467, centerLng: 91.3662, north: 26.12, south: 25.02, east: 92.8, west: 89.82 },
  { code: 'MZ', iso: 'IN-MZ', name: 'Mizoram', type: 'state', centerLat: 23.1645, centerLng: 92.9376, north: 24.52, south: 21.94, east: 93.43, west: 92.25 },
  { code: 'NL', iso: 'IN-NL', name: 'Nagaland', type: 'state', centerLat: 26.1584, centerLng: 94.5624, north: 27.04, south: 25.2, east: 95.25, west: 93.33 },
  { code: 'OD', iso: 'IN-OD', name: 'Odisha', type: 'state', centerLat: 20.9517, centerLng: 85.0985, north: 22.57, south: 17.78, east: 87.5, west: 81.38 },
  { code: 'PB', iso: 'IN-PB', name: 'Punjab', type: 'state', centerLat: 31.1471, centerLng: 75.3412, north: 32.52, south: 29.54, east: 76.94, west: 73.88 },
  { code: 'RJ', iso: 'IN-RJ', name: 'Rajasthan', type: 'state', centerLat: 27.0238, centerLng: 74.2179, north: 30.2, south: 23.06, east: 78.28, west: 69.48 },
  { code: 'SK', iso: 'IN-SK', name: 'Sikkim', type: 'state', centerLat: 27.533, centerLng: 88.5122, north: 28.13, south: 27.07, east: 88.93, west: 88.01 },
  { code: 'TN', iso: 'IN-TN', name: 'Tamil Nadu', type: 'state', centerLat: 11.1271, centerLng: 78.6569, north: 13.57, south: 8.07, east: 80.35, west: 76.23 },
  { code: 'TS', iso: 'IN-TS', name: 'Telangana', type: 'state', centerLat: 18.1124, centerLng: 79.0193, north: 19.92, south: 15.85, east: 81.32, west: 77.23 },
  { code: 'TR', iso: 'IN-TR', name: 'Tripura', type: 'state', centerLat: 23.9408, centerLng: 91.9882, north: 24.54, south: 22.94, east: 92.34, west: 91.15 },
  { code: 'UP', iso: 'IN-UP', name: 'Uttar Pradesh', type: 'state', centerLat: 26.8467, centerLng: 80.9462, north: 30.41, south: 23.86, east: 84.64, west: 77.08 },
  { code: 'UK', iso: 'IN-UK', name: 'Uttarakhand', type: 'state', centerLat: 30.0668, centerLng: 79.0193, north: 31.46, south: 28.72, east: 81.04, west: 77.57 },
  { code: 'WB', iso: 'IN-WB', name: 'West Bengal', type: 'state', centerLat: 22.9868, centerLng: 87.855, north: 27.22, south: 21.52, east: 89.88, west: 85.82 },

  // 8 Union Territories
  { code: 'AN', iso: 'IN-AN', name: 'Andaman and Nicobar Islands', type: 'ut', centerLat: 11.7401, centerLng: 92.6586, north: 13.7, south: 6.74, east: 93.96, west: 92.18 },
  { code: 'CH', iso: 'IN-CH', name: 'Chandigarh', type: 'ut', centerLat: 30.7333, centerLng: 76.7794, north: 30.8, south: 30.67, east: 76.86, west: 76.7 },
  { code: 'DH', iso: 'IN-DH', name: 'Dadra and Nagar Haveli and Daman and Diu', type: 'ut', centerLat: 20.1809, centerLng: 73.0169, north: 20.77, south: 20.03, east: 73.22, west: 70.87 },
  { code: 'DL', iso: 'IN-DL', name: 'Delhi', type: 'ut', centerLat: 28.6139, centerLng: 77.209, north: 28.88, south: 28.4, east: 77.35, west: 76.84 },
  { code: 'JK', iso: 'IN-JK', name: 'Jammu and Kashmir', type: 'ut', centerLat: 33.7782, centerLng: 76.5762, north: 34.85, south: 32.28, east: 76.8, west: 73.76 },
  { code: 'LA', iso: 'IN-LA', name: 'Ladakh', type: 'ut', centerLat: 34.1526, centerLng: 77.5771, north: 37.1, south: 32.25, east: 79.95, west: 75.55 },
  { code: 'LD', iso: 'IN-LD', name: 'Lakshadweep', type: 'ut', centerLat: 10.5667, centerLng: 72.6417, north: 11.75, south: 8.25, east: 73.75, west: 71.7 },
  { code: 'PY', iso: 'IN-PY', name: 'Puducherry', type: 'ut', centerLat: 11.9416, centerLng: 79.8083, north: 16.75, south: 10.89, east: 82.25, west: 75.5 },
];

const REGION_BY_CODE = new Map<string, IndianRegionDef>(
  INDIAN_STATES_AND_UTS.map((r) => [r.code.toUpperCase(), r])
);

const STATE_ALIASES: Record<string, string> = {
  'andaman & nicobar': 'Andaman and Nicobar Islands',
  'andaman & nicobar islands': 'Andaman and Nicobar Islands',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'andaman and nicobar islands': 'Andaman and Nicobar Islands',
  'andhra pradesh': 'Andhra Pradesh',
  'arunachal pradesh': 'Arunachal Pradesh',
  'assam': 'Assam',
  'bihar': 'Bihar',
  'chandigarh': 'Chandigarh',
  'chhattisgarh': 'Chhattisgarh',
  'chattisgarh': 'Chhattisgarh',
  'dadra and nagar haveli and daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra & nagar haveli and daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'ut of d&nh and d&d': 'Dadra and Nagar Haveli and Daman and Diu',
  'dnhdd': 'Dadra and Nagar Haveli and Daman and Diu',
  'delhi': 'Delhi',
  'new delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  'goa': 'Goa',
  'gujarat': 'Gujarat',
  'haryana': 'Haryana',
  'himachal pradesh': 'Himachal Pradesh',
  'jammu & kashmir': 'Jammu and Kashmir',
  'jammu and kashmir': 'Jammu and Kashmir',
  'jharkhand': 'Jharkhand',
  'karnataka': 'Karnataka',
  'kerala': 'Kerala',
  'ladakh': 'Ladakh',
  'leh': 'Ladakh',
  'lakshadweep': 'Lakshadweep',
  'madhya pradesh': 'Madhya Pradesh',
  'maharashtra': 'Maharashtra',
  'manipur': 'Manipur',
  'meghalaya': 'Meghalaya',
  'mizoram': 'Mizoram',
  'nagaland': 'Nagaland',
  'odisha': 'Odisha',
  'orissa': 'Odisha',
  'puducherry': 'Puducherry',
  'pondicherry': 'Puducherry',
  'punjab': 'Punjab',
  'rajasthan': 'Rajasthan',
  'sikkim': 'Sikkim',
  'tamil nadu': 'Tamil Nadu',
  'tamilnadu': 'Tamil Nadu',
  'telangana': 'Telangana',
  'tripura': 'Tripura',
  'uttar pradesh': 'Uttar Pradesh',
  'uttarakhand': 'Uttarakhand',
  'uttrakhand': 'Uttarakhand',
  'uttaranchal': 'Uttarakhand',
  'west bengal': 'West Bengal',
};

const REGION_BY_NAME = new Map<string, IndianRegionDef>(
  INDIAN_STATES_AND_UTS.map((r) => [r.name.toLowerCase(), r])
);

export function normalizeIndianRegion(
  rawState?: string | null,
  rawStateCode?: string | null
): IndianRegionDef | null {
  if (rawStateCode) {
    const cleanCode = rawStateCode.replace(/^IN-/i, '').trim().toUpperCase();
    const byCode = REGION_BY_CODE.get(cleanCode);
    if (byCode) return byCode;
  }
  if (!rawState) return null;
  const cleaned = rawState.trim().toLowerCase().replace(/\s+/g, ' ');
  const alias = STATE_ALIASES[cleaned];
  if (alias) {
    return REGION_BY_NAME.get(alias.toLowerCase()) ?? null;
  }
  return REGION_BY_NAME.get(cleaned) ?? null;
}

export function normalizeCityName(rawCity?: string | null): string {
  if (!rawCity) return '';
  const trimmed = rawCity.trim().replace(/\s+/g, ' ');
  const lower = trimmed.toLowerCase();
  if (lower === 'bangalore' || lower === 'bengaluru urban') return 'Bengaluru';
  if (lower === 'gurgaon') return 'Gurugram';
  if (lower === 'bombay') return 'Mumbai';
  if (lower === 'madras') return 'Chennai';
  if (lower === 'calcutta') return 'Kolkata';
  if (lower === 'trivandrum') return 'Thiruvananthapuram';
  if (lower === 'cochin') return 'Kochi';
  if (lower === 'pondicherry') return 'Puducherry';
  return trimmed;
}

export interface CoordinateValidationResult {
  validForMap: boolean;
  quality: 'ok' | 'suspect' | 'invalid';
  reason?: string;
}

export function validateIndiaCoordinate(
  lat: unknown,
  lng: unknown,
  explicitQuality?: string
): CoordinateValidationResult {
  const numLat = typeof lat === 'number' ? lat : Number(lat);
  const numLng = typeof lng === 'number' ? lng : Number(lng);

  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
    return { validForMap: false, quality: 'invalid', reason: 'Non-numeric or missing coordinates' };
  }
  if (numLat === 0 && numLng === 0) {
    return { validForMap: false, quality: 'invalid', reason: 'Zero coordinate (0,0)' };
  }
  // Known BEE PDF copy-paste error where longitude equals latitude
  if (Math.abs(numLat - numLng) < 0.0001) {
    return {
      validForMap: false,
      quality: 'suspect',
      reason: 'Latitude equals longitude (source copy error)',
    };
  }
  // Geographic extent of India (including Andaman & Nicobar, Lakshadweep, Ladakh)
  if (
    numLat < INDIA_BOUNDS.south ||
    numLat > INDIA_BOUNDS.north ||
    numLng < INDIA_BOUNDS.west ||
    numLng > INDIA_BOUNDS.east
  ) {
    return {
      validForMap: false,
      quality: 'suspect',
      reason: `Coordinates (${numLat.toFixed(4)}, ${numLng.toFixed(4)}) fall outside India geographic bounds`,
    };
  }
  if (explicitQuality === 'suspect') {
    return {
      validForMap: false,
      quality: 'suspect',
      reason: 'Flagged as suspect location by upstream source verification',
    };
  }

  return { validForMap: true, quality: 'ok' };
}
