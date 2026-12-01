import { apiRequest } from './api';
import type { Booking, PaymentRecord } from '@/src/types';

export const bookingService = {
  list: (params: { status?: string; page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ bookings: Booking[]; total: number; page: number; limit: number }>(
      `/api/v1/bookings${suffix}`
    );
  },

  create: (payload: {
    stationId: string;
    connectorId: string;
    vehicleId?: string | null;
    slotDate: string;
    startTime: string;
    idempotencyKey?: string;
  }) =>
    apiRequest<{ booking: Booking; idempotentReplay?: boolean }>('/api/v1/bookings', {
      method: 'POST',
      headers: payload.idempotencyKey ? { 'Idempotency-Key': payload.idempotencyKey } : undefined,
      body: JSON.stringify(payload),
    }),

  getById: (id: string) => apiRequest<{ booking: Booking }>(`/api/v1/bookings/${id}`),

  cancel: (id: string, reason?: string) =>
    apiRequest<{ ok: boolean; status: string }>(`/api/v1/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getPayment: (bookingId: string) =>
    apiRequest<{ payment: PaymentRecord }>(`/api/v1/bookings/${bookingId}/payment`),

  confirmTestPayment: (
    bookingId: string,
    outcome: 'succeed' | 'fail',
    idempotencyKey?: string
  ) =>
    apiRequest<{ payment: PaymentRecord; idempotentReplay?: boolean }>(
      `/api/v1/bookings/${bookingId}/payment/confirm-test`,
      {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify({ outcome, idempotencyKey }),
      }
    ),
};
