import { apiRequest } from './api';
import type { Vehicle } from '@/src/types';

export interface VehiclePayload {
  brand: string;
  model: string;
  category: string;
  registration_number?: string;
  battery_capacity_kwh?: number | null;
  compatible_connectors: string[];
  max_charging_kw?: number | null;
  is_default?: boolean;
}

export const vehicleService = {
  list: () => apiRequest<{ vehicles: Vehicle[] }>('/api/v1/vehicles'),

  create: (payload: VehiclePayload) =>
    apiRequest<{ vehicle: Vehicle }>('/api/v1/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (id: string, payload: Partial<VehiclePayload>) =>
    apiRequest<{ vehicle: Vehicle }>(`/api/v1/vehicles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  remove: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/v1/vehicles/${id}`, {
      method: 'DELETE',
    }),
};
