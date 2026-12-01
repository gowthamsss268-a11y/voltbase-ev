import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CreditCard,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { stationService } from '@/src/services/station.service';
import { vehicleService } from '@/src/services/vehicle.service';
import { bookingService } from '@/src/services/booking.service';
import { ConnectorCard } from '@/src/components/stations/ConnectorCard';
import { Button } from '@/src/components/common/Button';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatInr } from '@/src/utils/format';
import { useIsMobileViewport } from '@/src/hooks/useMediaQuery';
import { MobileBookingView } from '@/src/components/mobile/MobileBookingView';
import type { Booking, PaymentRecord } from '@/src/types';

function getUpcomingDates(days = 7): string[] {
  const result: string[] = [];
  const base = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    result.push(d.toISOString().slice(0, 10));
  }
  return result;
}

export function BookingPage() {
  const isMobileViewport = useIsMobileViewport();
  const { stationId } = useParams<{ stationId: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const dates = useMemo(() => getUpcomingDates(7), []);
  const [selectedDate, setSelectedDate] = useState(dates[0]);
  const [selectedConnectorId, setSelectedConnectorId] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');

  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [paymentRecord, setPaymentRecord] = useState<PaymentRecord | null>(null);

  const stationQuery = useQuery({
    queryKey: ['station', stationId],
    queryFn: () => stationService.getById(stationId!),
    enabled: Boolean(stationId),
  });

  const availabilityQuery = useQuery({
    queryKey: ['station-availability', stationId, selectedDate],
    queryFn: () => stationService.getAvailability(stationId!, selectedDate),
    enabled: Boolean(stationId),
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => vehicleService.list(),
  });

  const createBookingMutation = useMutation({
    mutationFn: () =>
      bookingService.create({
        stationId: stationId!,
        connectorId: selectedConnectorId,
        vehicleId: selectedVehicleId || null,
        slotDate: selectedDate,
        startTime: selectedSlot,
        idempotencyKey: `vp-bkg-${stationId}-${selectedConnectorId}-${selectedDate}-${selectedSlot}`,
      }),
    onSuccess: async (res) => {
      setConfirmedBooking(res.booking);
      try {
        const payRes = await bookingService.getPayment(res.booking.id);
        setPaymentRecord(payRes.payment);
      } catch {
        // ignore if payment fetch deferred
      }
      showToast({
        title: 'Slot reserved',
        description: `Reference ${res.booking.booking_reference}`,
        variant: 'success',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Reservation failed',
        description: err instanceof Error ? err.message : 'Unable to confirm booking.',
        variant: 'error',
      });
      availabilityQuery.refetch();
    },
  });

  const testPaymentMutation = useMutation({
    mutationFn: (outcome: 'succeed' | 'fail') =>
      bookingService.confirmTestPayment(
        confirmedBooking!.id,
        outcome,
        `vp-pay-${confirmedBooking!.id}-${outcome}`
      ),
    onSuccess: (res) => {
      setPaymentRecord(res.payment);
      showToast({
        title:
          res.payment.status === 'paid_test'
            ? 'Test sandbox payment completed'
            : 'Test payment marked failed',
        variant: res.payment.status === 'paid_test' ? 'success' : 'error',
      });
    },
    onError: (err) => {
      showToast({
        title: 'Payment update failed',
        description: err instanceof Error ? err.message : 'Unable to update test payment.',
        variant: 'error',
      });
    },
  });

  if (stationQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  const station = stationQuery.data?.station;
  if (!station) {
    return (
      <ErrorState
        title="Station unavailable"
        message="Unable to load station for booking."
        onRetry={() => navigate('/find')}
      />
    );
  }

  if (!station.supports_voltpath_booking) {
    return (
      <div className="max-w-2xl mx-auto rounded-2xl border border-[#E2E8F0] bg-white p-8 space-y-4">
        <AlertTriangle className="h-8 w-8 text-[#D97706]" />
        <h1 className="font-display text-2xl font-bold text-[#0B1220]">
          VoltPath Booking Not Supported Here
        </h1>
        <p className="text-sm text-[#64748B] leading-relaxed">
          <strong>{station.name}</strong> is operated by {station.operator_name} and is not connected to the VoltPath reservation controller. VoltPath never simulates bookings for third-party chargers.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <Link to={`/stations/${encodeURIComponent(station.id)}`}>
            <Button variant="outline">Back to Station Details</Button>
          </Link>
          {station.operator_booking_url && (
            <a
              href={station.operator_booking_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-[10px] bg-[#2563EB] text-sm font-medium text-white hover:bg-[#1D4ED8]"
            >
              Visit Operator Website
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
    );
  }

  const connectors = availabilityQuery.data?.connectors ?? station.connectors;
  const slots = selectedConnectorId
    ? availabilityQuery.data?.slotsByConnector?.[selectedConnectorId] ?? []
    : [];
  const vehicles = vehiclesQuery.data?.vehicles ?? [];

  if (isMobileViewport) {
    return (
      <MobileBookingView
        station={station}
        connectors={connectors}
        dates={dates}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        selectedConnectorId={selectedConnectorId}
        onSelectConnectorId={setSelectedConnectorId}
        selectedSlot={selectedSlot}
        onSelectSlot={setSelectedSlot}
        selectedVehicleId={selectedVehicleId}
        onSelectVehicleId={setSelectedVehicleId}
        slots={slots}
        slotsLoading={availabilityQuery.isLoading}
        vehicles={vehicles}
        submittingBooking={createBookingMutation.isPending}
        onConfirmBooking={() => createBookingMutation.mutate()}
        confirmedBooking={confirmedBooking}
        paymentRecord={paymentRecord}
        submittingPayment={testPaymentMutation.isPending}
        onTestPayment={(outcome) => testPaymentMutation.mutate(outcome)}
      />
    );
  }

  // Confirmed Booking + Test Sandbox Payment Checkout Step
  if (confirmedBooking) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-7 w-7 text-[#16A34A] shrink-0 mt-0.5" />
            <div>
              <p className="font-mono text-xs font-semibold text-[#2563EB]">
                Booking Reference {confirmedBooking.booking_reference}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1220]">
                Charging Slot Reserved
              </h1>
              <p className="mt-1 text-sm text-[#64748B]">
                Confirmed by VoltPath Slot Controller for {confirmedBooking.slot_date} ({confirmedBooking.start_time}–{confirmedBooking.end_time}).
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-[#64748B]">Station</p>
              <p className="font-semibold text-[#111827]">{confirmedBooking.station_name}</p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Charging Port</p>
              <p className="font-semibold text-[#111827]">
                {confirmedBooking.connector_type} · {confirmedBooking.max_power_kw} kW ({confirmedBooking.evse_uid})
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Estimated Session Tariff</p>
              <p className="font-semibold text-[#111827] tabular-nums">
                {confirmedBooking.pricing_verified
                  ? `${formatInr(confirmedBooking.estimated_amount_inr)} (est. ${confirmedBooking.estimated_kwh} kWh)`
                  : 'Tariff unverified'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64748B]">Payment Status</p>
              <p className="font-semibold text-[#111827] capitalize">
                {(paymentRecord?.status || confirmedBooking.payment_status || 'pending').replace('_', ' ')}
              </p>
            </div>
          </div>

          {/* Transparent Test Sandbox Payment Section */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 text-[#D97706] shrink-0 mt-0.5" />
              <div className="text-xs text-[#92400E]">
                <p className="font-semibold text-[#111827]">
                  Test Payment Environment (Sandbox)
                </p>
                <p className="mt-0.5">
                  No live payment gateway is connected. This step tests backend payment state transitions without processing real money or collecting card details.
                </p>
              </div>
            </div>

            {(!paymentRecord || paymentRecord.status === 'pending' || paymentRecord.status === 'failed') && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  size="sm"
                  loading={testPaymentMutation.isPending}
                  onClick={() => testPaymentMutation.mutate('succeed')}
                  leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                >
                  Complete Test Checkout ({formatInr(confirmedBooking.estimated_amount_inr)})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={testPaymentMutation.isPending}
                  onClick={() => testPaymentMutation.mutate('fail')}
                >
                  Test Failed Payment State
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
            <Link to="/bookings">
              <Button>View My Bookings</Button>
            </Link>
            <Link to="/find">
              <Button variant="outline">Back to Map</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const selectedConnector = connectors.find((c) => c.id === selectedConnectorId);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <Link
          to={`/stations/${encodeURIComponent(station.id)}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to station details
        </Link>
        <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Book Charging Slot
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          {station.name} · {station.address}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Step 1: Select Connector */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#111827]">
              1. Select EVSE Connector
            </h2>
            <div className="space-y-2.5">
              {connectors.map((c) => (
                <ConnectorCard
                  key={c.id}
                  connector={c}
                  selected={selectedConnectorId === c.id}
                  onSelect={() => {
                    if (c.status === 'out_of_service') {
                      showToast({
                        title: 'Connector out of service',
                        description: 'Please select an operational connector.',
                        variant: 'error',
                      });
                      return;
                    }
                    setSelectedConnectorId(c.id);
                    setSelectedSlot('');
                  }}
                />
              ))}
            </div>
          </section>

          {/* Step 2: Select Date & Time Slot */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#111827]">
                2. Choose Date & Available Time Slot
              </h2>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#2563EB]" />
                <select
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setSelectedSlot('');
                  }}
                  aria-label="Booking date"
                  className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#111827]"
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!selectedConnectorId ? (
              <p className="text-sm text-[#64748B]">
                Select a connector above to inspect real-time slot availability for {selectedDate}.
              </p>
            ) : availabilityQuery.isLoading ? (
              <Skeleton className="h-28 w-full" />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {slots.map((slot) => {
                  const disabled = slot.status !== 'available';
                  const isSelected = selectedSlot === slot.startTime;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSelectedSlot(slot.startTime)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors tabular-nums ${
                        disabled
                          ? 'border-[#F1F5F9] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                          : isSelected
                          ? 'border-[#2563EB] bg-[#2563EB] text-white cursor-pointer'
                          : 'border-[#E2E8F0] bg-white text-[#111827] hover:border-[#2563EB] cursor-pointer'
                      }`}
                    >
                      <p className="text-xs font-semibold">
                        {slot.startTime} – {slot.endTime}
                      </p>
                      <p
                        className={`text-[11px] mt-0.5 capitalize ${
                          isSelected ? 'text-white/90' : 'text-[#64748B]'
                        }`}
                      >
                        {slot.status}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 3: Select Vehicle */}
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#111827]">
                3. Select Vehicle (Optional)
              </h2>
              <Link to="/vehicles" className="text-xs font-semibold text-[#2563EB] hover:underline">
                Manage Vehicles
              </Link>
            </div>
            {vehicles.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No saved vehicles on your account. You may proceed or add a vehicle first.
              </p>
            ) : (
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                aria-label="Select vehicle"
                className="w-full h-11 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827]"
              >
                <option value="">Select a saved EV…</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.brand} {v.model} ({v.compatible_connectors.join(', ')})
                  </option>
                ))}
              </select>
            )}
          </section>
        </div>

        {/* Review Summary Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#111827]">Booking Summary</h2>

            <div className="space-y-2.5 text-sm border-y border-[#F1F5F9] py-4">
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Station</span>
                <span className="font-medium text-[#111827] text-right">{station.name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Connector</span>
                <span className="font-medium text-[#111827]">
                  {selectedConnector
                    ? `${selectedConnector.connector_type} (${selectedConnector.max_power_kw} kW)`
                    : 'Not selected'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Date</span>
                <span className="font-medium text-[#111827] tabular-nums">{selectedDate}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Time Slot</span>
                <span className="font-medium text-[#111827] tabular-nums">
                  {selectedSlot || 'Not selected'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Verified Tariff</span>
                <span className="font-medium text-[#111827] tabular-nums">
                  {station.pricing_verified ? station.pricing_text : 'Unverified'}
                </span>
              </div>
            </div>

            <Button
              type="button"
              disabled={!selectedConnectorId || !selectedSlot}
              loading={createBookingMutation.isPending}
              onClick={() => createBookingMutation.mutate()}
              className="w-full h-11"
            >
              Confirm Booking
            </Button>

            <p className="text-[11px] text-[#64748B] leading-relaxed">
              Your reservation is confirmed only after the VoltPath Slot Controller validates connector availability on the server.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
