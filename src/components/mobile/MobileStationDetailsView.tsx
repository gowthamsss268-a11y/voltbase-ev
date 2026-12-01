import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Navigation,
  Phone,
  Clock,
  ShieldCheck,
  ExternalLink,
  Heart,
  CalendarPlus,
  Info,
  Share2,
  Car,
} from 'lucide-react';
import { ConnectorCard } from '@/src/components/stations/ConnectorCard';
import { VoltPathMap } from '@/src/components/maps/VoltPathMap';
import { VerificationBadge } from '@/src/components/common/StatusBadge';
import { useToast } from '@/src/contexts/ToastContext';
import {
  formatTimestamp,
  getGoogleMapsDirectionsUrl,
  getSourceLabel,
} from '@/src/utils/format';
import type { EvseConnector, Station, Vehicle } from '@/src/types';

interface MobileStationDetailsViewProps {
  station: Station;
  connectors: EvseConnector[];
  mapsApiKey: string;
  isFavourite: boolean;
  isEphemeralPlace: boolean;
  onToggleFavourite: () => void;
  vehicles?: Vehicle[];
}

export function MobileStationDetailsView({
  station,
  connectors,
  mapsApiKey,
  isFavourite,
  isEphemeralPlace,
  onToggleFavourite,
  vehicles = [],
}: MobileStationDetailsViewProps) {
  const { showToast } = useToast();

  const defaultVehicle = vehicles.find((v) => v.is_default) || vehicles[0];
  const stationTypes = new Set(connectors.map((c) => c.connector_type));
  const matchedConnectors = defaultVehicle
    ? defaultVehicle.compatible_connectors.filter((c) => stationTypes.has(c))
    : [];

  const handleShare = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${station.name} — VoltPath`,
          text: `${station.operator_name} EV Charging Station at ${station.address}`,
          url: shareUrl,
        });
        return;
      } catch {
        // user dismissed share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast({ title: 'Station link copied', variant: 'success' });
    } catch {
      showToast({ title: 'Copy link from address bar', variant: 'info' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] mobile-tap-clean">
      {/* Compact Sticky iOS Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md pt-safe">
        <div className="px-3 h-14 flex items-center justify-between gap-2">
          <Link
            to="/find"
            aria-label="Back to station finder"
            className="h-11 w-11 rounded-xl flex items-center justify-center text-[#111827] active:bg-[#F1F5F9] shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <p className="text-sm font-semibold text-[#0B1220] truncate flex-1 text-center">
            {station.name}
          </p>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share station"
              className="h-11 w-11 rounded-xl flex items-center justify-center text-[#111827] active:bg-[#F1F5F9]"
            >
              <Share2 className="h-[18px] w-[18px]" />
            </button>
            {!isEphemeralPlace && (
              <button
                type="button"
                onClick={onToggleFavourite}
                aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
                className="h-11 w-11 rounded-xl flex items-center justify-center active:bg-[#F1F5F9]"
              >
                <Heart
                  className={`h-[19px] w-[19px] ${
                    isFavourite ? 'fill-[#DC2626] text-[#DC2626]' : 'text-[#111827]'
                  }`}
                />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="px-4 pt-4 space-y-4 max-w-2xl mx-auto">
        {/* Hero Station Card */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span className="font-semibold text-[#2563EB]">{station.operator_name}</span>
            <span aria-hidden="true">·</span>
            <span>{getSourceLabel(station.source)}</span>
            <span aria-hidden="true">·</span>
            <VerificationBadge status={station.verification_status} />
          </div>

          <h1 className="font-display text-xl font-bold text-[#0B1220] leading-snug">
            {station.name}
          </h1>

          <p className="text-sm text-[#64748B] leading-relaxed">
            {station.address}
            {station.city ? `, ${station.city}` : ''}
            {station.district && station.district.toLowerCase() !== station.city.toLowerCase()
              ? `, ${station.district}`
              : ''}
            {station.state ? `, ${station.state}` : ''}
            {station.pincode ? ` — ${station.pincode}` : ''}
          </p>

          <div className="pt-2 border-t border-[#F1F5F9] space-y-2 text-xs text-[#111827]">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#2563EB] shrink-0" />
              <span>{station.operating_hours || 'Operating hours unverified'}</span>
            </div>
            <div className="flex items-center gap-2 capitalize">
              <ShieldCheck className="h-4 w-4 text-[#2563EB] shrink-0" />
              <span>{station.access_type.replace('_', ' ')} access</span>
            </div>
            {station.contact_phone && (
              <a
                href={`tel:${station.contact_phone}`}
                className="flex items-center gap-2 text-[#2563EB] font-medium tabular-nums min-h-[32px]"
              >
                <Phone className="h-4 w-4 shrink-0" />
                <span>{station.contact_phone}</span>
              </a>
            )}
          </div>
        </section>

        {/* Vehicle Compatibility Check (when signed in with saved vehicle) */}
        {defaultVehicle && (
          <section
            className={`rounded-2xl border p-3.5 flex items-start gap-3 text-xs ${
              matchedConnectors.length > 0
                ? 'border-emerald-200 bg-emerald-50/70 text-[#166534]'
                : 'border-amber-200 bg-amber-50/70 text-[#92400E]'
            }`}
          >
            <Car className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {matchedConnectors.length > 0
                  ? `Compatible with ${defaultVehicle.brand} ${defaultVehicle.model}`
                  : `Check port fit for ${defaultVehicle.brand} ${defaultVehicle.model}`}
              </p>
              <p className="mt-0.5 opacity-90">
                {matchedConnectors.length > 0
                  ? `Supports ${matchedConnectors.join(', ')} at this station.`
                  : `Your EV lists ${defaultVehicle.compatible_connectors.join(', ')}.`}
              </p>
            </div>
          </section>
        )}

        {/* Map Preview Card */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="h-48 w-full">
            <VoltPathMap
              apiKey={mapsApiKey}
              stations={[station]}
              selectedStation={station}
              onSelectStation={() => {}}
              center={{ lat: station.lat, lng: station.lng }}
              zoom={15}
              heightClassName="h-48 w-full"
            />
          </div>
          <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
            <span className="font-mono tabular-nums">
              {station.lat.toFixed(5)}, {station.lng.toFixed(5)}
            </span>
            <a
              href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#2563EB] inline-flex items-center gap-1"
            >
              <span>Open in Google Maps</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        {/* Honest Non-VoltPath Notice */}
        {!station.supports_voltpath_booking && (
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Info className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div className="text-xs text-[#64748B] leading-relaxed">
                <p className="font-semibold text-[#111827]">
                  External operator — VoltPath slot booking unavailable
                </p>
                <p className="mt-0.5">
                  Operated by {station.operator_name}. VoltPath does not simulate reservations without an authorised integration.
                </p>
              </div>
            </div>
            {station.operator_booking_url && (
              <a
                href={station.operator_booking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-center gap-1.5 text-xs font-semibold text-[#2563EB]"
              >
                Visit Operator Website
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </section>
        )}

        {/* Connectors & EVSE Ports */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1220]">
                Connectors ({connectors.length})
              </h2>
              <p className="text-xs text-[#64748B]">
                {station.availability_mode === 'unavailable'
                  ? 'Live telemetry unavailable — status marked Unknown'
                  : `Updated ${formatTimestamp(station.last_synced_at)}`}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {connectors.map((c) => (
              <ConnectorCard key={c.id} connector={c} />
            ))}
          </div>
        </section>

        {/* Tariff & Amenities */}
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-3">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Charging Tariff</p>
            <p className="mt-0.5 text-sm font-semibold text-[#111827] tabular-nums">
              {station.pricing_verified && station.pricing_text
                ? station.pricing_text
                : 'Tariff unverified — confirm rate with operator'}
            </p>
          </div>
          {station.amenities && station.amenities.length > 0 && (
            <div className="pt-2.5 border-t border-[#F1F5F9]">
              <p className="text-xs font-medium text-[#64748B]">Site Amenities</p>
              <p className="mt-0.5 text-sm text-[#111827]">{station.amenities.join(' · ')}</p>
            </div>
          )}
          {station.source_updated_at && (
            <div className="pt-2.5 border-t border-[#F1F5F9] text-xs text-[#64748B]">
              Registry record date: {station.source_updated_at}
            </div>
          )}
        </section>
      </div>

      {/* Sticky Bottom Action CTA */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-md px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-2xl mx-auto flex items-center gap-2.5">
          <a
            href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
            target="_blank"
            rel="noopener noreferrer"
            className={`min-h-[48px] px-4 rounded-xl border border-[#E2E8F0] bg-white text-sm font-semibold text-[#111827] inline-flex items-center justify-center gap-2 ${
              station.supports_voltpath_booking ? 'shrink-0' : 'flex-1 bg-[#2563EB] text-white border-[#2563EB]'
            }`}
          >
            <Navigation
              className={`h-4 w-4 ${
                station.supports_voltpath_booking ? 'text-[#2563EB]' : 'text-white'
              }`}
            />
            <span>Directions</span>
          </a>

          {station.supports_voltpath_booking && (
            <Link
              to={`/book/${encodeURIComponent(station.id)}`}
              className="flex-1 min-h-[48px] rounded-xl bg-[#2563EB] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 active:bg-[#1D4ED8] shadow-sm"
            >
              <CalendarPlus className="h-4 w-4" />
              <span>Book Charging Slot</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
