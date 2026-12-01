import { apiRequest } from './api';
import { initBrowserSupabaseClient } from '@/src/lib/supabase';
import type {
  DistrictBoundarySummary,
  PublicConfig,
  ServerCluster,
  StateBoundarySummary,
  Station,
  StationAvailabilityResponse,
} from '@/src/types';

export interface StationFilters {
  q?: string;
  city?: string;
  district?: string;
  state?: string;
  connectorType?: string;
  currentType?: 'AC' | 'DC' | '';
  minPowerKw?: number | '';
  vehicleClass?: string;
  operator?: string;
  source?: string;
  accessType?: string;
  availableNow?: boolean;
  bookableOnly?: boolean;
  amenity?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number | '';
  sort?: 'distance' | 'power' | 'default';
  north?: number;
  south?: number;
  east?: number;
  west?: number;
  zoom?: number;
  fitToQuery?: boolean;
  includeGooglePlaces?: boolean;
  page?: number;
  limit?: number;
}

function toQueryString(filters: StationFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== false) {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const stationService = {
  getPublicConfig: async () => {
    const cfg = await apiRequest<PublicConfig>('/api/v1/public-config');
    if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
      initBrowserSupabaseClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    }
    return cfg;
  },

  getNetworkSummary: () =>
    apiRequest<{
      activeStations: number;
      totalImported?: number;
      suspectCoords?: number;
      verifiedStations: number;
      bookableStations: number;
      statesCovered: number;
      totalStatesAndUts?: number;
      lastUpdatedAt: string;
      sourceNote: string;
    }>('/api/v1/public/network-summary'),

  list: (filters: StationFilters = {}) =>
    apiRequest<{ stations: Station[]; total: number; page: number; limit: number }>(
      `/api/v1/stations${toQueryString(filters)}`
    ),

  viewport: (filters: StationFilters) =>
    apiRequest<{
      stations: Station[];
      mapStations: Station[];
      serverClusters: ServerCluster[];
      suggestedBounds: { north: number; south: number; east: number; west: number } | null;
      googlePlacesStations: Station[];
      googlePlacesError?: string;
      googlePlacesQuotaExceeded?: boolean;
      total: number;
      page: number;
      limit: number;
      clustered: boolean;
    }>(`/api/v1/stations/viewport${toQueryString(filters)}`),

  nearby: (lat: number, lng: number, radiusKm = 35) =>
    apiRequest<{ stations: Station[]; total: number }>(
      `/api/v1/stations/nearby?lat=${lat}&lng=${lng}&radiusKm=${radiusKm}`
    ),

  getById: (id: string) => apiRequest<{ station: Station }>(`/api/v1/stations/${id}`),

  getAvailability: (id: string, date?: string) =>
    apiRequest<StationAvailabilityResponse>(
      `/api/v1/stations/${id}/availability${date ? `?date=${encodeURIComponent(date)}` : ''}`
    ),

  getOperators: () =>
    apiRequest<{
      operators: Array<{
        id: string;
        name: string;
        code: string;
        website: string;
        support_phone: string;
        ocpi_supported: number;
        station_count: number;
      }>;
    }>('/api/v1/operators'),

  getCities: (state?: string) =>
    apiRequest<{
      cities: Array<{
        city: string;
        state: string;
        station_count: number;
        lat: number;
        lng: number;
      }>;
    }>(`/api/v1/cities${state ? `?state=${encodeURIComponent(state)}` : ''}`),

  getDistricts: (state?: string) =>
    apiRequest<{ districts: DistrictBoundarySummary[] }>(
      `/api/v1/districts${state ? `?state=${encodeURIComponent(state)}` : ''}`
    ),

  getStates: () =>
    apiRequest<{ states: StateBoundarySummary[] }>('/api/v1/states'),

  getFavourites: () => apiRequest<{ favourites: Station[] }>('/api/v1/favourites'),

  addFavourite: (stationId: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/favourites/${stationId}`, { method: 'POST' }),

  removeFavourite: (stationId: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/favourites/${stationId}`, { method: 'DELETE' }),
};
