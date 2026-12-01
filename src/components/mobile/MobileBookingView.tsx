import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Car,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  MapPin,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { ConnectorCard } from '@/src/components/stations/ConnectorCard';
import { Button } from '@/src/components/common/Button';
import { Skeleton } from '@/src/components/common/Feedback';
import { useToast } from '@/src/contexts/ToastContext';
import { formatInr } from '@/src/utils/format';
import type { Booking, EvseConnector, PaymentRecord, Station, Vehicle } from '@/src/types';

interface SlotOption {
  startTime: string;
  endTime: string;
  status: string;
}

interface MobileBookingViewProps {
  station: Station;
  connectors: EvseConnector[];
  dates: string[];
  selectedDate: string;
  onSelectDate: (d: string) => void;
  selectedConnectorId: string;
  onSelectConnectorId: (id: string) => void;
  selectedSlot: string;
  onSelectSlot: (slot: string) => void;
  selectedVehicleId: string;
  onSelectVehicleId: (id: string) => void;
  slots: SlotOption[];
  slotsLoading: boolean;
  vehicles: Vehicle[];
  submittingBooking: boolean;
  onConfirmBooking: () => void;
  confirmedBooking: Booking | null;
  paymentRecord: PaymentRecord | null;
  submittingPayment: boolean;
  onTestPayment: (outcome: 'succeed' | 'fail') => void;
}

