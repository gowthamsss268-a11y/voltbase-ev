import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  LocateFixed,
  Bell,
  Compass,
  CalendarClock,
  Car,
  Navigation,
  Zap,
  ChevronRight,
  X,
  Heart,
  Shield,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { stationService } from '@/src/services/station.service';
import { bookingService } from '@/src/services/booking.service';
import { vehicleService } from '@/src/services/vehicle.service';
import { Modal } from '@/src/components/common/Modal';
import { BookingStatusBadge } from '@/src/components/common/StatusBadge';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';
import { Skeleton } from '@/src/components/common/Feedback';
import {
  formatInr,
  formatRelativeAge,
  getGoogleMapsDirectionsUrl,
  getSourceLabel,
} from '@/src/utils/format';
import type { Station } from '@/src/types';

const RECENT_SEARCHES_KEY = 'voltpath_recent_searches';

function getTimeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(q: string) {
  const clean = q.trim();
  if (!clean) return;
  try {
    const prev = getRecentSearches().filter((item) => item.toLowerCase() !== clean.toLowerCase());
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify([clean, ...prev].slice(0, 5)));
  } catch {
    // ignore storage errors
  }
}

const CHARGING_TIPS = [
  {
    connector: 'CCS2',
    title: 'CCS2 DC Fast',
    subtitle: '30 – 240 kW · Highway & metro SUVs',
  },
  {
    connector: 'Type 2',
    title: 'Type 2 AC',
    subtitle: '3.3 – 22 kW · Malls, offices & apartments',
  },
  {
    connector: 'Bharat DC-001',
    title: 'Bharat DC-001',
    subtitle: '15 – 20 kW · Fleet & compact EVs',
  },
  {
    connector: '16A Socket',
    title: '16A Socket',
    subtitle: '3.3 kW · Electric 2W & scooters',
  },
];

