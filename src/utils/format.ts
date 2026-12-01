import type { ConnectorStatus, StationSource } from '@/src/types';

export function formatInr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Unverified';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatRelativeAge(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Unknown';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export function isStaleTimestamp(iso: string | null | undefined, thresholdHours = 24): boolean {
  if (!iso) return true;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > thresholdHours * 3600 * 1000;
}

export function getGoogleMapsDirectionsUrl(lat: number, lng: number, name?: string): string {
  const dest = `${lat},${lng}`;
  const query = name ? `&destination_place_id=&query=${encodeURIComponent(name)}` : '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}${query}`;
}

export function getSourceLabel(source: StationSource | string): string {
  switch (source) {
    case 'voltpath_canonical':
      return 'VoltPath Partner Registry';
    case 'bee_ev_yatra':
      return 'BEE / EV Yatra (Oct 2025)';
    case 'india_ev_odbl':
      return 'India EV Open Directory (ODbL)';
    case 'open_charge_map':
      return 'Open Charge Map';
    case 'google_places':
      return 'Google Places (Live)';
    case 'ocpi_partner':
      return 'OCPI Partner Feed';
    default:
      return source;
  }
}

export function getConnectorStatusLabel(status: ConnectorStatus): string {
  switch (status) {
    case 'available':
      return 'Available';
    case 'occupied':
      return 'Occupied';
    case 'reserved':
      return 'Reserved';
    case 'out_of_service':
      return 'Out of service';
    case 'stale':
      return 'Stale data';
    case 'unknown':
    default:
      return 'Unknown';
  }
}
