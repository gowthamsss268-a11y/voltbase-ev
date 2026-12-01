import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '@/src/services/admin.service';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { BookingStatusBadge } from '@/src/components/common/StatusBadge';
import { formatInr, formatTimestamp } from '@/src/utils/format';

export function AdminOverviewPage() {
  const dashQuery = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminService.getDashboard(),
  });

  if (dashQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (dashQuery.isError || !dashQuery.data) {
    return (
      <ErrorState
        message="Unable to load administrator overview metrics."
        onRetry={() => dashQuery.refetch()}
      />
    );
  }

  const data = dashQuery.data;
  const totalStations = data.stationsByVerification.reduce((acc, s) => acc + s.count, 0);
  const verifiedCount =
    data.stationsByVerification.find((s) => s.verification_status === 'verified')?.count ?? 0;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Admin Overview
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Live operational summary queried directly from the VoltPath backend registry.
        </p>
      </div>

      {/* Top KPI Grid (100% real DB aggregates) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Registered Users</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0B1220] tabular-nums">
            {data.totalUsers.toLocaleString('en-IN')}
          </p>
          <Link to="/admin/users" className="mt-2 inline-block text-xs font-medium text-[#2563EB] hover:underline">
            View user directory
          </Link>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Stations (Verified / Total)</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0B1220] tabular-nums">
            {verifiedCount.toLocaleString('en-IN')}{' '}
            <span className="text-lg font-medium text-[#64748B]">
              / {totalStations.toLocaleString('en-IN')}
            </span>
          </p>
          <div className="mt-2 flex items-center gap-3 text-xs font-medium">
            <Link to="/admin/stations" className="text-[#2563EB] hover:underline">
              Manage stations
            </Link>
            <span className="text-[#CBD5E1]">·</span>
            <Link to="/admin/coverage" className="text-[#2563EB] hover:underline">
              India coverage
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Total Slot Bookings</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0B1220] tabular-nums">
            {data.totalBookings.toLocaleString('en-IN')}
          </p>
          <Link to="/admin/bookings" className="mt-2 inline-block text-xs font-medium text-[#2563EB] hover:underline">
            View bookings
          </Link>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <p className="text-xs font-medium text-[#64748B]">Failed Import Jobs</p>
          <p
            className={`mt-2 font-display text-3xl font-bold tabular-nums ${
              data.failedImports > 0 ? 'text-[#DC2626]' : 'text-[#0B1220]'
            }`}
          >
            {data.failedImports.toLocaleString('en-IN')}
          </p>
          <Link to="/admin/import-jobs" className="mt-2 inline-block text-xs font-medium text-[#2563EB] hover:underline">
            Inspect import log
          </Link>
        </div>
      </div>

      {/* State Coverage & Connector Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111827]">Top States by Station Count</h2>
            <Link to="/admin/coverage" className="text-xs font-semibold text-[#2563EB] hover:underline">
              All 36 States & UTs
            </Link>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="pb-2.5 font-medium">State / UT</th>
                  <th className="pb-2.5 font-medium text-right">Stations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.stationsByState.slice(0, 12).map((row) => (
                  <tr key={row.state} className="h-10">
                    <td className="text-[#111827] font-medium">{row.state}</td>
                    <td className="text-right font-mono tabular-nums text-[#111827]">
                      {row.count.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-base font-semibold text-[#111827]">
            Connector Availability Freshness Summary
          </h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Ports without an integrated live telemetry feed remain marked as unknown.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="pb-2.5 font-medium">Reported State</th>
                  <th className="pb-2.5 font-medium text-right">EVSE Ports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.availabilitySummary.map((row) => (
                  <tr key={row.status} className="h-10">
                    <td className="capitalize text-[#111827] font-medium">
                      {row.status.replace('_', ' ')}
                    </td>
                    <td className="text-right font-mono tabular-nums text-[#111827]">
                      {row.count.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Data Ingestion Health */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[#111827]">
            Provider Synchronization Status
          </h2>
          <Link to="/admin/data-sources" className="text-xs font-semibold text-[#2563EB] hover:underline">
            Manage data sources
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                <th className="pb-2.5 font-medium">Provider</th>
                <th className="pb-2.5 font-medium">Status</th>
                <th className="pb-2.5 font-medium">Last Attempt</th>
                <th className="pb-2.5 font-medium text-right">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {data.dataSources.map((ds) => (
                <tr key={ds.id} className="h-11">
                  <td className="font-medium text-[#111827]">{ds.name}</td>
                  <td className="capitalize text-xs font-medium text-[#64748B]">{ds.status}</td>
                  <td className="text-xs text-[#64748B] tabular-nums">
                    {formatTimestamp(ds.last_attempted_at)}
                  </td>
                  <td className="text-right font-mono tabular-nums text-[#111827]">
                    {ds.records_count.toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Bookings */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[#111827]">Recent Booking Activity</h2>
          <Link to="/admin/bookings" className="text-xs font-semibold text-[#2563EB] hover:underline">
            All bookings
          </Link>
        </div>
        {data.recentBookings.length === 0 ? (
          <p className="text-sm text-[#64748B]">No bookings recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="pb-2.5 font-medium">Ref</th>
                  <th className="pb-2.5 font-medium">Driver</th>
                  <th className="pb-2.5 font-medium">Station</th>
                  <th className="pb-2.5 font-medium">Slot</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium text-right">Est. Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {data.recentBookings.map((b) => (
                  <tr key={b.id} className="h-11">
                    <td className="font-mono text-xs font-semibold text-[#111827]">
                      {b.booking_reference}
                    </td>
                    <td className="text-[#111827]">{b.user_name}</td>
                    <td className="text-[#64748B]">{b.station_name}</td>
                    <td className="text-xs tabular-nums text-[#64748B]">
                      {b.slot_date} {b.start_time}
                    </td>
                    <td>
                      <BookingStatusBadge status={b.status} />
                    </td>
                    <td className="text-right font-mono tabular-nums text-[#111827]">
                      {formatInr(b.estimated_amount_inr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