function CompactMobileStationCard({ station }: { station: Station }) {
  const uniqueConnectors = Array.from(new Set(station.connectors.map((c) => c.connector_type)));
  const hasLiveStatus = station.availability_mode !== 'unavailable';
  const availCount = station.available_connectors_count;

  return (
    <div className="w-[285px] shrink-0 snap-start rounded-2xl border border-[#E2E8F0] bg-white p-4 flex flex-col justify-between shadow-[0_1px_3px_rgba(11,18,32,0.04)]">
      <div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <span className="truncate font-semibold text-[#1D4ED8]">{station.operator_name}</span>
          {station.distance_km !== null && station.distance_km !== undefined && (
            <span className="tabular-nums font-semibold text-[#0B1220] shrink-0">
              {station.distance_km} km
            </span>
          )}
        </div>
        <h3 className="mt-1 text-sm font-semibold text-[#0B1220] line-clamp-1">{station.name}</h3>
        <p className="mt-0.5 text-xs text-[#64748B] line-clamp-1">
          {[station.city, station.state].filter(Boolean).join(', ') || station.address}
        </p>

        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#111827]">
          <Zap className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
          <span className="font-medium tabular-nums">
            {station.max_power_kw > 0 ? `${station.max_power_kw} kW` : 'Power unverified'}
          </span>
          <span className="text-[#CBD5E1]" aria-hidden="true">
            ·
          </span>
          <span className="truncate text-[#64748B]">
            {uniqueConnectors.length > 0 ? uniqueConnectors.slice(0, 2).join(', ') : 'Connectors unlisted'}
          </span>
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#F1F5F9]">
        <div className="text-[11px] mb-2.5">
          {hasLiveStatus && availCount !== null ? (
            <span className={`font-semibold tabular-nums ${availCount > 0 ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
              {availCount}/{station.total_connectors_count} available · {formatRelativeAge(station.last_synced_at)}
            </span>
          ) : (
            <span className="text-[#64748B]">
              {station.supports_voltpath_booking ? 'VoltPath Bookable' : getSourceLabel(station.source)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href={getGoogleMapsDirectionsUrl(station.lat, station.lng, station.name)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#111827] active:bg-[#E2E8F0]"
          >
            <Navigation className="h-3.5 w-3.5 text-[#2563EB]" />
            Directions
          </a>
          <Link
            to={`/stations/${encodeURIComponent(station.id)}`}
            state={{ station }}
            className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#2563EB] text-xs font-semibold text-white active:bg-[#1D4ED8]"
          >
            Details
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function MobileHomeView() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['public-network-summary'],
    queryFn: () => stationService.getNetworkSummary(),
  });

  const citiesQuery = useQuery({
    queryKey: ['landing-cities'],
    queryFn: () => stationService.getCities(),
  });

  const featuredQuery = useQuery({
    queryKey: ['mobile-home-featured'],
    queryFn: () => stationService.list({ limit: 6 }),
  });

  const nearbyQuery = useQuery({
    queryKey: ['mobile-home-nearby', coords],
    queryFn: () => stationService.nearby(coords!.lat, coords!.lng, 40),
    enabled: Boolean(coords),
  });

  const bookingsQuery = useQuery({
    queryKey: ['bookings', 'mobile-home'],
    queryFn: () => bookingService.list({ limit: 5 }),
    enabled: isAuthenticated,
  });

  const favouritesQuery = useQuery({
    queryKey: ['favourites'],
    queryFn: () => stationService.getFavourites(),
    enabled: isAuthenticated,
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => vehicleService.list(),
    enabled: isAuthenticated,
  });

  const filteredCities = useMemo(() => {
    const cities = citiesQuery.data?.cities ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cities.slice(0, 6);
    return cities
      .filter((c) => c.city.toLowerCase().includes(q) || c.state.toLowerCase().includes(q))
      .slice(0, 6);
  }, [citiesQuery.data, searchQuery]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (clean) {
      saveRecentSearch(clean);
      setRecentSearches(getRecentSearches());
    }
    setSearchFocused(false);
    navigate(clean ? `/find?q=${encodeURIComponent(clean)}` : '/find');
  };

  const handleRequestLocation = (openMapAfter = false) => {
    setLocationError('');
    if (!navigator.geolocation) {
      setLocationError('Geolocation is unavailable on this browser.');
      if (openMapAfter) navigate('/find');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(next);
        setLocating(false);
        if (openMapAfter) {
          navigate(`/find?lat=${next.lat.toFixed(5)}&lng=${next.lng.toFixed(5)}`);
        }
      },
      () => {
        setLocating(false);
        setLocationError('Location permission denied — search by city or PIN code above.');
      },
      { timeout: 8000 }
    );
  };

  const upcomingBookings = (bookingsQuery.data?.bookings ?? []).filter(
    (b) => b.status === 'confirmed'
  );
  const recentBookings = bookingsQuery.data?.bookings ?? [];
  const favourites = favouritesQuery.data?.favourites ?? [];
  const vehicles = vehiclesQuery.data?.vehicles ?? [];
  const nearbyStations = nearbyQuery.data?.stations ?? [];
  const featuredStations = featuredQuery.data?.stations ?? [];
  const carouselStations = coords ? nearbyStations : featuredStations;

  const firstName = user?.name?.split(' ')[0] || '';

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] mobile-tap-clean">
      {/* Top iOS Greeting Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] pt-safe">
        <div className="px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Zap className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#64748B] leading-none">
                {getTimeGreeting()}
              </p>
              <h1 className="text-base font-display font-bold text-[#0B1220] truncate mt-0.5 leading-tight">
                {isAuthenticated ? firstName : 'VoltPath India'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user?.role === 'admin' && (
              <Link
                to="/admin"
                aria-label="Open Admin Console"
                className="min-h-[44px] px-2.5 rounded-xl bg-[#0B1220] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Shield className="h-3.5 w-3.5 text-[#60A5FA]" />
                <span>Admin</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setAlertsOpen(true)}
              aria-label="Notifications and upcoming alerts"
              className="relative h-11 w-11 rounded-xl border border-[#E2E8F0] bg-white flex items-center justify-center text-[#111827] active:bg-[#F1F5F9] cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" />
              {upcomingBookings.length > 0 && (
                <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#2563EB]" />
              )}
            </button>
            <Link
              to={isAuthenticated ? '/profile' : '/auth/sign-in'}
              aria-label={isAuthenticated ? 'Open profile' : 'Sign in'}
              className="h-11 px-3 rounded-xl border border-[#E2E8F0] bg-[#EFF6FF] text-xs font-semibold text-[#1D4ED8] flex items-center justify-center"
            >
              {isAuthenticated ? (firstName.slice(0, 2).toUpperCase() || 'VP') : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      <div className="px-4 pt-4 space-y-6 max-w-3xl mx-auto">
        {/* Search Bar + Suggestions */}
        <section aria-label="Search charging stations" className="relative">
          <form onSubmit={handleSubmitSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="City, PIN code, highway, or station…"
                aria-label="Search city, PIN code, or charging station"
                className="w-full h-12 rounded-2xl border border-[#E2E8F0] bg-white pl-10 pr-10 text-base text-[#111827] placeholder:text-[#94A3B8] shadow-[0_1px_2px_rgba(11,18,32,0.03)] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg flex items-center justify-center text-[#64748B]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleRequestLocation(true)}
              disabled={locating}
              aria-label="Use current GPS location"
              className="h-12 w-12 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shrink-0 active:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer shadow-xs"
            >
              <LocateFixed className={`h-5 w-5 ${locating ? 'animate-pulse' : ''}`} />
            </button>
          </form>

          {searchFocused && (recentSearches.length > 0 || filteredCities.length > 0) && (
            <div className="absolute left-0 right-0 top-[54px] z-30 rounded-2xl border border-[#E2E8F0] bg-white shadow-xl p-2 space-y-1">
              {recentSearches.length > 0 && !searchQuery && (
                <div className="px-2 py-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    Recent Searches
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {recentSearches.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onMouseDown={() => navigate(`/find?q=${encodeURIComponent(item)}`)}
                        className="min-h-[36px] px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-[#111827]"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredCities.length > 0 && (
                <div>
                  <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    Cities Across India
                  </p>
                  {filteredCities.map((c) => (
                    <button
                      key={`${c.city}-${c.state}`}
                      type="button"
                      onMouseDown={() => {
                        saveRecentSearch(c.city);
                        navigate(`/find?city=${encodeURIComponent(c.city)}&lat=${c.lat}&lng=${c.lng}`);
                      }}
                      className="w-full min-h-[44px] px-2.5 rounded-xl flex items-center justify-between text-left hover:bg-[#F8FAFC] active:bg-[#EFF6FF]"
                    >
                      <span className="text-sm font-medium text-[#111827]">
                        {c.city}
                        <span className="text-xs text-[#64748B]"> · {c.state}</span>
                      </span>
                      <span className="text-xs font-mono text-[#2563EB] tabular-nums">
                        {c.station_count.toLocaleString('en-IN')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* PWA Install Banner (native prompt or iOS Add-to-Home guide) */}
        <PWAInstallButton variant="card" />

        {/* Quick Actions Grid (2x2 on phone, 4-col on tablet) */}
        <section aria-label="Quick actions" className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <Link
            to="/find"
            className="min-h-[68px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 flex items-center gap-3 active:scale-[0.98] transition-transform"
          >
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <Compass className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1220] leading-tight">Find Stations</p>
              <p className="text-[11px] text-[#64748B] truncate mt-0.5">India map</p>
            </div>
          </Link>

          <Link
            to="/bookings"
            className="min-h-[68px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 flex items-center gap-3 active:scale-[0.98] transition-transform"
          >
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1220] leading-tight">My Bookings</p>
              <p className="text-[11px] text-[#64748B] truncate mt-0.5 tabular-nums">
                {isAuthenticated ? `${upcomingBookings.length} active` : 'Sign in'}
              </p>
            </div>
          </Link>

          <Link
            to="/vehicles"
            className="min-h-[68px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 flex items-center gap-3 active:scale-[0.98] transition-transform"
          >
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <Car className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1220] leading-tight">My Vehicles</p>
              <p className="text-[11px] text-[#64748B] truncate mt-0.5 tabular-nums">
                {isAuthenticated ? `${vehicles.length} saved` : 'Manage EVs'}
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => handleRequestLocation(false)}
            className="min-h-[68px] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 flex items-center gap-3 text-left active:scale-[0.98] transition-transform cursor-pointer"
          >
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <LocateFixed className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1220] leading-tight">Nearby</p>
              <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                {locating ? 'Locating…' : coords ? 'Updated' : 'Within 40 km'}
              </p>
            </div>
          </button>
        </section>

        {/* Nearby / Featured Charging Stations Horizontal Carousel */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1220]">
                {coords ? 'Nearby Stations' : 'Featured Hubs Across India'}
              </h2>
              <p className="text-xs text-[#64748B]">
                {coords
                  ? 'Sorted by distance from your current GPS position'
                  : 'Tap Nearby above to sort by your current location'}
              </p>
            </div>
            <Link
              to={coords ? `/find?lat=${coords.lat}&lng=${coords.lng}` : '/find'}
              className="min-h-[44px] inline-flex items-center gap-0.5 text-xs font-semibold text-[#2563EB] shrink-0"
            >
              <span>See all</span>
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          {locationError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-[#92400E]">
              {locationError}
            </p>
          )}

          {(coords ? nearbyQuery.isLoading : featuredQuery.isLoading) ? (
            <div className="flex gap-3 overflow-hidden">
              <Skeleton className="h-48 w-[285px] shrink-0 rounded-2xl" />
              <Skeleton className="h-48 w-[285px] shrink-0 rounded-2xl" />
            </div>
          ) : carouselStations.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111827]">No stations found within 40 km</p>
              <p className="text-xs text-[#64748B]">
                Open the interactive India map to browse neighbouring districts or Google Places EV locations.
              </p>
              <Link
                to="/find"
                className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-[#2563EB] text-xs font-semibold text-white"
              >
                Open Interactive Map
              </Link>
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 pb-1">
              {carouselStations.slice(0, 8).map((station) => (
                <CompactMobileStationCard key={station.id} station={station} />
              ))}
            </div>
          )}
        </section>

        {/* Recent Bookings (Signed-in) */}
        {isAuthenticated && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1220]">Recent Bookings</h2>
              <Link
                to="/bookings"
                className="min-h-[44px] inline-flex items-center gap-0.5 text-xs font-semibold text-[#2563EB]"
              >
                <span>History</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            {recentBookings.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#111827]">No reservations yet</p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Book partner hubs directly from the map.
                  </p>
                </div>
                <Link
                  to="/find"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[#EFF6FF] text-xs font-semibold text-[#2563EB] inline-flex items-center shrink-0"
                >
                  Explore
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentBookings.slice(0, 2).map((b) => (
                  <Link
                    key={b.id}
                    to="/bookings"
                    className="block rounded-2xl border border-[#E2E8F0] bg-white p-4 active:bg-[#F8FAFC]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#2563EB]">
                        {b.booking_reference}
                      </span>
                      <BookingStatusBadge status={b.status} />
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-[#0B1220] line-clamp-1">
                      {b.station_name}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                      {b.slot_date} · {b.start_time}–{b.end_time} · {b.connector_type} (
                      {b.max_power_kw} kW)
                      {b.pricing_verified && b.estimated_amount_inr !== null
                        ? ` · ${formatInr(b.estimated_amount_inr)}`
                        : ''}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Saved Favourites (Signed-in) */}
        {isAuthenticated && favourites.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1220] flex items-center gap-1.5">
                <Heart className="h-4 w-4 text-[#DC2626] fill-[#DC2626]" />
                Saved Stations
              </h2>
              <Link
                to="/favourites"
                className="min-h-[44px] inline-flex items-center gap-0.5 text-xs font-semibold text-[#2563EB]"
              >
                <span>All ({favourites.length})</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 pb-1">
              {favourites.slice(0, 6).map((st) => (
                <CompactMobileStationCard key={st.id} station={st} />
              ))}
            </div>
          </section>
        )}

        {/* EV Charging Tips & Connector Shortcuts */}
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-[#0B1220]">
            Connector & Charging Guide
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {CHARGING_TIPS.map((tip) => (
              <Link
                key={tip.connector}
                to={`/find?connectorType=${encodeURIComponent(tip.connector)}`}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5 active:border-[#2563EB]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#0B1220]">{tip.title}</span>
                  <Zap className="h-4 w-4 text-[#2563EB]" />
                </div>
                <p className="mt-1 text-[11px] text-[#64748B] leading-snug">{tip.subtitle}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* National Network Coverage Snapshot */}
        {summaryQuery.data && summaryQuery.data.activeStations > 0 && (
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2">
            <p className="text-xs font-semibold text-[#2563EB]">VoltPath National Network</p>
            <div className="grid grid-cols-3 gap-3 text-center pt-1">
              <div>
                <p className="font-display text-lg font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.activeStations.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#64748B]">Stations</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.statesCovered}/{summaryQuery.data.totalStatesAndUts ?? 36}
                </p>
                <p className="text-[11px] text-[#64748B]">States & UTs</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.bookableStations}
                </p>
                <p className="text-[11px] text-[#64748B]">Bookable</p>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Real Notification Alerts / Upcoming Booking Modal */}
      <Modal
        open={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        title="Booking & Availability Alerts"
        description={
          isAuthenticated
            ? 'Live summary of your upcoming charging reservations and alert settings.'
            : 'Sign in to receive booking reminders and station availability updates.'
        }
      >
        {!isAuthenticated ? (
          <div className="space-y-4">
            <p className="text-sm text-[#64748B]">
              Create or sign in to a VoltPath driver account to manage EV reservations and charger notifications.
            </p>
            <Link
              to="/auth/sign-in"
              onClick={() => setAlertsOpen(false)}
              className="flex items-center justify-center min-h-[44px] rounded-xl bg-[#2563EB] text-sm font-semibold text-white"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {upcomingBookings.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#64748B] flex items-center gap-3">
                <Clock className="h-5 w-5 text-[#2563EB] shrink-0" />
                <span>No upcoming charging slots scheduled right now.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingBookings.map((b) => (
                  <Link
                    key={b.id}
                    to="/bookings"
                    onClick={() => setAlertsOpen(false)}
                    className="block rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/60 p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#1D4ED8]">
                        {b.booking_reference}
                      </span>
                      <span className="tabular-nums text-[#64748B]">
                        {b.slot_date} · {b.start_time}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#0B1220]">{b.station_name}</p>
                  </Link>
                ))}
              </div>
            )}

            <Link
              to="/profile"
              onClick={() => setAlertsOpen(false)}
              className="flex items-center justify-between min-h-[44px] rounded-xl border border-[#E2E8F0] px-3.5 text-xs font-semibold text-[#111827]"
            >
              <span>Manage notification preferences</span>
              <ChevronRight className="h-4 w-4 text-[#64748B]" />
            </Link>
          </div>
        )}
      </Modal>
    </div>
  );
}
