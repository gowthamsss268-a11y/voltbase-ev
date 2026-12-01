import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  LocateFixed,
  X,
  List,
  Map as MapIcon,
  RotateCcw,
  Navigation,
  Zap,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  CalendarPlus,
} from 'lucide-react';
import { VoltPathMap, type MapBounds } from '@/src/components/maps/VoltPathMap';
import { StationCard } from '@/src/components/stations/StationCard';
import { EmptyState, ErrorState, StationCardSkeleton } from '@/src/components/common/Feedback';
import { Button } from '@/src/components/common/Button';
import { Modal } from '@/src/components/common/Modal';
import { formatRelativeAge, getGoogleMapsDirectionsUrl, getSourceLabel } from '@/src/utils/format';
import type { ServerCluster, Station } from '@/src/types';

type SheetState = 'collapsed' | 'half' | 'expanded';

const CONNECTOR_OPTIONS = [
  'CCS2',
  'Type 2',
  'CHAdeMO',
  'GB/T',
  'Bharat DC-001',
  'Bharat AC-001',
  'LEV DC',
  'LEV AC',
  '16A Socket',
];

interface MobileExploreViewProps {
  mapsApiKey: string;
  queryText: string;
  onQueryTextChange: (next: string) => void;
  selectedState: string;
  onStateChange: (next: string) => void;
  selectedDistrict: string;
  onDistrictChange: (next: string) => void;
  connectorType: string;
  onConnectorTypeChange: (next: string) => void;
  currentType: 'AC' | 'DC' | '';
  onCurrentTypeChange: (next: 'AC' | 'DC' | '') => void;
  minPowerKw: string;
  onMinPowerKwChange: (next: string) => void;
  vehicleClass: string;
  onVehicleClassChange: (next: string) => void;
  operator: string;
  onOperatorChange: (next: string) => void;
  accessType: string;
  onAccessTypeChange: (next: string) => void;
  availableNow: boolean;
  onAvailableNowChange: (next: boolean) => void;
  bookableOnly: boolean;
  onBookableOnlyChange: (next: boolean) => void;
  radiusKm: string;
  onRadiusKmChange: (next: string) => void;
  includeGooglePlaces: boolean;
  onIncludeGooglePlacesChange: (next: boolean) => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  states: Array<{ code: string; state: string; station_count: number }>;
  districts: Array<{ id: string; district_name: string; station_count: number }>;
  operators: Array<{ id: string; name: string; station_count: number }>;
  listStations: Station[];
  mapPins: Station[];
  serverClusters: ServerCluster[];
  totalMatching: number;
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  selectedStation: Station | null;
  onSelectStation: (station: Station | null) => void;
  onFocusStationOnMap: (station: Station) => void;
  favouriteIds: Set<string>;
  onToggleFavourite: (station: Station) => void;
  mapCenter: { lat: number; lng: number };
  mapZoom: number;
  fitBounds: MapBounds | null;
  onBoundsChange: (bounds: MapBounds, center: { lat: number; lng: number }, zoom: number) => void;
  userLocation: { lat: number; lng: number } | null;
  onLocateMe: () => void;
}

