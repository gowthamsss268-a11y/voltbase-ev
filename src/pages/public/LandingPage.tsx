import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  LocateFixed,
  ArrowRight,
  ChevronDown,
  Zap,
  ShieldCheck,
  MapPin,
  Clock,
} from 'lucide-react';
import { stationService } from '@/src/services/station.service';
import { StationCard } from '@/src/components/stations/StationCard';
import { StationCardSkeleton } from '@/src/components/common/Feedback';
import { Button } from '@/src/components/common/Button';
import { formatTimestamp } from '@/src/utils/format';
import { useIsMobileViewport } from '@/src/hooks/useMediaQuery';
import { MobileHomeView } from '@/src/components/mobile/MobileHomeView';

const CONNECTOR_TYPES = [
  {
    name: 'CCS2',
    current: 'DC Fast Charging',
    power: '30 – 240 kW',
    vehicles: 'Tata Nexon.ev, Curvv.ev, MG ZS EV, Mahindra XUV400, Hyundai Ioniq 5, BYD Atto 3',
  },
  {
    name: 'Type 2',
    current: 'AC Charging',
    power: '3.3 – 22 kW',
    vehicles: 'Most Indian electric cars at workplaces, malls, and residential complexes',
  },
  {
    name: 'Bharat DC-001',
    current: 'DC Charging',
    power: '15 – 20 kW',
    vehicles: 'Fleet sedans and compact commercial EVs using GB/T-compatible DC ports',
  },
  {
    name: 'Bharat AC-001',
    current: 'AC Charging',
    power: '3.3 – 10 kW',
    vehicles: 'Two-wheelers, three-wheelers, and standard 15A IEC 60309 sockets',
  },
  {
    name: 'CHAdeMO',
    current: 'DC Fast Charging',
    power: '50 kW',
    vehicles: 'Legacy Japanese EV imports and select commercial fleet vehicles',
  },
  {
    name: '16A Socket',
    current: 'Portable AC',
    power: '3.3 kW',
    vehicles: 'Electric scooters and motorcycles using portable OEM chargers',
  },
];

const FAQS = [
  {
    q: 'Which stations show live charger availability on VoltPath?',
    a: 'Only stations connected to the VoltPath Slot Controller or an authorised operator feed display live connector statuses. Third-party public records from directories without live telemetry are honestly marked as unknown so you are never misled.',
  },
  {
    q: 'Can I reserve a charging slot at every station listed on the map?',
    a: 'No. Online slot reservation is supported strictly on VoltPath Partner hubs. For external operators such as Tata Power EZ Charge, Statiq, Zeon, or BESCOM, VoltPath provides verified location details, connector specs, directions, and official operator links when available.',
  },
  {
    q: 'How does VoltPath keep station locations accurate across India?',
    a: 'VoltPath consolidates canonical partner hubs, public datasets, Open Charge Map records, and live Google Places EV discovery, while flagging nearby duplicate coordinates for administrator review.',
  },
  {
    q: 'Do I need an account to search for nearby EV chargers?',
    a: 'No. Searching, map filtering, viewing station details, and getting Google Maps directions are completely open. An account is only required to save vehicles, bookmark favourite stations, and manage slot bookings.',
  },
];

