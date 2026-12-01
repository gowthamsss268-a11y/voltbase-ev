import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  LocateFixed,
  Car,
  CalendarClock,
  Heart,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/src/contexts/AuthContext';
import { vehicleService } from '@/src/services/vehicle.service';
import { bookingService } from '@/src/services/booking.service';
import { stationService } from '@/src/services/station.service';
import { StationCard } from '@/src/components/stations/StationCard';
import { BookingStatusBadge } from '@/src/components/common/StatusBadge';
import { EmptyState, Skeleton } from '@/src/components/common/Feedback';
import { Button } from '@/src/components/common/Button';
import { formatInr } from '@/src/utils/format';
import { useIsMobileViewport } from '@/src/hooks/useMediaQuery';
import { MobileHomeView } from '@/src/components/mobile/MobileHomeView';

export function DashboardPage() {
  const isMobileViewport = useIsMobileViewport();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => vehicleService.list(),
  });

  const bookingsQuery = useQuery({
    queryKey: ['bookings', 'dashboard'],
    queryFn: () => bookingService.list({ limit: 5 }),
  });

  const favouritesQuery = useQuery({
    queryKey: ['favourites'],
    queryFn: () => stationService.getFavourites(),
  });

  const nearbyQuery = useQuery({
    queryKey: ['dashboard-nearby', coords],
    queryFn: () => stationService.nearby(coords!.lat, coords!.lng, 40),
    enabled: Boolean(coords),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(searchQuery.trim() ? `/find?q=${encodeURIComponent(searchQuery.trim())}` : '/find');
  };

  const handleFindNearby = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 8000 }
    );
  };

  const vehicles = vehiclesQuery.data?.vehicles ?? [];
  const bookings = bookingsQuery.data?.bookings ?? [];
  const upcomingBookings = bookings.filter((b) => b.status === 'confirmed');
  const favourites = favouritesQuery.data?.favourites ?? [];

  if (isMobileViewport) {
    return <MobileHomeView />;
  }

  return (
    <div className="space-y-8">
      {/* Welcome & Quick Search */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#2563EB]">Driver Overview</p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
              Welcome back, {user?.name}
            </h1>
            <p className="mt-1 text-sm text-[#64748B]">
              Search Indian charging stations, inspect your upcoming slots, or manage your registered EVs.
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto lg:min-w-[420px]">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search city, PIN code, or station…"
                className="w-full h-11 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] pl-10 pr-3.5 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <Button type="submit">Find Chargers</Button>
          </form>
        </div>

        <div className="mt-6 pt-5 border-t border-[#F1F5F9] flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleFindNearby}
            loading={locating}
            leftIcon={<LocateFixed className="h-3.5 w-3.5 text-[#2563EB]" />}
          >
            Discover Nearby Chargers
          </Button>
          <Link
            to="/vehicles"
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC]"
          >
            <Car className="h-3.5 w-3.5 text-[#2563EB]" />
            Manage Vehicles ({vehicles.length})
          </Link>
          <Link
            to="/bookings"
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC]"
          >
            <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
            View All Bookings ({bookingsQuery.data?.total ?? 0})
          </Link>
        </div>
      </div>

      {/* Nearby Stations (when location granted) */}
      {coords && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#0B1220]">
              Nearby Charging Stations
            </h2>
            <Link
              to={`/find?lat=${coords.lat}&lng=${coords.lng}`}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Open on map
            </Link>
          </div>
          {nearbyQuery.isLoading ? (
            <Skeleton className="h-36 w-full rounded-xl" />
          ) : (nearbyQuery.data?.stations.length ?? 0) === 0 ? (
            <EmptyState
              icon={<MapPin className="h-5 w-5" />}
              title="No stations within 40 km"
              description="Open the interactive map to search a wider area or enable Google Places EV discovery."
              action={
                <Link to="/find">
                  <Button size="sm">Open Map</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {nearbyQuery.data!.stations.slice(0, 4).map((st) => (
                <StationCard key={st.id} station={st} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Upcoming Bookings & Saved Vehicles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#0B1220]">Upcoming Bookings</h2>
            <Link to="/bookings" className="text-xs font-semibold text-[#2563EB] hover:underline">
              Booking history
            </Link>
          </div>

          {bookingsQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-xl" />
          ) : upcomingBookings.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-5 w-5" />}
              title="No upcoming bookings"
              description="Reserve a charging bay at any VoltPath-supported hub to see your upcoming schedule here."
              action={
                <Link to="/find">
                  <Button size="sm">Find Bookable Stations</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {upcomingBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#64748B]">
                      <span className="font-mono font-semibold text-[#111827]">{b.booking_reference}</span>
                      <span>·</span>
                      <span className="tabular-nums">{b.slot_date} · {b.start_time}–{b.end_time}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#111827]">{b.station_name}</h3>
                    <p className="text-xs text-[#64748B]">
                      {b.connector_type} ({b.max_power_kw} kW) · {b.pricing_verified ? formatInr(b.estimated_amount_inr) : 'Tariff unverified'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <BookingStatusBadge status={b.status} />
                    <Link
                      to="/bookings"
                      className="text-xs font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1"
                    >
                      Manage
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#0B1220]">Saved Vehicles</h2>
            <Link to="/vehicles" className="text-xs font-semibold text-[#2563EB] hover:underline">
              Manage
            </Link>
          </div>

          {vehiclesQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-xl" />
          ) : vehicles.length === 0 ? (
            <EmptyState
              icon={<Car className="h-5 w-5" />}
              title="No vehicles added"
              description="Add your electric car or two-wheeler to match compatible connectors quickly."
              action={
                <Link to="/vehicles">
                  <Button size="sm">Add Vehicle</Button>
                </Link>
              }
            />
          ) : (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
              {vehicles.map((v) => (
                <div key={v.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#111827]">
                        {v.brand} {v.model}
                      </p>
                      {v.is_default && (
                        <span className="text-xs font-medium text-[#2563EB]">· Default</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {v.category} · {v.compatible_connectors.join(', ')}
                    </p>
                  </div>
                  {v.registration_number && (
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">
                      {v.registration_number}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Favourite Stations */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#0B1220]">Favourite Stations</h2>
          <Link to="/favourites" className="text-xs font-semibold text-[#2563EB] hover:underline">
            View all
          </Link>
        </div>

        {favouritesQuery.isLoading ? (
          <Skeleton className="h-32 w-full rounded-xl" />
        ) : favourites.length === 0 ? (
          <EmptyState
            icon={<Heart className="h-5 w-5" />}
            title="No favourite stations yet"
            description="Bookmark charging hubs you visit regularly from the map or station details page."
            action={
              <Link to="/find">
                <Button size="sm" variant="outline">
                  Browse Stations
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {favourites.slice(0, 4).map((st) => (
              <StationCard key={st.id} station={st} isFavourite />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