export function MobileExploreView(props: MobileExploreViewProps) {
  const [sheetState, setSheetState] = useState<SheetState>('collapsed');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const dragStartY = useRef<number | null>(null);

  const handleSelectMapPin = (station: Station | null) => {
    props.onSelectStation(station);
    if (station) {
      setSheetState('collapsed');
    }
  };

  const cycleSheetUp = () => {
    setSheetState((prev) =>
      prev === 'collapsed' ? 'half' : prev === 'half' ? 'expanded' : 'collapsed'
    );
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return;
    const delta = e.clientY - dragStartY.current;
    dragStartY.current = null;
    if (Math.abs(delta) < 28) {
      cycleSheetUp();
      return;
    }
    if (delta < -28) {
      setSheetState((prev) => (prev === 'collapsed' ? 'half' : 'expanded'));
    } else if (delta > 28) {
      setSheetState((prev) => (prev === 'expanded' ? 'half' : 'collapsed'));
    }
  };

  const sheetHeightClass =
    sheetState === 'expanded'
      ? 'h-[86%]'
      : sheetState === 'half'
      ? 'h-[48%]'
      : props.selectedStation
      ? 'h-[196px]'
      : 'h-[112px]';

  const selected = props.selectedStation;

  return (
    <div className="relative h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom,0px))] w-full overflow-hidden bg-[#F8FAFC] mobile-tap-clean">
      {/* Full-Screen Interactive Google Map */}
      <VoltPathMap
        apiKey={props.mapsApiKey}
        stations={props.mapPins}
        serverClusters={props.serverClusters}
        selectedStation={props.selectedStation}
        onSelectStation={handleSelectMapPin}
        center={props.mapCenter}
        zoom={props.mapZoom}
        fitBounds={props.fitBounds}
        onBoundsChange={props.onBoundsChange}
        onRequestUserLocation={props.onLocateMe}
        userLocation={props.userLocation}
        heightClassName="h-full w-full"
      />

      {/* Top Floating Search & Quick Filter Bar */}
      <div className="absolute top-3 inset-x-3 z-20 space-y-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
            <input
              type="text"
              value={props.queryText}
              onChange={(e) => props.onQueryTextChange(e.target.value)}
              placeholder="City, state, PIN, or station…"
              aria-label="Search stations on map"
              className="w-full h-12 rounded-2xl border border-[#E2E8F0] bg-white/95 backdrop-blur-md pl-10 pr-10 text-base text-[#111827] placeholder:text-[#94A3B8] shadow-md focus:border-[#2563EB] focus:outline-none"
            />
            {props.queryText && (
              <button
                type="button"
                onClick={() => props.onQueryTextChange('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-xl flex items-center justify-center text-[#64748B]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterModalOpen(true)}
            aria-label="Open station filters"
            className={`relative h-12 min-w-[48px] px-3.5 rounded-2xl border shadow-md backdrop-blur-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer ${
              props.activeFilterCount > 0
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white/95 text-[#111827]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {props.activeFilterCount > 0 && (
              <span className="tabular-nums">{props.activeFilterCount}</span>
            )}
          </button>
        </div>

        {/* Horizontal Quick Filter Controls */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pointer-events-auto pb-0.5">
          <button
            type="button"
            onClick={() => props.onBookableOnlyChange(!props.bookableOnly)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
              props.bookableOnly
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white/95 text-[#111827]'
            }`}
          >
            Bookable
          </button>
          <button
            type="button"
            onClick={() => props.onAvailableNowChange(!props.availableNow)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
              props.availableNow
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white/95 text-[#111827]'
            }`}
          >
            Available Now
          </button>
          <button
            type="button"
            onClick={() => props.onCurrentTypeChange(props.currentType === 'DC' ? '' : 'DC')}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
              props.currentType === 'DC'
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white/95 text-[#111827]'
            }`}
          >
            DC Fast
          </button>
          <button
            type="button"
            onClick={() => props.onCurrentTypeChange(props.currentType === 'AC' ? '' : 'AC')}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
              props.currentType === 'AC'
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#E2E8F0] bg-white/95 text-[#111827]'
            }`}
          >
            AC
          </button>
          {props.selectedState && (
            <button
              type="button"
              onClick={() => props.onStateChange('')}
              className="min-h-[38px] px-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] whitespace-nowrap shrink-0 inline-flex items-center gap-1 shadow-xs"
            >
              <span>{props.selectedState}</span>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Floating Right Map Action Controls (when sheet is not expanded) */}
      {sheetState !== 'expanded' && (
        <div
          className={`absolute right-3 z-20 flex flex-col gap-2 transition-all duration-200 ${
            sheetState === 'half'
              ? 'bottom-[calc(48%+12px)]'
              : selected
              ? 'bottom-[210px]'
              : 'bottom-[124px]'
          }`}
        >
          <button
            type="button"
            onClick={props.onLocateMe}
            aria-label="Center map on my location"
            className="h-11 w-11 rounded-2xl border border-[#E2E8F0] bg-white/95 backdrop-blur-md shadow-md flex items-center justify-center text-[#2563EB] active:bg-[#EFF6FF] cursor-pointer"
          >
            <LocateFixed className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setSheetState(sheetState === 'collapsed' ? 'half' : 'collapsed')}
            aria-label={sheetState === 'collapsed' ? 'Show stations list' : 'Focus map'}
            className="h-11 px-3 rounded-2xl border border-[#E2E8F0] bg-white/95 backdrop-blur-md shadow-md inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#111827] cursor-pointer"
          >
            {sheetState === 'collapsed' ? (
              <>
                <List className="h-4 w-4 text-[#2563EB]" />
                <span>List</span>
              </>
            ) : (
              <>
                <MapIcon className="h-4 w-4 text-[#2563EB]" />
                <span>Map</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* 3-State Draggable Bottom Sheet */}
      <section
        aria-label="Charging stations sheet"
        className={`absolute bottom-0 inset-x-0 z-30 rounded-t-3xl border-t border-[#E2E8F0] bg-white shadow-[0_-8px_30px_rgba(11,18,32,0.12)] flex flex-col transition-[height] duration-250 ease-out ${sheetHeightClass}`}
      >
        {/* Drag Handle Header */}
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="px-4 pt-2.5 pb-2.5 border-b border-[#F1F5F9] touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
        >
          <div className="mx-auto h-1.5 w-10 rounded-full bg-[#CBD5E1]" />
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0B1220] tabular-nums truncate">
                {props.isFetching
                  ? 'Updating stations…'
                  : `${props.totalMatching.toLocaleString('en-IN')} ${
                      props.totalMatching === 1 ? 'station' : 'stations'
                    } in view`}
              </p>
              {props.serverClusters.length > 0 && sheetState === 'collapsed' && !selected && (
                <p className="text-[11px] text-[#64748B] truncate">
                  Zoom in or tap a cluster for individual ports
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selected && sheetState === 'collapsed' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onSelectStation(null);
                  }}
                  aria-label="Close selected station preview"
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#F1F5F9] text-[11px] font-semibold text-[#64748B]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSheetState(sheetState === 'expanded' ? 'collapsed' : 'expanded');
                }}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#EFF6FF] text-[11px] font-semibold text-[#2563EB] cursor-pointer"
              >
                {sheetState === 'expanded' ? 'Map' : 'Expand'}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsed Selected Station Quick Preview */}
        {sheetState === 'collapsed' && selected && (
          <div className="p-3.5 flex-1 flex flex-col justify-between overflow-hidden">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#1D4ED8] truncate">
                  {selected.operator_name} · <span className="capitalize">{selected.access_type.replace('_', ' ')}</span>
                </span>
                <span className="text-[#64748B] shrink-0">
                  {selected.availability_mode !== 'unavailable' &&
                  selected.available_connectors_count !== null
                    ? `${selected.available_connectors_count}/${selected.total_connectors_count} free · ${formatRelativeAge(
                        selected.last_synced_at
                      )}`
                    : `${getSourceLabel(selected.source)} · ${selected.verification_status} · ${formatRelativeAge(
                        selected.last_synced_at
                      )}`}
                </span>
              </div>
              <h2 className="mt-0.5 text-base font-bold text-[#0B1220] line-clamp-1">
                {selected.name}
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] line-clamp-1">
                <Zap className="inline h-3.5 w-3.5 text-[#2563EB] mr-1" />
                {selected.connectors.length > 0
                  ? Array.from(new Set(selected.connectors.map((c) => c.connector_type)))
                      .slice(0, 2)
                      .join(', ')
                  : 'Connectors unlisted'}{' '}
                · {selected.max_power_kw > 0 ? `${selected.max_power_kw} kW` : 'Power unlisted'} ·{' '}
                {[selected.city, selected.state].filter(Boolean).join(', ')}
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <a
                href={getGoogleMapsDirectionsUrl(selected.lat, selected.lng, selected.name)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#111827]"
              >
                <Navigation className="h-3.5 w-3.5 text-[#2563EB]" />
                Directions
              </a>
              <Link
                to={`/stations/${encodeURIComponent(selected.id)}`}
                state={{ station: selected }}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#2563EB] text-xs font-semibold text-white"
              >
                View Details
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              {selected.supports_voltpath_booking && (
                <Link
                  to={`/book/${encodeURIComponent(selected.id)}`}
                  aria-label="Book slot"
                  className="min-h-[44px] px-3 inline-flex items-center justify-center rounded-xl bg-[#0B1220] text-xs font-semibold text-white"
                >
                  <CalendarPlus className="h-4 w-4" />
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Half & Expanded Scrollable Station List */}
        {sheetState !== 'collapsed' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAFC]">
            {/* State & District quick pickers inside expanded view */}
            {sheetState === 'expanded' && (
              <div className="grid grid-cols-2 gap-2 pb-1">
                <select
                  value={props.selectedState}
                  onChange={(e) => props.onStateChange(e.target.value)}
                  aria-label="Filter by State or Union Territory"
                  className="h-11 rounded-xl border border-[#E2E8F0] bg-white px-2.5 text-base font-medium text-[#111827]"
                >
                  <option value="">All India (36)</option>
                  {props.states.map((st) => (
                    <option key={st.code} value={st.state}>
                      {st.state} ({st.station_count.toLocaleString('en-IN')})
                    </option>
                  ))}
                </select>
                <select
                  value={props.selectedDistrict}
                  onChange={(e) => props.onDistrictChange(e.target.value)}
                  disabled={!props.selectedState}
                  aria-label="Filter by District"
                  className="h-11 rounded-xl border border-[#E2E8F0] bg-white px-2.5 text-base font-medium text-[#111827] disabled:opacity-50"
                >
                  <option value="">{props.selectedState ? 'All Districts' : 'District'}</option>
                  {props.districts.map((d) => (
                    <option key={d.id} value={d.district_name}>
                      {d.district_name} ({d.station_count.toLocaleString('en-IN')})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {props.isLoading ? (
              <>
                <StationCardSkeleton />
                <StationCardSkeleton />
              </>
            ) : props.isError ? (
              <ErrorState
                message={props.errorMessage || 'Failed to load charging stations.'}
                onRetry={props.onRetry}
              />
            ) : props.listStations.length === 0 ? (
              <EmptyState
                title="No stations match this region or filter"
                description="Zoom out, pan across India, or clear filters."
                action={
                  <Button type="button" variant="outline" size="sm" onClick={props.onResetFilters}>
                    Reset View & Filters
                  </Button>
                }
              />
            ) : (
              <>
                {props.listStations.map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    compact
                    isSelected={props.selectedStation?.id === station.id}
                    isFavourite={props.favouriteIds.has(station.id)}
                    onSelect={(st) => {
                      props.onFocusStationOnMap(st);
                      setSheetState('collapsed');
                    }}
                    onToggleFavourite={
                      station.source !== 'google_places' ? props.onToggleFavourite : undefined
                    }
                  />
                ))}

                {props.totalPages > 1 && (
                  <div className="pt-2 pb-2 flex items-center justify-between text-xs text-[#64748B]">
                    <span className="tabular-nums">
                      Page {props.page} of {props.totalPages.toLocaleString('en-IN')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={props.page <= 1}
                        onClick={() => props.onPageChange(Math.max(1, props.page - 1))}
                        className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white font-semibold text-[#111827] disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={props.page >= props.totalPages}
                        onClick={() => props.onPageChange(Math.min(props.totalPages, props.page + 1))}
                        className="min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-white font-semibold text-[#111827] disabled:opacity-40 inline-flex items-center gap-1"
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* Touch-Optimized Full Filter Modal */}
      <Modal
        open={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        title="Filter Charging Stations"
        description="Narrow down stations across all 28 States and 8 Union Territories."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                State / Union Territory
              </label>
              <select
                value={props.selectedState}
                onChange={(e) => props.onStateChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">All India (28 States · 8 UTs)</option>
                {props.states.map((st) => (
                  <option key={st.code} value={st.state}>
                    {st.state} ({st.station_count.toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">District</label>
              <select
                value={props.selectedDistrict}
                onChange={(e) => props.onDistrictChange(e.target.value)}
                disabled={!props.selectedState}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827] disabled:opacity-50"
              >
                <option value="">
                  {props.selectedState ? 'All Districts' : 'Select State first'}
                </option>
                {props.districts.map((d) => (
                  <option key={d.id} value={d.district_name}>
                    {d.district_name} ({d.station_count.toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Connector</label>
              <select
                value={props.connectorType}
                onChange={(e) => props.onConnectorTypeChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">All connectors</option>
                {CONNECTOR_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Min Power (kW)
              </label>
              <select
                value={props.minPowerKw}
                onChange={(e) => props.onMinPowerKwChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">Any speed</option>
                <option value="7">7+ kW</option>
                <option value="22">22+ kW</option>
                <option value="50">50+ kW (Fast)</option>
                <option value="100">100+ kW (Ultra-Fast)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Network</label>
              <select
                value={props.operator}
                onChange={(e) => props.onOperatorChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">All operators</option>
                {props.operators.map((op) => (
                  <option key={op.id} value={op.name}>
                    {op.name} ({op.station_count})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">
                Vehicle Class
              </label>
              <select
                value={props.vehicleClass}
                onChange={(e) => props.onVehicleClassChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">All EV classes</option>
                <option value="car">4W Cars & SUVs</option>
                <option value="two_three_wheeler">2W / 3W Light EVs</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] mb-1">Access</label>
              <select
                value={props.accessType}
                onChange={(e) => props.onAccessTypeChange(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
              >
                <option value="">All access types</option>
                <option value="public">Public</option>
                <option value="semi_public">Semi-Public</option>
                <option value="private">Private / Restricted</option>
              </select>
            </div>

            {props.userLocation && (
              <div>
                <label className="block text-xs font-semibold text-[#64748B] mb-1">
                  Max Distance
                </label>
                <select
                  value={props.radiusKm}
                  onChange={(e) => props.onRadiusKmChange(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E2E8F0] bg-white px-3 text-base text-[#111827]"
                >
                  <option value="">Any distance in viewport</option>
                  <option value="5">Within 5 km</option>
                  <option value="15">Within 15 km</option>
                  <option value="35">Within 35 km</option>
                  <option value="100">Within 100 km</option>
                </select>
              </div>
            )}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 min-h-[48px] cursor-pointer">
            <span className="text-xs font-medium text-[#111827]">
              Include live Google Places EV results
            </span>
            <input
              type="checkbox"
              checked={props.includeGooglePlaces}
              onChange={(e) => props.onIncludeGooglePlacesChange(e.target.checked)}
              className="h-5 w-5 rounded border-[#CBD5E1] text-[#2563EB]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                props.onResetFilters();
                setFilterModalOpen(false);
              }}
              className="min-h-[48px] rounded-xl border border-[#E2E8F0] bg-white text-sm font-semibold text-[#111827] inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => setFilterModalOpen(false)}
              className="min-h-[48px] rounded-xl bg-[#2563EB] text-sm font-semibold text-white"
            >
              Apply ({props.totalMatching.toLocaleString('en-IN')})
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
