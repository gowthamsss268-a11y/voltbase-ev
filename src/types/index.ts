export type UserRole = 'user' | 'operator' | 'admin';

export interface NotificationPrefs {
  bookingReminders: boolean;
  availabilityAlerts: boolean;
  promotions: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  emailVerified: boolean;
  notificationPrefs: NotificationPrefs;
  createdAt: string;
}

export type ConnectorStatus =
  | 'available'
  | 'occupied'
  | 'reserved'
  | 'out_of_service'
  | 'unknown'
  | 'stale';

export interface EvseConnector {
  id: string;
  station_id?: string;
  evse_uid: string;
  connector_number: number;
  connector_type: string;
  current_type: 'AC' | 'DC';
  max_power_kw: number;
  status: ConnectorStatus;
  status_source: string;
  last_updated_at: string;
}

export type StationSource =
  | 'voltpath_canonical'
  | 'open_charge_map'
  | 'google_places'
  | 'bee_ev_yatra'
  | 'india_ev_odbl'
  | 'ocpi_partner';

export type AvailabilityMode = 'voltpath_slots' | 'live_ocpi' | 'unavailable';

export interface Station {
  id: string;
  external_id: string;
  source: StationSource;
  name: string;
  operator_id?: string | null;
  operator_name: string;
  address: string;
  city: string;
  district?: string;
  state: string;
  state_code?: string;
  pincode: string;
  lat: number;
  lng: number;
  ownership?: string;
  access_type: 'public' | 'semi_public' | 'private';
  operating_hours: string;
  amenities: string[];
  vehicle_classes?: string[];
  pricing_text: string;
  pricing_verified: boolean;
  pricing_per_kwh_inr: number | null;
  contact_phone: string;
  operator_booking_url: string;
  supports_voltpath_booking: boolean;
  availability_mode: AvailabilityMode;
  verification_status: 'verified' | 'unverified' | 'inactive';
  location_quality?: 'ok' | 'suspect' | 'invalid';
  is_active?: boolean;
  source_updated_at?: string;
  import_date?: string;
  last_synced_at: string;
  connectors: EvseConnector[];
  max_power_kw: number;
  available_connectors_count: number | null;
  total_connectors_count: number;
  distance_km?: number | null;
  attribution?: string;
}

export interface ServerCluster {
  id: string;
  lat: number;
  lng: number;
  count: number;
  bookableCount: number;
  expansionZoom: number;
}

export interface StateBoundarySummary {
  code: string;
  iso: string;
  state: string;
  region_type: 'state' | 'ut';
  center_lat: number;
  center_lng: number;
  north: number;
  south: number;
  east: number;
  west: number;
  station_count: number;
  dc_count: number;
  bookable_count: number;
  suspect_count: number;
}