export function MobileBookingView(props: MobileBookingViewProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  const selectedConnector = props.connectors.find((c) => c.id === props.selectedConnectorId);
  const selectedVehicle = props.vehicles.find((v) => v.id === props.selectedVehicleId);
  const currentPaymentStatus =
    props.paymentRecord?.status || props.confirmedBooking?.payment_status || 'pending';

  // Step 6 & 7: Sandbox Payment & Final Confirmation
  if (props.confirmedBooking) {
    const paid = currentPaymentStatus === 'paid_test';
    return (
      <div className="min-h-screen bg-[#F8FAFC] pb-8 mobile-tap-clean">
        <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md px-4 h-14 flex items-center justify-between pt-safe">
          <span className="text-xs font-semibold text-[#2563EB]">
            {paid ? 'Step 7 of 7 · Confirmed' : 'Step 6 of 7 · Checkout'}
          </span>
          <span className="font-mono text-xs font-semibold text-[#111827]">
            {props.confirmedBooking.booking_reference}
          </span>
        </header>

        <div className="px-4 pt-5 space-y-4 max-w-xl mx-auto">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-7 w-7 text-[#16A34A] shrink-0 mt-0.5" />
              <div>
                <h1 className="font-display text-xl font-bold text-[#0B1220]">
                  {paid ? 'Booking & Checkout Complete' : 'Charging Slot Reserved'}
                </h1>
                <p className="mt-1 text-xs text-[#64748B]">
                  Confirmed by VoltPath Slot Controller for {props.confirmedBooking.slot_date} (
                  {props.confirmedBooking.start_time}–{props.confirmedBooking.end_time}).
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Station</span>
                <span className="font-semibold text-[#111827] text-right">
                  {props.confirmedBooking.station_name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Port</span>
                <span className="font-semibold text-[#111827]">
                  {props.confirmedBooking.connector_type} · {props.confirmedBooking.max_power_kw} kW
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Estimated Tariff</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {props.confirmedBooking.pricing_verified
                    ? formatInr(props.confirmedBooking.estimated_amount_inr)
                    : 'Unverified'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Payment Status</span>
                <span className="font-semibold text-[#111827] capitalize">
                  {currentPaymentStatus.replace('_', ' ')}
                </span>
              </div>
            </div>
          </div>

          {!paid && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 text-[#D97706] shrink-0 mt-0.5" />
                <div className="text-xs text-[#92400E]">
                  <p className="font-semibold text-[#111827]">
                    Test Payment Environment (Sandbox)
                  </p>
                  <p className="mt-0.5">
                    No live payment gateway is connected. Test state transition without real money.
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                <Button
                  type="button"
                  loading={props.submittingPayment}
                  onClick={() => props.onTestPayment('succeed')}
                  leftIcon={<CreditCard className="h-4 w-4" />}
                  className="w-full min-h-[48px]"
                >
                  Complete Test Checkout ({formatInr(props.confirmedBooking.estimated_amount_inr)})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={props.submittingPayment}
                  onClick={() => props.onTestPayment('fail')}
                  className="w-full min-h-[44px]"
                >
                  Simulate Failed Payment
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              to="/bookings"
              className="min-h-[48px] rounded-xl bg-[#2563EB] text-sm font-semibold text-white flex items-center justify-center"
            >
              My Bookings
            </Link>
            <Link
              to="/find"
              className="min-h-[48px] rounded-xl border border-[#E2E8F0] bg-white text-sm font-semibold text-[#111827] flex items-center justify-center"
            >
              Back to Map
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const stepLabels = ['Station', 'Connector', 'Date & Slot', 'Vehicle', 'Review'];
  const canAdvance =
    step === 1 ||
    (step === 2 && Boolean(props.selectedConnectorId)) ||
    (step === 3 && Boolean(props.selectedSlot)) ||
    step === 4;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] mobile-tap-clean">
      {/* Sticky Wizard Header */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md pt-safe">
        <div className="px-3 h-14 flex items-center justify-between gap-2">
          {step === 1 ? (
            <Link
              to={`/stations/${encodeURIComponent(props.station.id)}`}
              aria-label="Back to station"
              className="h-11 w-11 rounded-xl flex items-center justify-center text-[#111827]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4 | 5)}
              aria-label="Previous step"
              className="h-11 w-11 rounded-xl flex items-center justify-center text-[#111827] cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}

          <div className="text-center">
            <p className="text-[11px] font-semibold text-[#2563EB]">
              Step {step} of 7 · {stepLabels[step - 1]}
            </p>
            <p className="text-sm font-semibold text-[#0B1220] line-clamp-1">
              {props.station.name}
            </p>
          </div>

          <div className="w-11" />
        </div>

        {/* Visual Progress Bar */}
        <div className="grid grid-cols-5 gap-1 px-4 pb-2.5">
          {stepLabels.map((lbl, idx) => (
            <div
              key={lbl}
              className={`h-1 rounded-full transition-colors ${
                idx + 1 <= step ? 'bg-[#2563EB]' : 'bg-[#E2E8F0]'
              }`}
            />
          ))}
        </div>
      </header>

      <div className="px-4 pt-4 max-w-xl mx-auto space-y-4">
        {/* Step 1: Station Summary */}
        {step === 1 && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#2563EB]">{props.station.operator_name}</p>
                <h1 className="text-lg font-bold text-[#0B1220] mt-0.5">{props.station.name}</h1>
                <p className="text-xs text-[#64748B] mt-1">{props.station.address}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-[#F1F5F9] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Charging Tariff</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {props.station.pricing_verified ? props.station.pricing_text : 'Unverified'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Operating Hours</span>
                <span className="font-semibold text-[#111827]">
                  {props.station.operating_hours || '24 Hours'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Connectors</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {props.connectors.length} EVSE ports
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Select Connector */}
        {step === 2 && (
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#0B1220]">
              Select EVSE Connector
            </h2>
            {props.connectors.map((c) => (
              <ConnectorCard
                key={c.id}
                connector={c}
                selected={props.selectedConnectorId === c.id}
                onSelect={() => {
                  if (c.status === 'out_of_service') {
                    showToast({
                      title: 'Connector out of service',
                      description: 'Please select an operational port.',
                      variant: 'error',
                    });
                    return;
                  }
                  props.onSelectConnectorId(c.id);
                  props.onSelectSlot('');
                }}
              />
            ))}
          </div>
        )}

        {/* Step 3: Select Date & Time Slot */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-[#0B1220] flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#2563EB]" />
                Choose Date
              </h2>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {props.dates.map((d) => {
                  const active = props.selectedDate === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        props.onSelectDate(d);
                        props.onSelectSlot('');
                      }}
                      className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#111827]'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#111827]">Available Time Windows</h3>
              {props.slotsLoading ? (
                <Skeleton className="h-36 w-full rounded-2xl" />
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {props.slots.map((slot) => {
                    const disabled = slot.status !== 'available';
                    const isSelected = props.selectedSlot === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={disabled}
                        onClick={() => props.onSelectSlot(slot.startTime)}
                        className={`min-h-[54px] rounded-xl border px-3 py-2 text-left transition-colors tabular-nums ${
                          disabled
                            ? 'border-[#F1F5F9] bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
                            : isSelected
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-[#E2E8F0] bg-white text-[#111827]'
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          {slot.startTime} – {slot.endTime}
                        </p>
                        <p
                          className={`text-[11px] capitalize mt-0.5 ${
                            isSelected ? 'text-white/85' : 'text-[#64748B]'
                          }`}
                        >
                          {slot.status}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 4: Select Vehicle */}
        {step === 4 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1220]">
                Select Vehicle (Optional)
              </h2>
              <Link to="/vehicles" className="text-xs font-semibold text-[#2563EB]">
                Manage EVs
              </Link>
            </div>

            <button
              type="button"
              onClick={() => props.onSelectVehicleId('')}
              className={`w-full min-h-[56px] rounded-2xl border p-4 text-left flex items-center justify-between ${
                props.selectedVehicleId === ''
                  ? 'border-[#2563EB] bg-[#EFF6FF]/40'
                  : 'border-[#E2E8F0] bg-white'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-[#111827]">Continue without specifying</p>
                <p className="text-xs text-[#64748B]">Reserve port directly</p>
              </div>
              <Car className="h-4 w-4 text-[#64748B]" />
            </button>

            {props.vehicles.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => props.onSelectVehicleId(v.id)}
                className={`w-full rounded-2xl border p-4 text-left ${
                  props.selectedVehicleId === v.id
                    ? 'border-[#2563EB] bg-[#EFF6FF]/40 ring-2 ring-[#2563EB]/15'
                    : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <p className="text-sm font-semibold text-[#111827]">
                  {v.brand} {v.model}
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {v.category} · {v.compatible_connectors.join(', ')}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* Step 5: Review Summary */}
        {step === 5 && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-[#2563EB]" />
              <h2 className="font-display text-lg font-bold text-[#0B1220]">Review Booking</h2>
            </div>

            <div className="space-y-3 text-sm border-y border-[#F1F5F9] py-4">
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Station</span>
                <span className="font-semibold text-[#111827] text-right">{props.station.name}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Connector</span>
                <span className="font-semibold text-[#111827]">
                  {selectedConnector
                    ? `${selectedConnector.connector_type} (${selectedConnector.max_power_kw} kW)`
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Date & Window</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {props.selectedDate} · {props.selectedSlot}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Vehicle</span>
                <span className="font-semibold text-[#111827]">
                  {selectedVehicle
                    ? `${selectedVehicle.brand} ${selectedVehicle.model}`
                    : 'Not specified'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#64748B]">Verified Tariff</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {props.station.pricing_verified ? props.station.pricing_text : 'Unverified'}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#64748B]">
              Reservation is validated atomically on the VoltPath Slot Controller server.
            </p>
          </div>
        )}
      </div>

      {/* Sticky Bottom Step Navigation */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-md px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-xl mx-auto">
          {step < 5 ? (
            <button
              type="button"
              disabled={!canAdvance}
              onClick={() => setStep((s) => Math.min(5, s + 1) as 1 | 2 | 3 | 4 | 5)}
              className="w-full min-h-[48px] rounded-xl bg-[#2563EB] text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-45 active:bg-[#1D4ED8] cursor-pointer"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <Button
              type="button"
              loading={props.submittingBooking}
              onClick={props.onConfirmBooking}
              className="w-full min-h-[48px]"
            >
              Confirm Booking
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
