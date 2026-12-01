import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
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
} from 'lucide-react';
import { stationService } from '@/src/services/station.service';
import { vehicleService } from '@/src/services/vehicle.service';
import { ConnectorCard } from '@/src/components/stations/ConnectorCard';
import { VoltPathMap } from '@/src/components/maps/VoltPathMap';
import { VerificationBadge } from '@/src/components/common/StatusBadge';
import { Button } from '@/src/components/common/Button';
import { ErrorState, Skeleton } from '@/src/components/common/Feedback';
import { useAuth } from '@/src/contexts/AuthContext';
import { useToast } from '@/src/contexts/ToastContext';
import { useIsMobileViewport } from '@/src/hooks/useMediaQuery';
import { MobileStationDetailsView } from '@/src/components/mobile/MobileStationDetailsView';
import {
  formatTimestamp,
  getGoogleMapsDirectionsUrl,
  getSourceLabel,
} from '@/src/utils/format';
import type { Station } from '@/src/types';

export function StationDetailsPage() {
  const isMobileViewport = useIsMobileViewport();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const stateStation = (location.state as { station?: Station } | null)?.station;
  const isEphemeralPlace = Boolean(id?.startsWith('gp_'));

  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => stationService.getPublicConfig(),
  });

  const stationQuery = useQuery({
    queryKey: ['station', id],
    queryFn: () => stationService.getById(id!),
    enabled: Boolean(id) && !isEphemeralPlace,
    initialData: stateStation ? { station: stateStation } : undefined,
  });

  const availabilityQuery = useQuery({
    queryKey: ['station-availability', id],
    queryFn: () => stationService.getAvailability(id!),
    enabled: Boolean(id) && !isEphemeralPlace,
  });

  const favouritesQuery = useQuery({
    queryKey: ['favourites'],
    queryFn: () => stationService.getFavourites(),
    enabled: isAuthenticated,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => vehicleService.list(),
    enabled: isAuthenticated && isMobileViewport,
  });

  const station = isEphemeralPlace ? stateStation : stationQuery.data?.station;
  const isFavourite = Boolean(
    station && favouritesQuery.data?.favourites.some((f) => f.id === station.id)
  );

  const handleToggleFav = async () => {
    if (!station) return;
    if (!isAuthenticated) {
      showToast({
        title: 'Sign in required',
        description: 'Please sign in to save favourite stations.',
        variant: 'info',
      });
      return;
    }
    try {
      if (isFavourite) {
        await stationService.removeFavourite(station.id);
      } else {
        await stationService.addFavourite(station.id);
      }
      favouritesQuery.refetch();
    } catch (err) {
      showToast({
        title: 'Could not update favourites',
        description: err instanceof Error ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  };

  if (stationQuery.isLoading && !station) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!station) {
    return (
      <div className="mx-auto max-w-[800px] px-4 py-16">
        <ErrorState
          title="Station not found"
          message="This station record could not be loaded or may no longer be active."
          onRetry={() => navigate('/find')}
        />
      </div>
    );
  }

  const connectors = availabilityQuery.data?.connectors ?? station.connectors;
  const mapsApiKey =
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || configQuery.data?.mapsApiKey || '';

  if (isMobileViewport) {
    return (
      <MobileStationDetailsView
        station={station}
        connectors={connectors}
        mapsApiKey={mapsApiKey}
        isFavourite={isFavourite}
        isEphemeralPlace={isEphemeralPlace}
        onToggleFavourite={handleToggleFav}
        vehicles={vehiclesQuery.data?.vehicles ?? []}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <Link
          to="/find"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#111827]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to station finder
        </Link>
      </div>

      {/* Header Summary Card */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span className="font-semibold text-[#2563EB]">{station.operator_name}</span>
              {station.ownership && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase tracking-wide font-medium">{station.ownership}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{getSourceLabel(station.source)}</span>
              {station.external_id && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">{station.external_id}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <VerificationBadge status={station.verification_status} />
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight">
              {station.name}
            </h1>

            <p className="text-sm sm:text-base text-[#64748B]">
              {station.address}
              {station.city ? `, ${station.city}` : ''}
              {station.district && station.district.toLowerCase() !== station.city.toLowerCase()
                ? `, ${station.district} District`
                : ''}
              {station.state ? `, ${station.state}` : ''}
              {station.pincode ? ` — ${station.pincode}` : ''}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-[#111827]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#2563EB]" />
                {station.operating_hours || 'Operating hours unverified'}
              </span>
              <span className="inline-flex items-center gap-1.5 capitalize">
                <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                {station.access_type.replace('_', ' ')} access
              </span>
              {station.source_updated_at && (
                <span className="text-xs text-[#64748B]">
                  Source data: {station.source_updated_at}
                </span>
              )}
              {station.contact_phone && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="h-4 w-4 text-[#2563EB]" />
                  {station.contact_phone}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!isEphemeralPlace && (
              <Button
                type="button"
                variant="outline"
                onClick={handleToggleFav}
                leftIcon={
                  <Heart
                    className={`h-4 w-4 ${isFavourite ? 'fill-[#DC2626] text-[#DC2626]' : ''}`}
                  />
                }
              >
                {isFavourite ? 'Saved' : 'Save'}
              </Button>
            )}

            <a
              href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] border border-[#E2E8F0] bg-white text-sm font-medium text-[#111827] hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <Navigation className="h-4 w-4 text-[#2563EB]" />
              Directions
            </a>

            {station.supports_voltpath_booking && (
              <Link
                to={`/book/${encodeURIComponent(station.id)}`}
                className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-[10px] bg-[#2563EB] text-sm font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <CalendarPlus className="h-4 w-4" />
                Book Charging Slot
              </Link>
            )}
          </div>
        </div>

        {/* Honest Booking / Integration Notice for Non-VoltPath Stations */}
        {!station.supports_voltpath_booking && (
          <div className="mt-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Info className="h-5 w-5 text-[#2563EB] shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-[#64748B]">
                <p className="font-semibold text-[#111827]">
                  External operator station — VoltPath online slot booking is unavailable
                </p>
                <p className="mt-0.5">
                  This charging location is operated by {station.operator_name}. VoltPath does not reserve third-party bays without an authorised OCPI reservation link.
                </p>
              </div>
            </div>
            {station.operator_booking_url && (
              <a
                href={station.operator_booking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF] whitespace-nowrap shrink-0"
              >
                Visit Operator
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* Main Content Grid: Connectors + Map/Tariff */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0B1220]">
                Connectors & EVSE Ports
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {station.availability_mode === 'unavailable'
                  ? 'Live telemetry is not supplied for this station; connector status is marked Unknown.'
                  : `Availability mode: ${station.availability_mode.replace('_', ' ')} · Updated ${formatTimestamp(
                      station.last_synced_at
                    )}`}
              </p>
            </div>
            <span className="text-xs font-medium text-[#64748B] tabular-nums">
              {connectors.length} {connectors.length === 1 ? 'port' : 'ports'}
            </span>
          </div>

          <div className="space-y-3">
            {connectors.map((c) => (
              <ConnectorCard key={c.id} connector={c} />
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="h-64 w-full">
              <VoltPathMap
                apiKey={mapsApiKey}
                stations={[station]}
                selectedStation={station}
                onSelectStation={() => {}}
                center={{ lat: station.lat, lng: station.lng }}
                zoom={15}
                heightClassName="h-64 w-full"
              />
            </div>
            <div className="p-4 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
              <span className="font-mono tabular-nums">
                {station.lat.toFixed(5)}, {station.lng.toFixed(5)}
              </span>
              <a
                href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#2563EB] hover:underline"
              >
                Open in Google Maps
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
            <h3 className="text-base font-semibold text-[#111827]">Tariff & Amenities</h3>

            <div>
              <p className="text-xs text-[#64748B]">Charging Tariff</p>
              <p className="mt-1 text-sm font-semibold text-[#111827] tabular-nums">
                {station.pricing_verified && station.pricing_text
                  ? station.pricing_text
                  : 'Pricing unverified — confirm tariff at station or operator app'}
              </p>
            </div>

            <div className="pt-3 border-t border-[#F1F5F9]">
              <p className="text-xs text-[#64748B]">Site Amenities</p>
              {station.amenities && station.amenities.length > 0 ? (
                <p className="mt-1 text-sm text-[#111827] leading-relaxed">
                  {station.amenities.join(' · ')}
                </p>
              ) : (
                <p className="mt-1 text-sm text-[#64748B]">No amenity details provided.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