export interface DistrictBoundarySummary {
  id: string;
  state_name: string;
  state_code: string;
  district_name: string;
  station_count: number;
  center_lat: number;
  center_lng: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface RegionCoverageRow {
  code: string;
  iso: string;
  name: string;
  region_type: 'state' | 'ut';
  center_lat: number;
  center_lng: number;
  valid_stations: number;
  suspect_coords: number;
  dc_stations: number;
  ac_stations: number;
  bookable_stations: number;
  districts_covered: number;
}

export interface AdminCoverageReport {
  totalImported: number;
  validStations: number;
  suspectCoords: number;
  inactiveStations: number;
  totalConnectors: number;
  quarantinePendingCount: number;
  quarantineTotalCount: number;
  duplicateCandidatesPending: number;
  duplicateCandidatesTotal: number;
  statesWithStations: number;
  totalStatesCount: number;
  utsWithStations: number;
  totalUtsCount: number;
  lastSuccessfulImport: {
    id: string;
    source_key: string;
    status: string;
    records_fetched: number;
    records_upserted: number;
    records_failed: number;
    error_summary: string;
    finished_at: string;
  } | null;
  byState: RegionCoverageRow[];
  byUnionTerritory: RegionCoverageRow[];
  byOperator: Array<{
    operator_name: string;
    ownership: string;
    stations: number;
    dc_stations: number;
    bookable_stations: number;
  }>;
  bySource: Array<{
    source: string;
    valid_stations: number;
    suspect_coords: number;
    latest_source_date: string;
    latest_sync: string;
  }>;
}

export interface QuarantineItem {
  id: string;
  source_key: string;
  job_id: string;
  raw_name: string;
  raw_state: string;
  raw_city: string;
  raw_lat: string;
  raw_lng: string;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolution_note: string;
  created_at: string;
  updated_at: string;
}

export interface DuplicateCandidateItem {
  id: string;
  station_a_id: string;
  station_b_id: string;
  distance_meters: number;
  match_reason: string;
  status: 'pending' | 'keep_both' | 'archived_b' | 'dismissed';
  station_a_name: string;
  station_a_operator: string;
  station_a_city: string;
  station_a_state: string;
  station_a_source: string;
  station_a_lat: number;
  station_a_lng: number;
  station_b_name: string;
  station_b_operator: string;
  station_b_city: string;
  station_b_state: string;
  station_b_source: string;
  station_b_lat: number;
  station_b_lng: number;
}

export interface SlotItem {
  startTime: string;
  endTime: string;
  status: 'available' | 'reserved' | 'unavailable' | 'expired';
}

export interface StationAvailabilityResponse {
  stationId: string;
  availabilityMode: AvailabilityMode;
  supportsVoltpathBooking: boolean;
  date: string;
  lastUpdatedAt: string;
  connectors: EvseConnector[];
  slotsByConnector: Record<string, SlotItem[]>;
}

export interface Vehicle {
  id: string;
  user_id: string;
  brand: string;
  model: string;
  category: string;
  registration_number: string;
  battery_capacity_kwh: number | null;
  compatible_connectors: string[];
  max_charging_kw: number | null;
  is_default: boolean;
  created_at: string;
}

export interface Booking {
  id: string;
  booking_reference: string;
  user_id: string;
  station_id: string;
  connector_id: string;
  vehicle_id: string | null;
  slot_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  estimated_kwh: number | null;
  estimated_amount_inr: number | null;
  pricing_verified: boolean;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'failed' | 'expired';
  cancellation_reason: string;
  cancelled_at: string | null;
  created_at: string;
  station_name?: string;
  station_address?: string;
  station_city?: string;
  operator_name?: string;
  connector_type?: string;
  current_type?: 'AC' | 'DC';
  max_power_kw?: number;
  evse_uid?: string;
  vehicle_brand?: string | null;
  vehicle_model?: string | null;
  vehicle_reg?: string | null;
  payment_status?: 'pending' | 'paid_test' | 'failed' | 'refunded_test';
  payment_environment?: 'test_sandbox';
  payment_amount_inr?: number;
  payment_reference?: string;
}

export interface PaymentRecord {
  id: string;
  booking_id: string;
  user_id: string;
  environment: 'test_sandbox';
  provider: string;
  amount_inr: number;
  currency: string;
  status: 'pending' | 'paid_test' | 'failed' | 'refunded_test';
  reference_id: string;
  failure_reason: string;
  created_at: string;
  updated_at: string;
}

export interface DataSourceRecord {
  id: string;
  name: string;
  provider_key: string;
  category: string;
  status: 'connected' | 'unconfigured' | 'error' | 'partial';
  last_attempted_at: string | null;
  last_succeeded_at: string | null;
  last_error: string;
  records_count: number;
  freshness_note: string;
}

export interface ImportJobRecord {
  id: string;
  source_key: string;
  triggered_by_user_id: string | null;
  status: 'succeeded' | 'partial' | 'failed';
  records_fetched: number;
  records_upserted: number;
  records_failed: number;
  error_summary: string;
  started_at: string;
  finished_at: string;
}

export interface PublicConfig {
  mapsApiKey: string;
  mapsApiKeyConfigured: boolean;
  paymentEnvironment: 'test_sandbox';
  indiaBounds?: {
    centerLat: number;
    centerLng: number;
    zoom: number;
    north: number;
    south: number;
    east: number;
    west: number;
  };
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseProjectId?: string;
  supabaseAuthConfigured?: boolean;
  providers: {
    googlePlaces: boolean;
    openChargeMap: boolean;
    supabase?: boolean;
    supabaseAuth?: boolean;
    supabaseSchemaReady?: boolean;
    beeDatasetCached?: boolean;
    ocpiPartner?: boolean;
  };
}
