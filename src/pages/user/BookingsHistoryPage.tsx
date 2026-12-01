import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CreditCard, ChevronLeft, ChevronRight } from 'lucide-react';
import { bookingService } from '@/src/services/booking.service';
import { BookingStatusBadge } from '@/src/components/common/StatusBadge';
import { Button } from '@/src/components/common/Button';
import { ConfirmDialog, Modal } from '@/src/components/common/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatInr, formatTimestamp } from '@/src/utils/format';
import type { Booking } from '@/src/types';

export function BookingsHistoryPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['bookings', statusFilter, page],
    queryFn: () => bookingService.list({ status: statusFilter || undefined, page, limit: 10 }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => bookingService.cancel(id, 'Cancelled by driver'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      setCancelTarget(null);
      setDetailBooking(null);
      showToast({ title: 'Booking cancelled', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Cancellation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    },
  });

  const payTestMutation = useMutation({
    mutationFn: (bookingId: string) =>
      bookingService.confirmTestPayment(bookingId, 'succeed', `vp-pay-${bookingId}-succeed`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      setDetailBooking(null);
      showToast({ title: 'Test sandbox payment completed', variant: 'success' });
    },
    onError: (err) => {
      showToast({
        title: 'Payment update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    },
  });

  const bookings = bookingsQuery.data?.bookings ?? [];
  const total = bookingsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 10));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
            Booking History
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Inspect upcoming, completed, and cancelled VoltPath charging reservations.
          </p>
        </div>
        <Link to="/find">
          <Button>Find Chargers</Button>
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl w-full sm:w-fit overflow-x-auto no-scrollbar">
        {[
          { value: '', label: 'All' },
          { value: 'confirmed', label: 'Upcoming' },
          { value: 'completed', label: 'Completed' },
          { value: 'cancelled', label: 'Cancelled' },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => {
              setStatusFilter(tab.value);
              setPage(1);
            }}
            className={`flex-1 sm:flex-none min-h-[40px] lg:min-h-0 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === tab.value
                ? 'bg-white text-[#111827] shadow-xs'
                : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {bookingsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : bookingsQuery.isError ? (
        <ErrorState
          message="Unable to load your bookings."
          onRetry={() => bookingsQuery.refetch()}
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title="No bookings found"
          description="When you book a charging slot at a VoltPath partner hub, your reservation record appears here."
          action={
            <Link to="/find">
              <Button size="sm">Explore Stations</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                  <span className="font-mono font-semibold text-[#111827]">{b.booking_reference}</span>
                  <span>·</span>
                  <span className="tabular-nums">
                    {b.slot_date} · {b.start_time}–{b.end_time}
                  </span>
                  <span>·</span>
                  <span>
                    {b.connector_type} ({b.max_power_kw} kW)
                  </span>
                </div>
                <h2 className="text-base font-semibold text-[#111827]">{b.station_name}</h2>
                <p className="text-xs text-[#64748B]">
                  {b.station_address} · Payment:{' '}
                  <span className="font-medium text-[#111827] capitalize">
                    {(b.payment_status || 'pending').replace('_', ' ')}
                  </span>
                  {b.pricing_verified && b.estimated_amount_inr !== null && (
                    <> · {formatInr(b.estimated_amount_inr)}</>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <BookingStatusBadge status={b.status} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDetailBooking(b)}
                >
                  Details
                </Button>
                {b.status === 'confirmed' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-[#DC2626] hover:bg-red-50"
                    onClick={() => setCancelTarget(b)}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          ))}

          {totalPages > 1 && (
            <div className="pt-3 flex items-center justify-between text-xs text-[#64748B]">
              <span className="tabular-nums">
                Page {page} of {totalPages} ({total} bookings)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Booking Details Modal */}
      <Modal
        open={Boolean(detailBooking)}
        onClose={() => setDetailBooking(null)}
        title={`Booking ${detailBooking?.booking_reference ?? ''}`}
        description={detailBooking?.station_name}
      >
        {detailBooking && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] rounded-xl p-4 border border-[#E2E8F0]">
              <div>
                <p className="text-[#64748B]">Date & Window</p>
                <p className="font-semibold text-[#111827] tabular-nums mt-0.5">
                  {detailBooking.slot_date} · {detailBooking.start_time}–{detailBooking.end_time}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Status</p>
                <div className="mt-0.5">
                  <BookingStatusBadge status={detailBooking.status} />
                </div>
              </div>
              <div>
                <p className="text-[#64748B]">EVSE Connector</p>
                <p className="font-semibold text-[#111827] mt-0.5">
                  {detailBooking.connector_type} ({detailBooking.evse_uid})
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Test Payment</p>
                <p className="font-semibold text-[#111827] mt-0.5 capitalize">
                  {(detailBooking.payment_status || 'pending').replace('_', ' ')} (
                  {formatInr(detailBooking.estimated_amount_inr)})
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Vehicle</p>
                <p className="font-semibold text-[#111827] mt-0.5">
                  {detailBooking.vehicle_brand
                    ? `${detailBooking.vehicle_brand} ${detailBooking.vehicle_model}`
                    : 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-[#64748B]">Created</p>
                <p className="font-semibold text-[#111827] mt-0.5">
                  {formatTimestamp(detailBooking.created_at)}
                </p>
              </div>
            </div>

            {detailBooking.status === 'confirmed' &&
              (detailBooking.payment_status === 'pending' ||
                detailBooking.payment_status === 'failed') && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#92400E]">
                    Test sandbox payment is {detailBooking.payment_status}.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    loading={payTestMutation.isPending}
                    onClick={() => payTestMutation.mutate(detailBooking.id)}
                    leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                  >
                    Complete Test Payment
                  </Button>
                </div>
              )}

            <div className="flex justify-end gap-3 pt-2">
              {detailBooking.status === 'confirmed' && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => setCancelTarget(detailBooking)}
                >
                  Cancel Booking
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDetailBooking(null)}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && cancelMutation.mutate(cancelTarget.id)}
        title="Cancel Charging Reservation"
        message={`Are you sure you want to cancel booking ${cancelTarget?.booking_reference} at ${cancelTarget?.station_name}?`}
        confirmLabel="Cancel Booking"
        loading={cancelMutation.isPending}
      />
    </div>
  );
}
