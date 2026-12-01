import { apiRequest } from './api';
import type {
  AdminCoverageReport,
  DataSourceRecord,
  DuplicateCandidateItem,
  ImportJobRecord,
  QuarantineItem,
  Station,
} from '@/src/types';

export const adminService = {
  getDashboard: () =>
    apiRequest<{
      totalUsers: number;
      totalBookings: number;
      stationsByVerification: Array<{ verification_status: string; count: number }>;
      stationsByState: Array<{ state: string; count: number }>;
      recentBookings: Array<{
        id: string;
        booking_reference: string;
        slot_date: string;
        start_time: string;
        status: string;
        estimated_amount_inr: number | null;
        user_name: string;
        station_name: string;
        station_city: string;
      }>;
      dataSources: DataSourceRecord[];
      failedImports: number;
      availabilitySummary: Array<{ status: string; count: number }>;
    }>('/api/v1/admin/dashboard'),

  getStations: (
    params: {
      q?: string;
      verificationStatus?: string;
      state?: string;
      locationQuality?: string;
      page?: number;
      limit?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.verificationStatus) qs.set('verificationStatus', params.verificationStatus);
    if (params.state) qs.set('state', params.state);
    if (params.locationQuality) qs.set('locationQuality', params.locationQuality);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      stations: Station[];
      total: number;
      page: number;
      limit: number;
      duplicateCandidates: Array<{ id: string; stationA: string; stationB: string; distanceMeters: number }>;
      pendingDuplicateCount: number;
    }>(`/api/v1/admin/stations${suffix}`);
  },

  createStation: (payload: Record<string, unknown>) =>
    apiRequest<{ station: Station }>('/api/v1/admin/stations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStation: (id: string, payload: Record<string, unknown>) =>
    apiRequest<{ station: Station }>(`/api/v1/admin/stations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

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
    }>('/api/v1/admin/operators'),

  getConnectors: (page = 1, limit = 50) =>
    apiRequest<{
      connectors: Array<{
        id: string;
        station_id: string;
        station_name: string;
        city: string;
        operator_name: string;
        availability_mode: string;
        evse_uid: string;
        connector_number: number;
        connector_type: string;
        current_type: 'AC' | 'DC';
        max_power_kw: number;
        status: string;
        status_source: string;
        last_updated_at: string;
      }>;
      total: number;
      page: number;
      limit: number;
    }>(`/api/v1/admin/connectors?page=${page}&limit=${limit}`),

  updateConnectorStatus: (id: string, status: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/admin/connectors/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  addConnector: (
    stationId: string,
    payload: { connector_type: string; current_type: 'AC' | 'DC'; max_power_kw: number }
  ) =>
    apiRequest<{ connector: Record<string, unknown> }>(
      `/api/v1/admin/stations/${encodeURIComponent(stationId)}/connectors`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateSlotStatus: (payload: {
    connector_id: string;
    slot_date: string;
    start_time: string;
    status: 'blocked' | 'available';
  }) =>
    apiRequest<{ ok: boolean; status: string }>('/api/v1/admin/slots', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getUsers: () =>
    apiRequest<{
      users: Array<{
        id: string;
        name: string;
        email: string;
        phone: string;
        role: string;
        email_verified: number;
        created_at: string;
        vehicle_count: number;
        booking_count: number;
      }>;
    }>('/api/v1/admin/users'),

  getBookings: (status?: string) =>
    apiRequest<{
      bookings: Array<{
        id: string;
        booking_reference: string;
        user_name: string;
        user_email: string;
        station_name: string;
        station_city: string;
        connector_type: string;
        evse_uid: string;
        slot_date: string;
        start_time: string;
        end_time: string;
        status: string;
        payment_status: string;
        estimated_amount_inr: number | null;
      }>;
    }>(`/api/v1/admin/bookings${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  getDataSources: () =>
    apiRequest<{ dataSources: DataSourceRecord[] }>('/api/v1/admin/data-sources'),

  getImportJobs: () =>
    apiRequest<{ importJobs: ImportJobRecord[] }>('/api/v1/admin/import-jobs'),

  syncDataSource: (providerKey: string, forceRefresh = false) =>
    apiRequest<{ ok: boolean; jobId: string; error?: string; upserted?: number; summary?: string }>(
      `/api/v1/admin/data-sources/${providerKey}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({ forceRefresh }),
      }
    ),

  retryImport: (jobId: string, forceRefresh = false) =>
    apiRequest<{ ok: boolean; jobId: string; error?: string; upserted?: number; summary?: string }>(
      `/api/v1/admin/imports/${encodeURIComponent(jobId)}/retry`,
      {
        method: 'POST',
        body: JSON.stringify({ forceRefresh }),
      }
    ),

  verifyStation: (stationId: string, status: 'verified' | 'unverified' | 'inactive', reason?: string) =>
    apiRequest<{ station: Station }>(
      `/api/v1/admin/stations/${encodeURIComponent(stationId)}/verify`,
      {
        method: 'POST',
        body: JSON.stringify({ status, reason }),
      }
    ),

  importDataset: (payload: { records?: unknown[]; csvText?: string; sourceKey?: string }) =>
    apiRequest<{
      ok: boolean;
      jobId: string;
      upserted: number;
      failed: number;
      dupesAdded?: number;
      summary?: string;
    }>('/api/v1/admin/import-bee-dataset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCoverage: () => apiRequest<AdminCoverageReport>('/api/v1/admin/coverage'),

  getQuarantine: (status = 'pending', page = 1, limit = 30) =>
    apiRequest<{ items: QuarantineItem[]; total: number; page: number; limit: number }>(
      `/api/v1/admin/quarantine?status=${encodeURIComponent(status)}&page=${page}&limit=${limit}`
    ),

  resolveQuarantine: (
    id: string,
    payload: { action: 'promote' | 'dismiss'; lat?: number; lng?: number; note?: string }
  ) =>
    apiRequest<{ ok: boolean; status: string }>(`/api/v1/admin/quarantine/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getDuplicates: (status = 'pending', limit = 40) =>
    apiRequest<{ items: DuplicateCandidateItem[]; total: number }>(
      `/api/v1/admin/duplicates?status=${encodeURIComponent(status)}&limit=${limit}`
    ),

  resolveDuplicate: (id: string, decision: 'keep_both' | 'archive_b' | 'dismiss', notes?: string) =>
    apiRequest<{ ok: boolean; status: string }>(`/api/v1/admin/duplicates/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    }),

  getReports: () =>
    apiRequest<{
      byState: Array<{ state: string; stations: number; bookable: number }>;
      byOperator: Array<{ operator_name: string; stations: number }>;
      bookingsByStatus: Array<{ status: string; count: number; total_estimated_inr: number }>;
    }>('/api/v1/admin/reports'),
};
