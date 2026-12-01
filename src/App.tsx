/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/src/contexts/ToastContext';
import { AuthProvider, useAuth } from '@/src/contexts/AuthContext';
import { ErrorBoundary } from '@/src/components/common/Feedback';
import { PublicLayout } from '@/src/layouts/PublicLayout';
import { UserLayout } from '@/src/layouts/UserLayout';
import { AdminLayout } from '@/src/layouts/AdminLayout';
import { OfflineIndicator } from '@/src/components/pwa/OfflineIndicator';

import { LandingPage } from '@/src/pages/public/LandingPage';
import { FindChargersPage } from '@/src/pages/public/FindChargersPage';
import { StationDetailsPage } from '@/src/pages/public/StationDetailsPage';
import {
  SignInPage,
  RegisterPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  AdminClaimPage,
} from '@/src/pages/auth/AuthPages';
import { DashboardPage } from '@/src/pages/user/DashboardPage';
import { VehiclesPage } from '@/src/pages/user/VehiclesPage';
import { BookingPage } from '@/src/pages/user/BookingPage';
import { BookingsHistoryPage } from '@/src/pages/user/BookingsHistoryPage';
import { FavouritesPage } from '@/src/pages/user/FavouritesPage';
import { ProfileSettingsPage } from '@/src/pages/user/ProfileSettingsPage';
import { AdminOverviewPage } from '@/src/pages/admin/AdminOverviewPage';
import { AdminCoveragePage } from '@/src/pages/admin/AdminCoveragePage';
import { AdminStationsPage } from '@/src/pages/admin/AdminStationsPage';
import {
  AdminOperatorsPage,
  AdminConnectorsPage,
  AdminAvailabilityPage,
  AdminBookingsPage,
  AdminUsersPage,
} from '@/src/pages/admin/AdminOperationsPages';
import {
  AdminDataSourcesPage,
  AdminImportJobsPage,
  AdminReportsPage,
  AdminSettingsPage,
} from '@/src/pages/admin/AdminDataPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();
  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Restoring session…
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/auth/sign-in"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isInitializing, user } = useAuth();
  const location = useLocation();
  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
        Verifying administrator session…
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/auth/sign-in"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <OfflineIndicator />
            {mapsQuotaExceeded && (
              <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
                <span>
                  Google Maps Platform quota reached. If you are the app owner, visit{' '}
                  <a
                    href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold text-amber-950 hover:text-amber-800"
                  >
                    maps developer site
                  </a>{' '}
                  for instructions to update your account.
                </span>
              </div>
            )}
            <BrowserRouter>
              <ScrollToTop />
              <Routes>
                {/* Public & Auth Routes */}
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/find" element={<FindChargersPage />} />
                  <Route path="/stations/:id" element={<StationDetailsPage />} />
                  <Route path="/auth/sign-in" element={<SignInPage />} />
                  <Route path="/auth/register" element={<RegisterPage />} />
                  <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/admin/setup" element={<AdminClaimPage />} />
                </Route>

                {/* Authenticated Driver Workspace */}
                <Route
                  element={
                    <RequireAuth>
                      <UserLayout />
                    </RequireAuth>
                  }
                >
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/vehicles" element={<VehiclesPage />} />
                  <Route path="/book/:stationId" element={<BookingPage />} />
                  <Route path="/bookings" element={<BookingsHistoryPage />} />
                  <Route path="/favourites" element={<FavouritesPage />} />
                  <Route path="/profile" element={<ProfileSettingsPage />} />
                </Route>

                {/* Administrator Operations Console */}
                <Route
                  path="/admin"
                  element={
                    <RequireAdmin>
                      <AdminLayout />
                    </RequireAdmin>
                  }
                >
                  <Route index element={<AdminOverviewPage />} />
                  <Route path="coverage" element={<AdminCoveragePage />} />
                  <Route path="stations" element={<AdminStationsPage />} />
                  <Route path="operators" element={<AdminOperatorsPage />} />
                  <Route path="connectors" element={<AdminConnectorsPage />} />
                  <Route path="availability" element={<AdminAvailabilityPage />} />
                  <Route path="bookings" element={<AdminBookingsPage />} />
                  <Route path="users" element={<AdminUsersPage />} />
                  <Route path="data-sources" element={<AdminDataSourcesPage />} />
                  <Route path="import-jobs" element={<AdminImportJobsPage />} />
                  <Route path="reports" element={<AdminReportsPage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                </Route>

                {/* Fallback */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
