import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { adminService } from '@/src/services/admin.service';
import { bookingService } from '@/src/services/booking.service';
import { BookingStatusBadge, ConnectorStatusBadge } from '@/src/components/common/StatusBadge';
import { Button } from '@/src/components/common/Button';
import { Input, Select } from '@/src/components/common/FormControls';
import { Modal } from '@/src/components/common/Modal';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatInr, formatTimestamp } from '@/src/utils/format';
import type { ConnectorStatus } from '@/src/types';

const CONNECTOR_PAGE_SIZE = 50;

export function AdminOperatorsPage() {
  const query = useQuery({
    queryKey: ['admin-operators'],
    queryFn: () => adminService.getOperators(),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Charging Operators
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Registered CPO networks and OCPI integration status.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-52 rounded-2xl" />
      ) : query.isError ? (
        <ErrorState message="Failed to load operators." onRetry={() => query.refetch()} />
      ) : (
        <>
          <div className="lg:hidden space-y-2.5">
            {query.data?.operators.map((op) => (
              <div key={op.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm text-[#111827]">{op.name}</p>
                  <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                    {op.station_count.toLocaleString('en-IN')} stations
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-mono">{op.code}</span>
                  <span className={op.ocpi_supported ? 'text-[#16A34A] font-medium' : ''}>
                    {op.ocpi_supported ? 'OCPI Supported' : 'Directory only'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">Operator</th>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">OCPI Telemetry</th>
                    <th className="px-4 py-3">Support Phone</th>
                    <th className="px-4 py-3 text-right">Stations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {query.data?.operators.map((op) => (
                    <tr key={op.id} className="h-12">
                      <td className="px-4 font-semibold text-[#111827]">{op.name}</td>
                      <td className="px-4 font-mono text-xs text-[#64748B]">{op.code}</td>
                      <td className="px-4 text-xs">
                        {op.ocpi_supported ? (
                          <span className="font-medium text-[#16A34A]">Supported</span>
                        ) : (
                          <span className="text-[#64748B]">Not connected</span>
                        )}
                      </td>
                      <td className="px-4 text-xs tabular-nums text-[#64748B]">
                        {op.support_phone || '—'}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-[#111827]">
                        {op.station_count.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminConnectorsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [stationSearch, setStationSearch] = useState('');
  const [targetStationId, setTargetStationId] = useState('');
  const [connType, setConnType] = useState('CCS2');
  const [currType, setCurrType] = useState<'AC' | 'DC'>('DC');
  const [maxPowerKw, setMaxPowerKw] = useState('60');

  const query = useQuery({
    queryKey: ['admin-connectors', page],
    queryFn: () => adminService.getConnectors(page, CONNECTOR_PAGE_SIZE),
  });

  const stationsLookup = useQuery({
    queryKey: ['admin-stations-lookup', stationSearch],
    queryFn: () => adminService.getStations({ q: stationSearch || undefined, limit: 25 }),
    enabled: addOpen,
  });

  const addMutation = useMutation({
    mutationFn: () =>
      adminService.addConnector(targetStationId, {
        connector_type: connType,
        current_type: currType,
        max_power_kw: Number(maxPowerKw) || 60,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-connectors'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stations'] });
      setAddOpen(false);
      showToast({ title: 'Connector added to station', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Failed to add connector',
        description: err instanceof Error ? err.message : 'Check fields.',
        variant: 'error',
      });
    },
  });

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / CONNECTOR_PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Connectors Inventory
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            All EVSE connectors indexed across VoltPath and third-party stations ({total.toLocaleString('en-IN')} total ports).
          </p>
        </div>
        <Button type="button" onClick={() => setAddOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
          Add Connector
        </Button>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add EVSE Connector">
        <div className="space-y-4">
          <Input
            label="Filter Station"
            value={stationSearch}
            onChange={(e) => setStationSearch(e.target.value)}
            placeholder="Search station name or city…"
          />
          <Select
            label="Station"
            value={targetStationId}
            onChange={(e) => setTargetStationId(e.target.value)}
            options={[
              { value: '', label: 'Select a charging station…' },
              ...(stationsLookup.data?.stations ?? []).map((s) => ({
                value: s.id,
                label: `${s.name} (${s.city}, ${s.state})`,
              })),
            ]}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Connector Type"
              value={connType}
              onChange={(e) => setConnType(e.target.value)}
              options={[
                { value: 'CCS2', label: 'CCS2' },
                { value: 'Type 2', label: 'Type 2' },
                { value: 'CHAdeMO', label: 'CHAdeMO' },
                { value: 'Bharat DC-001', label: 'Bharat DC-001' },
                { value: 'Bharat AC-001', label: 'Bharat AC-001' },
              ]}
            />
            <Select
              label="Current"
              value={currType}
              onChange={(e) => setCurrType(e.target.value === 'AC' ? 'AC' : 'DC')}
              options={[
                { value: 'DC', label: 'DC' },
                { value: 'AC', label: 'AC' },
              ]}
            />
            <Input
              label="Power (kW)"
              type="number"
              value={maxPowerKw}
              onChange={(e) => setMaxPowerKw(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={addMutation.isPending}
              disabled={!targetStationId}
              onClick={() => addMutation.mutate()}
            >
              Save Connector
            </Button>
          </div>
        </div>
      </Modal>

      {query.isLoading ? (
        <Skeleton className="h-60 rounded-2xl" />
      ) : query.isError ? (
        <ErrorState message="Failed to load connectors." onRetry={() => query.refetch()} />
      ) : (
        <div className="space-y-3">
          <div className="lg:hidden space-y-2.5">
            {query.data?.connectors.map((c) => (
              <div key={c.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-[#2563EB] truncate">{c.evse_uid}</p>
                    <p className="text-sm font-semibold text-[#111827] truncate">{c.station_name}</p>
                  </div>
                  <ConnectorStatusBadge status={c.status as ConnectorStatus} />
                </div>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {c.connector_type} · {c.current_type} · {c.max_power_kw} kW · {c.city}
                </p>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">EVSE UID</th>
                    <th className="px-4 py-3">Station</th>
                    <th className="px-4 py-3">Type / Power</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {query.data?.connectors.map((c) => (
                    <tr key={c.id} className="h-12">
                      <td className="px-4 font-mono text-xs text-[#111827]">{c.evse_uid}</td>
                      <td className="px-4">
                        <p className="font-medium text-[#111827]">{c.station_name}</p>
                        <p className="text-xs text-[#64748B]">{c.city}</p>
                      </td>
                      <td className="px-4 text-xs tabular-nums text-[#111827]">
                        {c.connector_type} · {c.current_type} · {c.max_power_kw} kW
                      </td>
                      <td className="px-4">
                        <ConnectorStatusBadge status={c.status as ConnectorStatus} />
                      </td>
                      <td className="px-4 text-xs text-[#64748B]">{c.status_source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="h-4 w-4" />}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                Page {page} of {totalPages.toLocaleString('en-IN')}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminAvailabilityPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [slotModalConnector, setSlotModalConnector] = useState<{
    id: string;
    evse_uid: string;
    station_name: string;
  } | null>(null);
  const [slotDate, setSlotDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slotStart, setSlotStart] = useState('10:00');
  const [slotActionStatus, setSlotActionStatus] = useState<'blocked' | 'available'>('blocked');

  const query = useQuery({
    queryKey: ['admin-connectors', page],
    queryFn: () => adminService.getConnectors(page, CONNECTOR_PAGE_SIZE),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      adminService.updateConnectorStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-connectors'] });
      showToast({ title: 'EVSE port status updated', variant: 'success' });
    },
  });

  const slotMutation = useMutation({
    mutationFn: () =>
      adminService.updateSlotStatus({
        connector_id: slotModalConnector!.id,
        slot_date: slotDate,
        start_time: slotStart,
        status: slotActionStatus,
      }),
    onSuccess: (res) => {
      setSlotModalConnector(null);
      showToast({
        title: res.status === 'blocked' ? 'Charging slot blocked' : 'Charging slot unblocked',
        description: `${slotDate} at ${slotStart}`,
        variant: 'success',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Slot update failed',
        description: err instanceof Error ? err.message : 'Unable to update slot.',
        variant: 'error',
      });
    },
  });

  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / CONNECTOR_PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Availability Monitoring
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Monitor live freshness, update operational state, and block/unblock charging slots for VoltPath-controlled EVSEs ({total.toLocaleString('en-IN')} total ports).
        </p>
      </div>

      <Modal
        open={Boolean(slotModalConnector)}
        onClose={() => setSlotModalConnector(null)}
        title={`Manage Charging Slot · ${slotModalConnector?.evse_uid || ''}`}
      >
        <div className="space-y-4">
          <p className="text-xs text-[#64748B]">{slotModalConnector?.station_name}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Date"
              type="date"
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
            />
            <Select
              label="Time Slot"
              value={slotStart}
              onChange={(e) => setSlotStart(e.target.value)}
              options={[
                '08:00',
                '09:00',
                '10:00',
                '11:00',
                '12:00',
                '14:00',
                '15:00',
                '16:00',
                '17:00',
                '18:00',
                '19:00',
                '20:00',
              ].map((t) => ({ value: t, label: t }))}
            />
          </div>
          <Select
            label="Slot State"
            value={slotActionStatus}
            onChange={(e) => setSlotActionStatus(e.target.value === 'available' ? 'available' : 'blocked')}
            options={[
              { value: 'blocked', label: 'Block slot (maintenance / reserved offline)' },
              { value: 'available', label: 'Unblock slot (open for booking)' },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSlotModalConnector(null)}>
              Cancel
            </Button>
            <Button type="button" loading={slotMutation.isPending} onClick={() => slotMutation.mutate()}>
              Apply Slot Change
            </Button>
          </div>
        </div>
      </Modal>

      {query.isLoading ? (
        <Skeleton className="h-60 rounded-2xl" />
      ) : (
        <div className="space-y-3">
          <div className="lg:hidden space-y-2.5">
            {query.data?.connectors.map((c) => (
              <div key={c.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-[#64748B] truncate">{c.evse_uid}</p>
                    <p className="text-sm font-semibold text-[#111827] truncate">{c.station_name}</p>
                  </div>
                  <ConnectorStatusBadge status={c.status as ConnectorStatus} />
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
                  <span className="text-[11px] text-[#64748B] tabular-nums">
                    {formatTimestamp(c.last_updated_at)}
                  </span>
                  {c.availability_mode === 'voltpath_slots' ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setSlotModalConnector({
                            id: c.id,
                            evse_uid: c.evse_uid,
                            station_name: c.station_name,
                          })
                        }
                        leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                      >
                        Slots
                      </Button>
                      <select
                        value={c.status}
                        onChange={(e) =>
                          updateMutation.mutate({ id: c.id, status: e.target.value })
                        }
                        aria-label={`Set status for ${c.evse_uid}`}
                        className="h-10 rounded-xl border border-[#E2E8F0] bg-white px-2.5 text-base text-[#111827]"
                      >
                        <option value="available">Available</option>
                        <option value="occupied">Occupied</option>
                        <option value="reserved">Reserved</option>
                        <option value="out_of_service">Out of service</option>
                      </select>
                    </div>
                  ) : (
                    <span className="text-xs text-[#94A3B8]">External network</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <tr className="text-left text-xs font-medium text-[#64748B]">
                    <th className="px-4 py-3">EVSE</th>
                    <th className="px-4 py-3">Station</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {query.data?.connectors.map((c) => (
                    <tr key={c.id} className="h-12">
                      <td className="px-4 font-mono text-xs text-[#111827]">{c.evse_uid}</td>
                      <td className="px-4 text-xs text-[#111827]">{c.station_name}</td>
                      <td className="px-4">
                        <ConnectorStatusBadge status={c.status as ConnectorStatus} />
                      </td>
                      <td className="px-4 text-xs text-[#64748B] tabular-nums">
                        {formatTimestamp(c.last_updated_at)}
                      </td>
                      <td className="px-4 text-right">
                        {c.availability_mode === 'voltpath_slots' ? (
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setSlotModalConnector({
                                  id: c.id,
                                  evse_uid: c.evse_uid,
                                  station_name: c.station_name,
                                })
                              }
                              leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                            >
                              Slots
                            </Button>
                            <select
                              value={c.status}
                              onChange={(e) =>
                                updateMutation.mutate({ id: c.id, status: e.target.value })
                              }
                              aria-label={`Set status for ${c.evse_uid}`}
                              className="h-8 rounded-lg border border-[#E2E8F0] bg-white px-2 text-xs text-[#111827]"
                            >
                              <option value="available">Available</option>
                              <option value="occupied">Occupied</option>
                              <option value="reserved">Reserved</option>
                              <option value="out_of_service">Out of service</option>
                            </select>
                          </div>
                        ) : (
                          <span className="text-xs text-[#94A3B8]">External network</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                leftIcon={<ChevronLeft className="h-4 w-4" />}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                Page {page} of {totalPages.toLocaleString('en-IN')}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminBookingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [status, setStatus] = useState('');

  const query = useQuery({
    queryKey: ['admin-bookings', status],
    queryFn: () => adminService.getBookings(status || undefined),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => bookingService.cancel(id, 'Cancelled by administrator'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
      showToast({ title: 'Booking cancelled', variant: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Booking Management
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Inspect platform slot reservations and manage cancellations.
          </p>
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-10 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
        >
          <option value="">All booking statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : (query.data?.bookings.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
          No bookings found matching the selected filter.
        </div>
      ) : (
        <>
          <div className="lg:hidden space-y-2.5">
            {query.data?.bookings.map((b) => (
              <div key={b.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#2563EB]">
                    {b.booking_reference}
                  </span>
                  <BookingStatusBadge status={b.status} />
                </div>
                <p className="text-sm font-semibold text-[#111827]">{b.station_name}</p>
                <p className="text-xs text-[#64748B]">
                  {b.user_name} · {b.connector_type} · {b.slot_date} {b.start_time}–{b.end_time}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-[#F1F5F9]">
                  <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                    {formatInr(b.estimated_amount_inr)}
                  </span>
                  {b.status === 'confirmed' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => cancelMutation.mutate(b.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3">Station & Port</th>
                  <th className="px-4 py-3">Slot</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {query.data?.bookings.map((b) => (
                  <tr key={b.id} className="h-12">
                    <td className="px-4 font-mono text-xs font-semibold text-[#111827]">
                      {b.booking_reference}
                    </td>
                    <td className="px-4">
                      <p className="font-medium text-[#111827]">{b.user_name}</p>
                      <p className="text-xs text-[#64748B]">{b.user_email}</p>
                    </td>
                    <td className="px-4 text-xs text-[#111827]">
                      {b.station_name} · {b.connector_type}
                    </td>
                    <td className="px-4 text-xs tabular-nums text-[#64748B]">
                      {b.slot_date} {b.start_time}–{b.end_time}
                    </td>
                    <td className="px-4">
                      <BookingStatusBadge status={b.status} />
                    </td>
                    <td className="px-4 text-right font-mono tabular-nums text-[#111827]">
                      {formatInr(b.estimated_amount_inr)}
                    </td>
                    <td className="px-4 text-right">
                      {b.status === 'confirmed' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => cancelMutation.mutate(b.id)}
                        >
                          Cancel
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}
    </div>
  );
}

export function AdminUsersPage() {
  const query = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => adminService.getUsers(),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Registered Users
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Accounts registered on VoltPath with vehicle and booking counts.
        </p>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : (
        <>
          <div className="lg:hidden space-y-2.5">
            {query.data?.users.map((u) => (
              <div key={u.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[#111827] truncate">{u.name}</p>
                    <p className="text-xs text-[#64748B] truncate">{u.email}</p>
                  </div>
                  <span className="capitalize text-xs font-semibold text-[#2563EB] shrink-0">
                    {u.role}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#64748B] pt-1 tabular-nums">
                  <span>
                    {u.vehicle_count} vehicles · {u.booking_count} bookings
                  </span>
                  <span>{formatTimestamp(u.created_at)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-left text-xs font-medium text-[#64748B]">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Vehicles</th>
                  <th className="px-4 py-3 text-right">Bookings</th>
                  <th className="px-4 py-3 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {query.data?.users.map((u) => (
                  <tr key={u.id} className="h-12">
                    <td className="px-4">
                      <p className="font-medium text-[#111827]">{u.name}</p>
                      <p className="text-xs text-[#64748B]">{u.email}</p>
                    </td>
                    <td className="px-4 capitalize text-xs font-semibold text-[#2563EB]">
                      {u.role}
                    </td>
                    <td className="px-4 text-xs tabular-nums text-[#64748B]">{u.phone || '—'}</td>
                    <td className="px-4 text-right font-mono tabular-nums">{u.vehicle_count}</td>
                    <td className="px-4 text-right font-mono tabular-nums">{u.booking_count}</td>
                    <td className="px-4 text-right text-xs text-[#64748B] tabular-nums">
                      {formatTimestamp(u.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}
    </div>
  );
}
