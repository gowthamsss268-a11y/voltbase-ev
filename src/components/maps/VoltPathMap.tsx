/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import Supercluster, { type ClusterProperties } from 'supercluster';
import { LocateFixed, MapPin, Navigation, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ServerCluster, Station } from '@/src/types';
import { formatRelativeAge, getGoogleMapsDirectionsUrl, getSourceLabel } from '@/src/utils/format';

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

interface VoltPathMapProps {
  apiKey: string;
  stations: Station[];
  serverClusters?: ServerCluster[];
  selectedStation: Station | null;
  onSelectStation: (station: Station | null) => void;
  center: { lat: number; lng: number };
  zoom: number;
  fitBounds?: MapBounds | null;
  onBoundsChange?: (bounds: MapBounds, center: { lat: number; lng: number }, zoom: number) => void;
  onRequestUserLocation?: () => void;
  userLocation?: { lat: number; lng: number } | null;
  heightClassName?: string;
}

interface StationPointProps {
  [key: string]: unknown;
  stationId: string;
  station: Station;
}

export const DEFAULT_INDIA_CENTER = { lat: 22.5, lng: 79.0 };
export const INDIA_INITIAL_BOUNDS: MapBounds = {
  north: 37.6,
  south: 6.4,
  east: 97.6,
  west: 68.0,
};

function formatCompactCount(count: number): string {
  if (count >= 10000) return `${Math.round(count / 1000)}k`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count);
}

