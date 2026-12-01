import { apiRequest } from './api';
import type { NotificationPrefs, User } from '@/src/types';

export interface AuthResponse {
  token: string;
  user: User;
  requiresEmailVerification?: boolean;
  message?: string;
}

export interface AdminStatusResponse {
  hasAdminAccount: boolean;
  envPasscodeConfigured: boolean;
  canClaimInitialAdmin: boolean;
}

export const authService = {
  login: (payload: { email: string; password: string }) =>
    apiRequest<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { name: string; email: string; phone?: string; password: string }) =>
    apiRequest<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    apiRequest<{ ok: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
    }),

  me: () => apiRequest<{ user: User }>('/api/v1/auth/me'),

  session: () =>
    apiRequest<{ authenticated: boolean; user: User | null; token?: string }>('/api/v1/auth/session'),

  updateProfile: (payload: {
    name?: string;
    phone?: string;
    notificationPrefs?: NotificationPrefs;
  }) =>
    apiRequest<{ user: User }>('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    apiRequest<{ ok: boolean; emailDeliveryConfigured: boolean; message: string }>(
      '/api/v1/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),

  resetPassword: (payload: { token: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminStatus: () => apiRequest<AdminStatusResponse>('/api/v1/auth/admin-status'),

  claimAdmin: (payload: { name: string; email: string; password: string; passcode?: string }) =>
    apiRequest<AuthResponse>('/api/v1/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