export function LandingPage() {
  const isMobileViewport = useIsMobileViewport();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [locating, setLocating] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const summaryQuery = useQuery({
    queryKey: ['public-network-summary'],
    queryFn: () => stationService.getNetworkSummary(),
  });

  const featuredQuery = useQuery({
    queryKey: ['landing-featured-stations'],
    queryFn: () => stationService.list({ limit: 4 }),
  });

  const citiesQuery = useQuery({
    queryKey: ['landing-cities'],
    queryFn: () => stationService.getCities(),
  });

  const operatorsQuery = useQuery({
    queryKey: ['landing-operators'],
    queryFn: () => stationService.getOperators(),
  });

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/find?q=${encodeURIComponent(q)}` : '/find');
  };

  const handleCurrentLocation = () => {
    if (!navigator.geolocation) {
      navigate('/find');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        navigate(
          `/find?lat=${pos.coords.latitude.toFixed(5)}&lng=${pos.coords.longitude.toFixed(5)}`
        );
      },
      () => {
        setLocating(false);
        navigate('/find');
      },
      { timeout: 8000 }
    );
  };

  if (isMobileViewport) {
    return <MobileHomeView />;
  }

  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Section */}
      <section className="bg-white border-b border-[#E2E8F0]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-semibold text-[#2563EB]">
                India EV Charging Discovery & Booking
              </p>
              <h1
                className="mt-3 font-display font-bold tracking-tight text-[#0B1220] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Find your next charge. Drive without limits.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#64748B] leading-relaxed max-w-xl">
                Discover EV charging stations across India, check charger availability where supported, and plan your charging stops with VoltPath.
              </p>

              <form onSubmit={handleSearchSubmit} className="mt-8 space-y-3 max-w-xl">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="City, PIN code, station, or operator (e.g. Bengaluru, 400051)"
                      aria-label="Search charging station location"
                      className="w-full h-12 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] pl-10 pr-4 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    />
                  </div>
                  <Button type="submit" size="lg" className="h-12 px-6">
                    Find Chargers
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
                  <button
                    type="button"
                    onClick={handleCurrentLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1.5 font-medium text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer disabled:opacity-60"
                  >
                    <LocateFixed className="h-4 w-4" />
                    <span>{locating ? 'Locating…' : 'Use current location'}</span>
                  </button>
                  <span className="text-[#CBD5E1]" aria-hidden="true">
                    ·
                  </span>
                  <Link
                    to="/find"
                    className="inline-flex items-center gap-1 font-medium text-[#111827] hover:text-[#2563EB]"
                  >
                    <span>Explore Map</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </form>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#0B1220]">
                <img
                  src="/src/assets/images/hero_ev_charging_1796042908711.jpg"
                  alt="Electric vehicle fast charging at a modern Indian EV hub at twilight"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/70 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-3 text-white">
                  <div>
                    <p className="text-xs font-medium text-[#BFDBFE]">
                      Verified Hub Infrastructure
                    </p>
                    <p className="mt-0.5 text-sm font-semibold">
                      CCS2 DC Fast & Type 2 AC discovery across Indian cities and expressways
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Genuine database snapshot strip (only rendered when backend returns real non-zero records) */}
          {summaryQuery.data && summaryQuery.data.activeStations > 0 && (
            <div className="mt-10 pt-8 border-t border-[#F1F5F9] grid grid-cols-2 md:grid-cols-4 gap-6">
              <div>
                <p className="font-display text-2xl font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.activeStations.toLocaleString('en-IN')}
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Active stations mapped across India
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.bookableStations.toLocaleString('en-IN')}
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  VoltPath slot-bookable hubs
                </p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold text-[#0B1220] tabular-nums">
                  {summaryQuery.data.statesCovered} / {summaryQuery.data.totalStatesAndUts ?? 36}
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  States & Union Territories indexed
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#111827]">Registry Source</p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {summaryQuery.data.sourceNote} · Updated{' '}
                  {formatTimestamp(summaryQuery.data.lastUpdatedAt)}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 1: How VoltPath Works */}
      <section id="how-it-works" className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight">
            How VoltPath works
          </h2>
          <p className="mt-3 text-base text-[#64748B]">
            Designed for daily urban commutes and intercity highway runs without guesswork.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <p className="font-mono text-xs font-semibold text-[#2563EB]">01. Locate & Filter</p>
            <h3 className="mt-2.5 text-lg font-semibold text-[#111827]">
              Search by city, PIN code, or map viewport
            </h3>
            <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
              Filter charging hubs by connector standard, AC or DC fast output, kW rating, operator network, and distance from your current route.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <p className="font-mono text-xs font-semibold text-[#2563EB]">02. Inspect Status</p>
            <h3 className="mt-2.5 text-lg font-semibold text-[#111827]">
              Verify connector specs and honest availability
            </h3>
            <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
              View EVSE-level port ratings, verified tariffs, and live slot status on supported hubs — with transparent timestamps and source attribution.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <p className="font-mono text-xs font-semibold text-[#2563EB]">03. Reserve or Navigate</p>
            <h3 className="mt-2.5 text-lg font-semibold text-[#111827]">
              Book partner bays or launch directions
            </h3>
            <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
              Lock in hourly charging windows at VoltPath-controlled hubs, or open turn-by-turn Google Maps navigation straight to any listed station.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Explore Charging Stations */}
      <section className="bg-white border-y border-[#E2E8F0]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight">
                Explore charging stations
              </h2>
              <p className="mt-2 text-base text-[#64748B]">
                Jump directly into major Indian cities or browse verified hubs below.
              </p>
            </div>
            <Link
              to="/find"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
            >
              Open Interactive Map
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {citiesQuery.data && citiesQuery.data.cities.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {citiesQuery.data.cities.slice(0, 10).map((c) => (
                <button
                  key={`${c.city}-${c.state}`}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/find?city=${encodeURIComponent(c.city)}&lat=${c.lat}&lng=${c.lng}`
                    )
                  }
                  className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs font-medium text-[#111827] hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {c.city} · <span className="text-[#64748B] tabular-nums">{c.station_count.toLocaleString('en-IN')}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
            {featuredQuery.isLoading ? (
              <>
                <StationCardSkeleton />
                <StationCardSkeleton />
              </>
            ) : (
              featuredQuery.data?.stations.map((station) => (
                <StationCard key={station.id} station={station} />
              ))
            )}
          </div>
        </div>
      </section>

      {/* Section 3: Charging Network Discovery & Supported Connector Types */}
      <section id="networks" className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight">
              Charging networks & supported connectors
            </h2>
            <p className="mt-3 text-base text-[#64748B] leading-relaxed">
              VoltPath indexes stations across India’s public utilities, highway operators, and commercial charging networks with clear distinction between live-connected and directory-listed sites.
            </p>

            <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
              {(operatorsQuery.data?.operators ?? []).slice(0, 6).map((op) => (
                <Link
                  key={op.id}
                  to={`/find?operator=${encodeURIComponent(op.name)}`}
                  className="flex items-center justify-between px-4 py-3.5 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#111827]">{op.name}</p>
                    <p className="text-xs text-[#64748B]">
                      {op.ocpi_supported ? 'Direct VoltPath slot & telemetry support' : 'Directory & navigation support'}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#2563EB] tabular-nums">
                    {op.station_count.toLocaleString('en-IN')} {op.station_count === 1 ? 'site' : 'sites'}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CONNECTOR_TYPES.map((conn) => (
              <Link
                key={conn.name}
                to={`/find?connectorType=${encodeURIComponent(conn.name)}`}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 hover:border-[#2563EB] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#111827]">{conn.name}</h3>
                  <Zap className="h-4 w-4 text-[#2563EB]" />
                </div>
                <p className="mt-1 text-xs font-medium text-[#2563EB]">
                  {conn.current} · <span className="tabular-nums">{conn.power}</span>
                </p>
                <p className="mt-2.5 text-xs text-[#64748B] leading-relaxed">{conn.vehicles}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Benefits of VoltPath + Visual Showcase */}
      <section id="about" className="bg-white border-y border-[#E2E8F0]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-6">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight">
                Built for clarity across urban hubs and expressway corridors
              </h2>

              <div className="space-y-5">
                <div className="flex items-start gap-3.5">
                  <ShieldCheck className="h-5 w-5 text-[#2563EB] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">
                      Verified data provenance
                    </h3>
                    <p className="mt-1 text-sm text-[#64748B]">
                      Every station card discloses its source network, verification status, and whether live availability telemetry is actually connected.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Clock className="h-5 w-5 text-[#2563EB] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">
                      Conflict-free slot reservations
                    </h3>
                    <p className="mt-1 text-sm text-[#64748B]">
                      Reserve specific EVSE connectors at VoltPath-controlled hubs with vehicle compatibility matching and atomic booking confirmation.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <MapPin className="h-5 w-5 text-[#2563EB] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">
                      Viewport-aware India map discovery
                    </h3>
                    <p className="mt-1 text-sm text-[#64748B]">
                      Pan and zoom across India to dynamically load stations inside your visible map bounds, powered by Google Maps Platform.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#F1F5F9]">
                <img
                  src="/src/assets/images/station_hub_urban_1796042908950.jpg"
                  alt="Modern covered urban EV fast charging plaza in India"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="p-4 bg-white">
                  <p className="text-sm font-semibold text-[#111827]">Urban Metro Hubs</p>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Covered business district bays with AC and DC fast chargers
                  </p>
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#F1F5F9]">
                <img
                  src="/src/assets/images/highway_corridor_charge_1796042908405.jpg"
                  alt="Solar canopy EV fast charging stop along an Indian expressway"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="p-4 bg-white">
                  <p className="text-sm font-semibold text-[#111827]">Highway Corridors</p>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    High-power CCS2 corridors along major Indian expressways
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: FAQ */}
      <section className="mx-auto max-w-[960px] px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220] tracking-tight text-center">
          Frequently asked questions
        </h2>
        <div className="mt-8 divide-y divide-[#E2E8F0] rounded-2xl border border-[#E2E8F0] bg-white">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-semibold text-[#111827]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-[#64748B] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