function MapContent({
  stations,
  serverClusters = [],
  selectedStation,
  onSelectStation,
  center,
  zoom,
  fitBounds,
  onBoundsChange,
  onRequestUserLocation,
  userLocation,
}: Omit<VoltPathMapProps, 'apiKey' | 'heightClassName'>) {
  const map = useMap();
  const loadingStatus = useApiLoadingStatus();
  const [bbox, setBbox] = useState<[number, number, number, number]>([68, 6, 98, 38]);
  const [currentZoom, setCurrentZoom] = useState<number>(zoom);
  const [activeMarker, setActiveMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const markerRefs = useRef<Record<string, google.maps.marker.AdvancedMarkerElement | null>>({});
  const lastPanId = useRef<string | null>(null);
  const lastCenterZoom = useRef<string>(`${center.lat.toFixed(4)},${center.lng.toFixed(4)},${zoom}`);
  const lastFitBoundsKey = useRef<string>('');

  const useServerClustering = serverClusters.length > 0;

  // Build client-side Supercluster index when rendering individual/regional pins
  const clusterer = useMemo(() => {
    const sc = new Supercluster<StationPointProps, ClusterProperties>({
      radius: 52,
      maxZoom: 15,
      minPoints: 3,
    });
    if (useServerClustering) return sc;
    const features = stations
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => ({
        type: 'Feature' as const,
        id: s.id,
        geometry: {
          type: 'Point' as const,
          coordinates: [s.lng, s.lat] as [number, number],
        },
        properties: {
          stationId: s.id,
          station: s,
        },
      }));
    sc.load(features);
    return sc;
  }, [stations, useServerClustering]);

  const clusters = useMemo(() => {
    if (useServerClustering) return [];
    try {
      return clusterer.getClusters(bbox, Math.floor(currentZoom));
    } catch {
      return [];
    }
  }, [clusterer, bbox, currentZoom, useServerClustering]);

  // Fit map bounds programmatically when fitBounds prop updates
  useEffect(() => {
    if (!map || !fitBounds) return;
    const key = `${fitBounds.north.toFixed(4)}:${fitBounds.south.toFixed(4)}:${fitBounds.east.toFixed(4)}:${fitBounds.west.toFixed(4)}`;
    if (lastFitBoundsKey.current !== key) {
      lastFitBoundsKey.current = key;
      map.fitBounds(fitBounds, { top: 36, right: 36, bottom: 36, left: 36 });
    }
  }, [map, fitBounds]);

  // Pan map when center/zoom prop updates explicitly (e.g., clicking a card, reset view)
  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(4)},${center.lng.toFixed(4)},${zoom}`;
    if (lastCenterZoom.current !== key) {
      lastCenterZoom.current = key;
      map.panTo(center);
      if (zoom) {
        map.setZoom(zoom);
      }
    }
  }, [map, center, zoom]);

  // Focus selected station when clicked from sidebar list
  useEffect(() => {
    if (!map || !selectedStation) return;
    if (lastPanId.current !== selectedStation.id) {
      lastPanId.current = selectedStation.id;
      map.panTo({ lat: selectedStation.lat, lng: selectedStation.lng });
      const z = map.getZoom() ?? 11;
      if (z < 13) {
        map.setZoom(14);
      }
      const el = markerRefs.current[selectedStation.id];
      if (el) {
        setActiveMarker(el);
      }
    }
  }, [map, selectedStation]);

  // Attach marker reference if selectedStation just appeared after zoom-in
  useEffect(() => {
    if (!selectedStation) return;
    const el = markerRefs.current[selectedStation.id];
    if (el && activeMarker !== el) {
      setActiveMarker(el);
    }
  }, [stations, selectedStation, activeMarker]);

  // Track viewport bounds and notify parent on idle
  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleIdle = () => {
      const b = map.getBounds();
      const c = map.getCenter();
      const z = map.getZoom() ?? 5;
      if (!b || !c) return;
      const ne = b.getNorthEast();
      const sw = b.getSouthWest();
      const nextBbox: [number, number, number, number] = [
        sw.lng(),
        sw.lat(),
        ne.lng(),
        ne.lat(),
      ];
      setBbox(nextBbox);
      setCurrentZoom(z);

      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        onBoundsChange?.(
          { north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng() },
          { lat: c.lat(), lng: c.lng() },
          z
        );
      }, 280);
    };

    const listener = map.addListener('idle', handleIdle);
    return () => {
      listener.remove();
      if (timer) clearTimeout(timer);
    };
  }, [map, onBoundsChange]);

  const handleClusterClick = useCallback(
    (clusterId: number, lat: number, lng: number) => {
      if (!map) return;
      const expansionZoom = Math.min(clusterer.getClusterExpansionZoom(clusterId), 17);
      map.panTo({ lat, lng });
      map.setZoom(expansionZoom);
    },
    [clusterer, map]
  );

  const handleServerClusterClick = useCallback(
    (cluster: ServerCluster) => {
      if (!map) return;
      map.panTo({ lat: cluster.lat, lng: cluster.lng });
      map.setZoom(Math.min(cluster.expansionZoom, 15));
    },
    [map]
  );

  if (loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#F1F5F9] p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <MapPin className="h-8 w-8 text-[#DC2626] mx-auto mb-3" />
          <h3 className="text-base font-semibold text-[#111827]">Google Maps failed to load</h3>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Verify your Google Maps API key configuration or network access. Station search results remain available in the list panel.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={center || DEFAULT_INDIA_CENTER}
        defaultZoom={zoom || 5}
        minZoom={4}
        maxZoom={19}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={() => {
          setActiveMarker(null);
          onSelectStation(null);
        }}
      >
        {userLocation && (
          <AdvancedMarker position={userLocation} title="Your current location">
            <div className="h-4 w-4 rounded-full bg-[#2563EB] border-2 border-white shadow-md ring-4 ring-[#2563EB]/25" />
          </AdvancedMarker>
        )}

        {/* Server-side National/Regional Clusters at low zoom */}
        {useServerClustering &&
          serverClusters.map((cl) => {
            const sizeClass =
              cl.count >= 1000
                ? 'h-12 w-12 text-xs'
                : cl.count >= 100
                ? 'h-10 w-10 text-xs'
                : 'h-9 w-9 text-[11px]';
            return (
              <AdvancedMarker
                key={cl.id}
                position={{ lat: cl.lat, lng: cl.lng }}
                zIndex={400 + Math.min(cl.count, 500)}
                onClick={() => handleServerClusterClick(cl)}
              >
                <div
                  title={`${cl.count.toLocaleString('en-IN')} charging stations in this area — click to zoom`}
                  className={`flex ${sizeClass} items-center justify-center rounded-full bg-[#2563EB] text-white border-2 border-white shadow-lg font-bold tabular-nums hover:bg-[#1D4ED8] hover:scale-105 transition-transform cursor-pointer ring-2 ring-[#2563EB]/25`}
                >
                  {formatCompactCount(cl.count)}
                </div>
              </AdvancedMarker>
            );
          })}

        {/* Client-side Supercluster + Individual Electric-Blue Markers */}
        {!useServerClustering &&
          clusters.map((feature) => {
            const [lng, lat] = feature.geometry.coordinates;
            const props = feature.properties as ClusterProperties | StationPointProps;

            if ('cluster' in props && props.cluster === true && typeof props.cluster_id === 'number') {
              const clusterProps = props as ClusterProperties;
              const count = clusterProps.point_count;
              return (
                <AdvancedMarker
                  key={`cluster-${clusterProps.cluster_id}`}
                  position={{ lat, lng }}
                  zIndex={500}
                  onClick={() => handleClusterClick(clusterProps.cluster_id, lat, lng)}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2563EB] text-white border-2 border-white shadow-md text-xs font-bold tabular-nums hover:bg-[#1D4ED8] transition-colors cursor-pointer ring-2 ring-[#2563EB]/25">
                    {clusterProps.point_count_abbreviated ?? count}
                  </div>
                </AdvancedMarker>
              );
            }

            const station = (props as StationPointProps).station;
            const isSelected = selectedStation?.id === station.id;
            const isBookable = station.supports_voltpath_booking;

            return (
              <AdvancedMarker
                key={station.id}
                position={{ lat: station.lat, lng: station.lng }}
                zIndex={isSelected ? 1000 : isBookable ? 250 : 120}
                ref={(el) => {
                  markerRefs.current[station.id] = el;
                }}
                onClick={() => {
                  lastPanId.current = station.id;
                  const el = markerRefs.current[station.id];
                  if (el) setActiveMarker(el);
                  onSelectStation(station);
                }}
              >
                <div
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-md border transition-transform cursor-pointer ${
                    isSelected
                      ? 'bg-[#0B1220] text-white border-[#60A5FA] ring-4 ring-[#2563EB]/30 scale-110'
                      : isBookable
                      ? 'bg-[#2563EB] text-white border-white hover:scale-105'
                      : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#2563EB] hover:bg-[#2563EB] hover:text-white'
                  }`}
                >
                  <Zap
                    className={`h-3 w-3 shrink-0 ${
                      isSelected || isBookable ? 'text-white' : 'text-[#2563EB]'
                    }`}
                  />
                  <span className="tabular-nums">
                    {station.max_power_kw > 0 ? `${station.max_power_kw}kW` : 'EV'}
                  </span>
                </div>
              </AdvancedMarker>
            );
          })}

        {selectedStation && activeMarker && (
          <InfoWindow
            anchor={activeMarker}
            pixelOffset={[0, -6]}
            onCloseClick={() => {
              setActiveMarker(null);
              onSelectStation(null);
            }}
          >
            <div className="max-w-[290px] p-1 font-sans text-[#111827]">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <p className="font-semibold text-[#2563EB] truncate">
                  {selectedStation.operator_name}
                </p>
                <span className="capitalize text-[#64748B] shrink-0">
                  {selectedStation.access_type.replace('_', ' ')}
                </span>
              </div>
              <h4 className="mt-0.5 text-sm font-semibold leading-snug text-[#111827]">
                {selectedStation.name}
              </h4>
              <p className="mt-0.5 text-[11px] font-medium text-[#475569]">
                {[selectedStation.city, selectedStation.state].filter(Boolean).join(', ')}
              </p>
              <p className="mt-0.5 text-xs text-[#64748B] line-clamp-2">
                {selectedStation.address}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#111827]">
                <span className="font-medium">
                  {selectedStation.connectors.length > 0
                    ? Array.from(new Set(selectedStation.connectors.map((c) => c.connector_type)))
                        .slice(0, 3)
                        .join(' · ')
                    : 'Connectors unlisted'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium tabular-nums">
                  {selectedStation.max_power_kw > 0
                    ? `${selectedStation.max_power_kw} kW`
                    : 'Power unlisted'}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#64748B]">
                <span>
                  {selectedStation.availability_mode !== 'unavailable' &&
                  selectedStation.available_connectors_count !== null
                    ? `${selectedStation.available_connectors_count}/${selectedStation.total_connectors_count} available`
                    : 'Availability unknown'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {getSourceLabel(selectedStation.source)} ({selectedStation.verification_status})
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeAge(selectedStation.last_synced_at)}</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Link
                  to={`/stations/${encodeURIComponent(selectedStation.id)}`}
                  state={{ station: selectedStation }}
                  className="inline-flex items-center justify-center rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1D4ED8] whitespace-nowrap"
                >
                  View Details
                </Link>
                <a
                  href={getGoogleMapsDirectionsUrl(
                    selectedStation.lat,
                    selectedStation.lng,
                    selectedStation.name
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] whitespace-nowrap"
                >
                  <Navigation className="h-3 w-3 text-[#2563EB]" />
                  Directions
                </a>
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      {onRequestUserLocation && (
        <button
          type="button"
          onClick={onRequestUserLocation}
          title="Center map on my current location"
          aria-label="Use my current location"
          className="absolute bottom-6 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#111827] shadow-md hover:bg-[#EFF6FF] hover:text-[#2563EB] transition-colors cursor-pointer"
        >
          <LocateFixed className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

export function VoltPathMap(props: VoltPathMapProps) {
  const { apiKey, heightClassName = 'h-full w-full' } = props;

  if (!apiKey) {
    return (
      <div
        className={`${heightClassName} flex items-center justify-center bg-[#F1F5F9] p-6 text-center`}
      >
        <div className="max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <MapPin className="h-8 w-8 text-[#2563EB] mx-auto mb-3" />
          <h3 className="text-base font-semibold text-[#111827]">
            Google Maps API key required
          </h3>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Configure <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code> to enable interactive Google Maps rendering. Station search and filtering remain available in the directory.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={heightClassName}>
      <APIProvider apiKey={apiKey} libraries={['marker']} language="en" region="IN">
        <MapContent {...props} />
      </APIProvider>
    </div>
  );
}
