import { Link } from 'react-router-dom';
import { Navigation, ArrowUpRight, Zap, Heart } from 'lucide-react';
import type { Station } from '@/src/types';
import {
  formatRelativeAge,
  getGoogleMapsDirectionsUrl,
  getSourceLabel,
} from '@/src/utils/format';

interface StationCardProps {
  station: Station;
  isSelected?: boolean;
  isFavourite?: boolean;
  onSelect?: (station: Station) => void;
  onToggleFavourite?: (station: Station) => void;
  compact?: boolean;
}

export function StationCard({
  station,
  isSelected = false,
  isFavourite = false,
  onSelect,
  onToggleFavourite,
  compact = false,
}: StationCardProps) {
  const uniqueConnectors = Array.from(
    new Set(station.connectors.map((c) => c.connector_type))
  );

  const hasLiveStatus = station.availability_mode !== 'unavailable';
  const availCount = station.available_connectors_count;

  return (
    <article
      onClick={() => onSelect?.(station)}
      className={`group rounded-xl border bg-white p-4 transition-all duration-150 ${
        onSelect ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20 bg-[#EFF6FF]/25'
          : 'border-[#E2E8F0] hover:border-[#BFDBFE]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <span className="truncate font-medium text-[#1D4ED8]">{station.operator_name}</span>
            {station.distance_km !== null && station.distance_km !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-[#111827]">
                  {station.distance_km} km
                </span>
              </>
            )}
            {station.supports_voltpath_booking && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#2563EB] font-medium">VoltPath Bookable</span>
              </>
            )}
          </div>
          <h3 className="mt-1 text-base font-semibold text-[#111827] leading-snug line-clamp-1">
            {station.name}
          </h3>
        </div>

        {onToggleFavourite && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavourite(station);
            }}
            aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#DC2626] transition-colors shrink-0"
          >
            <Heart
              className={`h-4 w-4 ${isFavourite ? 'fill-[#DC2626] text-[#DC2626]' : ''}`}
            />
          </button>
        )}
      </div>

      <p className="mt-1 text-xs text-[#64748B] line-clamp-2 leading-relaxed">
        {station.address}
        {station.city ? `, ${station.city}` : ''}
        {station.district && station.district.toLowerCase() !== station.city.toLowerCase()
          ? `, ${station.district}`
          : ''}
        {station.state ? `, ${station.state}` : ''}
        {station.pincode ? ` ${station.pincode}` : ''}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#111827]">
        <span className="inline-flex items-center gap-1 font-medium tabular-nums">
          <Zap className="h-3.5 w-3.5 text-[#2563EB]" />
          {station.max_power_kw > 0 ? `Up to ${station.max_power_kw} kW` : 'Power unverified'}
        </span>
        <span className="text-[#CBD5E1]" aria-hidden="true">
          ·
        </span>
        <span className="text-[#64748B]">
          {uniqueConnectors.length > 0 ? uniqueConnectors.join(', ') : 'Connectors unlisted'}
        </span>
      </div>

      <div className="mt-3 pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          {hasLiveStatus && availCount !== null ? (
            <div className="flex items-center gap-1.5">
              <span
                className={`font-semibold tabular-nums ${
                  availCount > 0 ? 'text-[#16A34A]' : 'text-[#D97706]'
                }`}
              >
                {availCount} of {station.total_connectors_count} available
              </span>
              <span className="text-[#94A3B8]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#64748B]">
                Updated {formatRelativeAge(station.last_synced_at)}
              </span>
            </div>
          ) : (
            <div className="text-[#64748B]">
              <span>Live availability unavailable</span>
              <span className="mx-1.5 text-[#CBD5E1]" aria-hidden="true">
                ·
              </span>
              <span>{getSourceLabel(station.source)}</span>
            </div>
          )}

          {!compact && (
            <div className="mt-1 text-[#64748B]">
              {station.pricing_verified && station.pricing_text ? (
                <span className="font-medium text-[#111827] tabular-nums">
                  {station.pricing_text}
                </span>
              ) : (
                <span>Tariff unverified — check operator</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          <a
            href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <Navigation className="h-3.5 w-3.5 text-[#2563EB]" />
            Directions
          </a>
          <Link
            to={`/stations/${encodeURIComponent(station.id)}`}
            state={{ station }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
          >
            View Details
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}
