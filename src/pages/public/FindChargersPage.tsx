import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  SlidersHorizontal,
  LocateFixed,
  X,
  List,
  Map as MapIcon,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { stationService, type StationFilters } from '@/src/services/station.service';
import {
  DEFAULT_INDIA_CENTER,
  INDIA_INITIAL_BOUNDS,
  VoltPathMap,
  type MapBounds,
} from '@/src/components/maps/VoltPathMap';
import { StationCard } from '@/src/components/stations/StationCard';
import { EmptyState, ErrorState, StationCardSkeleton } from '@/src/components/common/Feedback';
import { Button } from '@/src/components/common/Button';
import { useAuth } from '@/src/contexts/AuthContext';
import { useToast } from '@/src/contexts/ToastContext';
import { useIsMobileViewport } from '@/src/hooks/useMediaQuery';
import { MobileExploreView } from '@/src/components/mobile/MobileExploreView';
import type { Station } from '@/src/types';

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

export function FindChargersPage() {
  const isMobileViewport = useIsMobileViewport();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  const initialLat = searchParams.get('lat') ? Number(searchParams.get('lat')) : null;
  const initialLng = searchParams.get('lng') ? Number(searchParams.get('lng')) : null;
  const hasExplicitLatLng =
    initialLat !== null &&
    initialLng !== null &&
    !Number.isNaN(initialLat) &&
    !Number.isNaN(initialLng);

  const [queryText, setQueryText] = useState(
    searchParams.get('q') || searchParams.get('city') || ''
  );
  const [debouncedQuery, setDebouncedQuery] = useState(queryText);
  const [selectedState, setSelectedState] = useState(searchParams.get('state') || '');
  const [selectedDistrict, setSelectedDistrict] = useState(searchParams.get('district') || '');
  const [connectorType, setConnectorType] = useState(searchParams.get('connectorType') || '');
  const [currentType, setCurrentType] = useState<'AC' | 'DC' | ''>('');
  const [minPowerKw, setMinPowerKw] = useState<string>('');
  const [vehicleClass, setVehicleClass] = useState<string>('');
  const [operator, setOperator] = useState(searchParams.get('operator') || '');
  const [accessType, setAccessType] = useState('');
  const [availableNow, setAvailableNow] = useState(false);
  const [bookableOnly, setBookableOnly] = useState(false);
  const [radiusKm, setRadiusKm] = useState<string>('');
  const [includeGooglePlaces, setIncludeGooglePlaces] = useState(false);
  const [page, setPage] = useState(1);

  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>(
    hasExplicitLatLng ? { lat: initialLat!, lng: initialLng! } : DEFAULT_INDIA_CENTER
  );
  const [mapZoom, setMapZoom] = useState<number>(hasExplicitLatLng ? 12 : 5);
  const [fitBounds, setFitBounds] = useState<MapBounds | null>(
    hasExplicitLatLng ? null : INDIA_INITIAL_BOUNDS
  );
  const [viewportBounds, setViewportBounds] = useState<MapBounds | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(
    hasExplicitLatLng ? { lat: initialLat!, lng: initialLng! } : null
  );
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileView, setMobileView] = useState<'split' | 'map' | 'list'>('split');

  // Debounce search text & reset page to 1
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(queryText);
      setPage(1);
    }, 320);
    return () => clearTimeout(t);
  }, [queryText]);

  const configQuery = useQuery({
    queryKey: ['public-config'],
    queryFn: () => stationService.getPublicConfig(),
    staleTime: 1000 * 60 * 10,
  });

  const statesQuery = useQuery({
    queryKey: ['india-states'],
    queryFn: () => stationService.getStates(),
    staleTime: 1000 * 60 * 10,
  });

  const districtsQuery = useQuery({
    queryKey: ['india-districts', selectedState],
    queryFn: () => stationService.getDistricts(selectedState || undefined),
    enabled: Boolean(selectedState),
    staleTime: 1000 * 60 * 10,
  });

  const operatorsQuery = useQuery({
    queryKey: ['operators'],
    queryFn: () => stationService.getOperators(),
    staleTime: 1000 * 60 * 10,
  });

  const favouritesQuery = useQuery({
    queryKey: ['favourites'],
    queryFn: () => stationService.getFavourites(),
    enabled: isAuthenticated,
  });

  const favouriteIds = useMemo(
    () => new Set((favouritesQuery.data?.favourites ?? []).map((f) => f.id)),
    [favouritesQuery.data]
  );

  // If navigated with ?state=..., fit map bounds once states list loads
  useEffect(() => {
    const paramState = searchParams.get('state');
    if (!paramState || !statesQuery.data?.states) return;
    const matched = statesQuery.data.states.find(
      (s) =>
        s.state.toLowerCase() === paramState.toLowerCase() ||
        s.code.toLowerCase() === paramState.toLowerCase()
    );
    if (matched) {
      setSelectedState(matched.state);
      setFitBounds({
        north: matched.north,
        south: matched.south,
        east: matched.east,
        west: matched.west,
      });
    }
  }, [searchParams, statesQuery.data]);

  const activeFilters: StationFilters = useMemo(
    () => ({
      q: debouncedQuery || undefined,
      state: selectedState || undefined,
      district: selectedDistrict || undefined,
      connectorType: connectorType || undefined,
      currentType: currentType || undefined,
      minPowerKw: minPowerKw ? Number(minPowerKw) : undefined,
      vehicleClass: vehicleClass || undefined,
      operator: operator || undefined,
      accessType: accessType || undefined,
      availableNow,
      bookableOnly,
      lat: userLocation?.lat,
      lng: userLocation?.lng,
      radiusKm: radiusKm && userLocation ? Number(radiusKm) : undefined,
      north: viewportBounds?.north,
      south: viewportBounds?.south,
      east: viewportBounds?.east,
      west: viewportBounds?.west,
      zoom: Math.round(mapZoom),
      fitToQuery: Boolean(!viewportBounds && (debouncedQuery.length >= 3 || selectedState || selectedDistrict)),
      includeGooglePlaces,
      page,
      limit: 30,
    }),
    [
      debouncedQuery,
      selectedState,
      selectedDistrict,
      connectorType,
      currentType,
      minPowerKw,
      vehicleClass,
      operator,
      accessType,
      availableNow,
      bookableOnly,
      userLocation,
      radiusKm,
      viewportBounds,
      mapZoom,
      includeGooglePlaces,
      page,
    ]
  );

  const stationsQuery = useQuery({
    queryKey: ['stations-viewport', activeFilters],
    queryFn: () => stationService.viewport(activeFilters),
  });

  useEffect(() => {
    if (stationsQuery.data?.googlePlacesQuotaExceeded) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [stationsQuery.data?.googlePlacesQuotaExceeded]);

  // Fit map when user searches by city/PIN/keyword without an active viewport lock
  useEffect(() => {
    if (stationsQuery.data?.suggestedBounds && !viewportBounds) {
      setFitBounds(stationsQuery.data.suggestedBounds);
    }
  }, [stationsQuery.data?.suggestedBounds, viewportBounds]);

  const listStations = useMemo(() => {
    const local = stationsQuery.data?.stations ?? [];
    const gp = stationsQuery.data?.googlePlacesStations ?? [];
    return [...local, ...gp];
  }, [stationsQuery.data]);

  const mapPins = useMemo(() => {
    const local = stationsQuery.data?.mapStations ?? [];
    const gp = stationsQuery.data?.googlePlacesStations ?? [];
    return [...local, ...gp];
  }, [stationsQuery.data]);

  const serverClusters = stationsQuery.data?.serverClusters ?? [];
  const totalMatching = stationsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalMatching / 30));

  const handleBoundsChange = useCallback(
    (bounds: MapBounds, _center: { lat: number; lng: number }, z: number) => {
      setMapZoom(z);
      setViewportBounds(bounds);
    },
    []
  );

  const handleStateChange = (nextState: string) => {
    setSelectedState(nextState);
    setSelectedDistrict('');
    setPage(1);
    setViewportBounds(null);
    if (!nextState) {
      setFitBounds(INDIA_INITIAL_BOUNDS);
      setMapCenter(DEFAULT_INDIA_CENTER);
      setMapZoom(5);
      return;
    }
    const region = statesQuery.data?.states.find((s) => s.state === nextState);
    if (region) {
      setFitBounds({
        north: region.north,
        south: region.south,
        east: region.east,
        west: region.west,
      });
    }
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setSelectedDistrict(nextDistrict);
    setPage(1);
    setViewportBounds(null);
    if (!nextDistrict) {
      const region = statesQuery.data?.states.find((s) => s.state === selectedState);
      if (region) {
        setFitBounds({
          north: region.north,
          south: region.south,
          east: region.east,
          west: region.west,
        });
      }
      return;
    }
    const dist = districtsQuery.data?.districts.find((d) => d.district_name === nextDistrict);
    if (dist) {
      const pad = 0.06;
      setFitBounds({
        north: dist.north + pad,
        south: dist.south - pad,
        east: dist.east + pad,
        west: dist.west - pad,
      });
    }
  };

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      showToast({
        title: 'Location unavailable',
        description: 'Geolocation is not supported by your browser.',
        variant: 'error',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setMapCenter(coords);
        setMapZoom(12);
        setFitBounds(null);
        setViewportBounds(null);
        setPage(1);
      },
      () => {
        showToast({
          title: 'Location access denied',
          description: 'Search by state, district, city, or PIN code instead.',
          variant: 'info',
        });
      },
      { timeout: 8000 }
    );
  }, [showToast]);

  const handleResetFilters = () => {
    setQueryText('');
    setDebouncedQuery('');
    setSelectedState('');
    setSelectedDistrict('');
    setConnectorType('');
    setCurrentType('');
    setMinPowerKw('');
    setVehicleClass('');
    setOperator('');
    setAccessType('');
    setAvailableNow(false);
    setBookableOnly(false);
    setRadiusKm('');
    setIncludeGooglePlaces(false);
    setPage(1);
    setViewportBounds(null);
    setMapCenter(DEFAULT_INDIA_CENTER);
    setMapZoom(5);
    setFitBounds(INDIA_INITIAL_BOUNDS);
    setSearchParams({});
  };

  const handleToggleFavourite = async (station: Station) => {
    if (!isAuthenticated) {
      showToast({
        title: 'Sign in required',
        description: 'Sign in to save stations to your favourites.',
        variant: 'info',
      });
      return;
    }
    if (station.source === 'google_places') {
      showToast({
        title: 'Cannot bookmark ephemeral Places result',
        description: 'Favourites are supported for stations in the VoltPath registry.',
        variant: 'info',
      });
      return;
    }
    try {
      if (favouriteIds.has(station.id)) {
        await stationService.removeFavourite(station.id);
      } else {
        await stationService.addFavourite(station.id);
      }
      favouritesQuery.refetch();
    } catch (err) {
      showToast({
        title: 'Unable to update favourite',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const activeFilterCount = [
    selectedState,
    selectedDistrict,
    connectorType,
    currentType,
    minPowerKw,
    vehicleClass,
    operator,
    accessType,
    availableNow,
    bookableOnly,
    radiusKm,
    includeGooglePlaces,
  ].filter(Boolean).length;

  const mapsApiKey =
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || configQuery.data?.mapsApiKey || '';

  if (isMobileViewport) {
    return (
      <MobileExploreView
        mapsApiKey={mapsApiKey}
        queryText={queryText}
        onQueryTextChange={(next) => {
          setQueryText(next);
          setViewportBounds(null);
          setPage(1);
        }}
        selectedState={selectedState}
        onStateChange={handleStateChange}
        selectedDistrict={selectedDistrict}
        onDistrictChange={handleDistrictChange}
        connectorType={connectorType}
        onConnectorTypeChange={(next) => {
          setConnectorType(next);
          setPage(1);
        }}
        currentType={currentType}
        onCurrentTypeChange={(next) => {
          setCurrentType(next);
          setPage(1);
        }}
        minPowerKw={minPowerKw}
        onMinPowerKwChange={(next) => {
          setMinPowerKw(next);
          setPage(1);
        }}
        vehicleClass={vehicleClass}
        onVehicleClassChange={(next) => {
          setVehicleClass(next);
          setPage(1);
        }}
        operator={operator}
        onOperatorChange={(next) => {
          setOperator(next);
          setPage(1);
        }}
        accessType={accessType}
        onAccessTypeChange={(next) => {
          setAccessType(next);
          setPage(1);
        }}
        availableNow={availableNow}
        onAvailableNowChange={(next) => {
          setAvailableNow(next);
          setPage(1);
        }}
        bookableOnly={bookableOnly}
        onBookableOnlyChange={(next) => {
          setBookableOnly(next);
          setPage(1);
        }}
        radiusKm={radiusKm}
        onRadiusKmChange={(next) => {
          setRadiusKm(next);
          setPage(1);
        }}
        includeGooglePlaces={includeGooglePlaces}
        onIncludeGooglePlacesChange={setIncludeGooglePlaces}
        activeFilterCount={activeFilterCount}
        onResetFilters={handleResetFilters}
        states={statesQuery.data?.states ?? []}
        districts={districtsQuery.data?.districts ?? []}
        operators={operatorsQuery.data?.operators ?? []}
        listStations={listStations}
        mapPins={mapPins}
        serverClusters={serverClusters}
        totalMatching={totalMatching}
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
        isLoading={stationsQuery.isLoading}
        isFetching={stationsQuery.isFetching}
        isError={stationsQuery.isError}
        errorMessage={
          stationsQuery.error instanceof Error ? stationsQuery.error.message : undefined
        }
        onRetry={() => stationsQuery.refetch()}
        selectedStation={selectedStation}
        onSelectStation={setSelectedStation}
        onFocusStationOnMap={(st) => {
          setSelectedStation(st);
          setFitBounds(null);
          setMapCenter({ lat: st.lat, lng: st.lng });
          if (mapZoom < 13) setMapZoom(14);
        }}
        favouriteIds={favouriteIds}
        onToggleFavourite={handleToggleFavourite}
        mapCenter={mapCenter}
        mapZoom={mapZoom}
        fitBounds={fitBounds}
        onBoundsChange={handleBoundsChange}
        userLocation={userLocation}
        onLocateMe={handleLocateMe}
      />
    );
  }

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-64px)] bg-[#F8FAFC] overflow-hidden">
      {/* Left Sidebar (Desktop) / List Sheet (Mobile) */}
      <section
        aria-label="Station search and results"
        className={`w-full lg:w-[420px] xl:w-[440px] shrink-0 border-r border-[#E2E8F0] bg-white flex flex-col ${
          mobileView === 'map' ? 'hidden lg:flex' : 'flex'
        } ${mobileView === 'list' ? 'h-[calc(100vh-64px)]' : 'lg:h-full'}`}
      >
        {/* Top Search & Filter Bar */}
        <div className="p-4 border-b border-[#E2E8F0] space-y-3 bg-white">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setViewportBounds(null);
                  setPage(1);
                }}
                placeholder="State, district, city, PIN, station…"
                aria-label="Search stations"
                className="w-full h-10 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-8 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => {
                    setQueryText('');
                    setViewportBounds(null);
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#111827]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleLocateMe}
              title="Use current location"
              aria-label="Use current location"
              className="h-10 w-10 shrink-0 rounded-[10px] border border-[#E2E8F0] bg-white flex items-center justify-center text-[#111827] hover:bg-[#EFF6FF] hover:text-[#2563EB] cursor-pointer"
            >
              <LocateFixed className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setFiltersOpen(!filtersOpen)}
              aria-expanded={filtersOpen}
              className={`h-10 px-3 shrink-0 rounded-[10px] border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                  : 'border-[#E2E8F0] bg-white text-[#111827] hover:bg-[#F8FAFC]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>

          {/* State / UT & District Quick Selectors (All 28 States + 8 UTs) */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={selectedState}
              onChange={(e) => handleStateChange(e.target.value)}
              aria-label="Filter by State or Union Territory"
              className="h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#111827] focus:bg-white focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">All India (28 States · 8 UTs)</option>
              {(statesQuery.data?.states ?? []).map((st) => (
                <option key={st.code} value={st.state}>
                  {st.state} ({st.station_count.toLocaleString('en-IN')})
                </option>
              ))}
            </select>

            <select
              value={selectedDistrict}
              onChange={(e) => handleDistrictChange(e.target.value)}
              disabled={!selectedState}
              aria-label="Filter by District"
              className="h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#111827] focus:bg-white focus:border-[#2563EB] focus:outline-none disabled:opacity-50"
            >
              <option value="">
                {selectedState ? 'All Districts' : 'Select State first'}
              </option>
              {(districtsQuery.data?.districts ?? []).map((d) => (
                <option key={d.id} value={d.district_name}>
                  {d.district_name} ({d.station_count.toLocaleString('en-IN')})
                </option>
              ))}
            </select>
          </div>

          {/* Quick Toggle Controls */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => {
                setBookableOnly(!bookableOnly);
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                bookableOnly
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Bookable Slots
            </button>
            <button
              type="button"
              onClick={() => {
                setAvailableNow(!availableNow);
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                availableNow
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Available Now
            </button>
            <button
              type="button"
              onClick={() => {
                setCurrentType(currentType === 'DC' ? '' : 'DC');
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                currentType === 'DC'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
              }`}
            >
              DC Fast
            </button>
            <button
              type="button"
              onClick={() => {
                setCurrentType(currentType === 'AC' ? '' : 'AC');
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                currentType === 'AC'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827]'
              }`}
            >
              AC Charging
            </button>
          </div>

          {/* Expandable Advanced Filter Panel */}
          {filtersOpen && (
            <div className="pt-3 border-t border-[#F1F5F9] space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[#64748B] mb-1">Connector</label>
                  <select
                    value={connectorType}
                    onChange={(e) => {
                      setConnectorType(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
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
                  <label className="block font-medium text-[#64748B] mb-1">Min Power (kW)</label>
                  <select
                    value={minPowerKw}
                    onChange={(e) => {
                      setMinPowerKw(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
                  >
                    <option value="">Any speed</option>
                    <option value="7">7+ kW</option>
                    <option value="22">22+ kW</option>
                    <option value="50">50+ kW (Fast)</option>
                    <option value="100">100+ kW (Ultra-Fast)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#64748B] mb-1">Network</label>
                  <select
                    value={operator}
                    onChange={(e) => {
                      setOperator(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
                  >
                    <option value="">All operators</option>
                    {(operatorsQuery.data?.operators ?? []).map((op) => (
                      <option key={op.id} value={op.name}>
                        {op.name} ({op.station_count})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#64748B] mb-1">Vehicle Class</label>
                  <select
                    value={vehicleClass}
                    onChange={(e) => {
                      setVehicleClass(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
                  >
                    <option value="">All EV classes</option>
                    <option value="car">4W Cars & SUVs</option>
                    <option value="two_three_wheeler">2W / 3W Light EVs</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#64748B] mb-1">Access</label>
                  <select
                    value={accessType}
                    onChange={(e) => {
                      setAccessType(e.target.value);
                      setPage(1);
                    }}
                    className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
                  >
                    <option value="">All access types</option>
                    <option value="public">Public</option>
                    <option value="semi_public">Semi-Public</option>
                    <option value="private">Private / Restricted</option>
                  </select>
                </div>

                {userLocation && (
                  <div>
                    <label className="block font-medium text-[#64748B] mb-1">Max Distance</label>
                    <select
                      value={radiusKm}
                      onChange={(e) => {
                        setRadiusKm(e.target.value);
                        setPage(1);
                      }}
                      className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#111827]"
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

              <label className="flex items-center gap-2 text-xs text-[#111827] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={includeGooglePlaces}
                  onChange={(e) => setIncludeGooglePlaces(e.target.checked)}
                  className="rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>Include live Google Places EV results in map viewport</span>
              </label>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#111827] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset all filters
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="text-xs font-semibold text-[#2563EB] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Results Summary */}
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span className="tabular-nums">
              {stationsQuery.isFetching
                ? 'Loading stations…'
                : `${totalMatching.toLocaleString('en-IN')} verified ${
                    totalMatching === 1 ? 'station' : 'stations'
                  } in view`}
            </span>
            {(viewportBounds || selectedState || selectedDistrict || debouncedQuery) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[#2563EB] font-medium hover:underline cursor-pointer"
              >
                Full India view
              </button>
            )}
          </div>
        </div>

        {/* Station Cards List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
          {stationsQuery.isLoading ? (
            <>
              <StationCardSkeleton />
              <StationCardSkeleton />
              <StationCardSkeleton />
            </>
          ) : stationsQuery.isError ? (
            <ErrorState
              message={
                stationsQuery.error instanceof Error
                  ? stationsQuery.error.message
                  : 'Failed to load charging stations.'
              }
              onRetry={() => stationsQuery.refetch()}
            />
          ) : listStations.length === 0 ? (
            <EmptyState
              title="No stations match this region or filter"
              description={
                selectedState
                  ? `No charging stations matched your current filters in ${selectedState}. Zoom out or clear filters to explore nearby regions.`
                  : 'Zoom out, pan the map to another region of India, or clear your active connector and availability filters.'
              }
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  Reset View & Filters
                </Button>
              }
            />
          ) : (
            <>
              {listStations.map((station) => (
                <StationCard
                  key={station.id}
                  station={station}
                  isSelected={selectedStation?.id === station.id}
                  isFavourite={favouriteIds.has(station.id)}
                  onSelect={(st) => {
                    setSelectedStation(st);
                    setFitBounds(null);
                    setMapCenter({ lat: st.lat, lng: st.lng });
                    if (mapZoom < 13) setMapZoom(14);
                  }}
                  onToggleFavourite={
                    station.source !== 'google_places' ? handleToggleFavourite : undefined
                  }
                />
              ))}

              {/* Pagination Controls for National Scale */}
              {totalPages > 1 && (
                <div className="pt-2 pb-1 flex items-center justify-between text-xs text-[#64748B]">
                  <span className="tabular-nums">
                    Page {page} of {totalPages.toLocaleString('en-IN')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-medium text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-medium text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Main Interactive Google Map Area */}
      <section
        aria-label="Interactive charging station map"
        className={`relative flex-1 ${
          mobileView === 'list' ? 'hidden lg:block' : 'block'
        } ${mobileView === 'split' ? 'h-[55vh] lg:h-full' : 'h-[calc(100vh-64px)]'}`}
      >
        <VoltPathMap
          apiKey={mapsApiKey}
          stations={mapPins}
          serverClusters={serverClusters}
          selectedStation={selectedStation}
          onSelectStation={setSelectedStation}
          center={mapCenter}
          zoom={mapZoom}
          fitBounds={fitBounds}
          onBoundsChange={handleBoundsChange}
          onRequestUserLocation={handleLocateMe}
          userLocation={userLocation}
          heightClassName="h-full w-full"
        />

        {/* Zoom hint pill when clustered at national level */}
        {serverClusters.length > 0 && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-10 rounded-full border border-[#E2E8F0] bg-white/95 px-3.5 py-1.5 text-xs font-medium text-[#111827] shadow-sm backdrop-blur-sm whitespace-nowrap">
            Showing {totalMatching.toLocaleString('en-IN')} stations across India · Click a cluster or zoom in for individual chargers
          </div>
        )}

        {/* Mobile Map/List View Switcher */}
        <div className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white p-1 shadow-lg">
          <button
            type="button"
            onClick={() => setMobileView('map')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              mobileView === 'map' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Map
          </button>
          <button
            type="button"
            onClick={() => setMobileView('split')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              mobileView === 'split' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
            }`}
          >
            Split
          </button>
          <button
            type="button"
            onClick={() => setMobileView('list')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              mobileView === 'list' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List ({totalMatching.toLocaleString('en-IN')})
          </button>
        </div>
      </section>
    </div>
  );
}
