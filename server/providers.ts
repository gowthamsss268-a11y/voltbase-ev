import crypto from 'node:crypto';
import { db } from './db.ts';

export interface EphemeralPlaceStation {
  id: string;
  external_id: string;
  source: 'google_places';
  name: string;
  operator_name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  access_type: 'public';
  operating_hours: string;
  amenities: string[];
  pricing_text: string;
  pricing_verified: boolean;
  pricing_per_kwh_inr: null;
  contact_phone: string;
  operator_booking_url: string;
  supports_voltpath_booking: false;
  availability_mode: 'unavailable';
  verification_status: 'verified';
  last_synced_at: string;
  attribution: 'Google Maps';
  connectors: Array<{
    id: string;
    evse_uid: string;
    connector_number: number;
    connector_type: string;
    current_type: 'AC' | 'DC';
    max_power_kw: number;
    status: 'unknown';
    status_source: string;
    last_updated_at: string;
  }>;
}

function mapGoogleConnectorType(gType: string | undefined): { type: string; current: 'AC' | 'DC' } {
  switch (gType) {
    case 'EV_CONNECTOR_TYPE_CCS_COMBO_2':
      return { type: 'CCS2', current: 'DC' };
    case 'EV_CONNECTOR_TYPE_CCS_COMBO_1':
      return { type: 'CCS1', current: 'DC' };
    case 'EV_CONNECTOR_TYPE_CHADEMO':
      return { type: 'CHAdeMO', current: 'DC' };
    case 'EV_CONNECTOR_TYPE_TYPE_2':
      return { type: 'Type 2', current: 'AC' };
    case 'EV_CONNECTOR_TYPE_WALL_OUTLET':
      return { type: '16A Socket', current: 'AC' };
    default:
      return { type: 'Type 2', current: 'AC' };
  }
}

/**
 * Queries Google Places API (New) via server-side proxy for live EV charging stations.
 * Per Google Maps Platform Terms of Service, Places responses are returned ephemerally
 * to the client for live map/list display and are NOT stored in our database.
 */
export async function searchGooglePlacesEvStations(params: {
  lat: number;
  lng: number;
  radiusMeters?: number;
}): Promise<{ stations: EphemeralPlaceStation[]; error?: string; quotaExceeded?: boolean }> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return { stations: [], error: 'Google Maps API key not configured for server-side Places enrichment.' };
  }

  const radius = Math.min(Math.max(params.radiusMeters ?? 15000, 1000), 50000);
  const url = 'https://places.googleapis.com/v1/places:searchNearby';

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.evChargeOptions,places.regularOpeningHours,places.nationalPhoneNumber,places.websiteUri',
      },
      body: JSON.stringify({
        includedTypes: ['electric_vehicle_charging_station'],
        maxResultCount: 15,
        locationRestriction: {
          circle: {
            center: { latitude: params.lat, longitude: params.lng },
            radius,
          },
        },
        languageCode: 'en',
        regionCode: 'IN',
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      const quotaExceeded = res.status === 429 || errText.includes('RESOURCE_EXHAUSTED');
      return {
        stations: [],
        error: `Places API returned ${res.status}: ${errText.slice(0, 180)}`,
        quotaExceeded,
      };
    }

    const payload = (await res.json()) as {
      places?: Array<{
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
        nationalPhoneNumber?: string;
        websiteUri?: string;
        regularOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
        evChargeOptions?: {
          connectorCount?: number;
          connectorAggregation?: Array<{
            type?: string;
            maxChargeRateKw?: number;
            count?: number;
            availableCount?: number;
            outOfServiceCount?: number;
            availabilityLastUpdateTime?: string;
          }>;
        };
      }>;
    };

    const now = new Date().toISOString();
    const places = payload.places ?? [];

    const stations: EphemeralPlaceStation[] = places
      .filter((p) => p.location && typeof p.location.latitude === 'number')
      .map((p) => {
        const aggs = p.evChargeOptions?.connectorAggregation ?? [];
        const connectors = aggs.flatMap((agg, idx) => {
          const mapped = mapGoogleConnectorType(agg.type);
          const count = Math.min(agg.count ?? 1, 8);
          return Array.from({ length: count }).map((_, cIdx) => ({
            id: `gp-${p.id}-${idx}-${cIdx}`,
            evse_uid: `GP-${p.id.slice(-6)}-${idx + 1}-${cIdx + 1}`,
            connector_number: idx * 10 + cIdx + 1,
            connector_type: mapped.type,
            current_type: mapped.current,
            max_power_kw: agg.maxChargeRateKw ?? (mapped.current === 'DC' ? 50 : 7.4),
            status: 'unknown' as const,
            status_source: agg.availabilityLastUpdateTime
              ? 'Google Places EV info (live slot count unverified)'
              : 'Live telemetry not supplied by Google Places',
            last_updated_at: agg.availabilityLastUpdateTime ?? now,
          }));
        });

        return {
          id: `gp_${p.id}`,
          external_id: p.id,
          source: 'google_places',
          name: p.displayName?.text || 'EV Charging Station',
          operator_name: 'Google Places EV Discovery',
          address: p.formattedAddress || 'India',
          city: '',
          state: '',
          pincode: '',
          lat: p.location!.latitude,
          lng: p.location!.longitude,
          access_type: 'public',
          operating_hours: p.regularOpeningHours?.weekdayDescriptions?.[0] || 'Hours via Google Maps',
          amenities: [],
          pricing_text: '',
          pricing_verified: false,
          pricing_per_kwh_inr: null,
          contact_phone: p.nationalPhoneNumber || '',
          operator_booking_url: p.websiteUri || '',
          supports_voltpath_booking: false,
          availability_mode: 'unavailable',
          verification_status: 'verified',
          last_synced_at: now,
          attribution: 'Google Maps',
          connectors:
            connectors.length > 0
              ? connectors
              : [
                  {
                    id: `gp-${p.id}-default`,
                    evse_uid: `GP-${p.id.slice(-6)}-1`,
                    connector_number: 1,
                    connector_type: 'Type 2',
                    current_type: 'AC',
                    max_power_kw: 7.4,
                    status: 'unknown',
                    status_source: 'Connector specs not supplied by Google Places',
                    last_updated_at: now,
                  },
                ],
        };
      });

    return { stations };
  } catch (err) {
    return {
      stations: [],
      error: err instanceof Error ? err.message : 'Failed to query Google Places API',
    };
  }
}

function mapOcmConnectorType(title: string | undefined): { type: string; current: 'AC' | 'DC' } {
  const t = (title || '').toLowerCase();
  if (t.includes('ccs') || t.includes('combo 2')) return { type: 'CCS2', current: 'DC' };
  if (t.includes('chademo')) return { type: 'CHAdeMO', current: 'DC' };
  if (t.includes('gb/t') || t.includes('gbt')) return { type: 'GB/T', current: 'DC' };
  if (t.includes('bharat dc')) return { type: 'Bharat DC-001', current: 'DC' };
  if (t.includes('bharat ac')) return { type: 'Bharat AC-001', current: 'AC' };
  if (t.includes('type 2')) return { type: 'Type 2', current: 'AC' };
  return { type: '16A Socket', current: 'AC' };
}

/**
 * Performs a real sync from Open Charge Map API v3 for India when OPEN_CHARGE_MAP_API_KEY is configured.
 * Records actual job telemetry in import_jobs and data_sources.
 */
export async function syncOpenChargeMapIndia(triggeredByUserId: string | null) {
  const startedAt = new Date().toISOString();
  const jobId = `job-${crypto.randomUUID()}`;
  const ocmKey = process.env.OPEN_CHARGE_MAP_API_KEY;

  if (!ocmKey) {
    const finishedAt = new Date().toISOString();
    const errorMsg = 'OPEN_CHARGE_MAP_API_KEY is not configured in server environment variables.';
    db.prepare(
      `UPDATE data_sources SET status = 'unconfigured', last_attempted_at = ?, last_error = ? WHERE provider_key = 'open_charge_map'`
    ).run(finishedAt, errorMsg);

    db.prepare(
      `INSERT INTO import_jobs (id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at)
       VALUES (?, 'open_charge_map', ?, 'failed', 0, 0, 0, ?, ?, ?)`
    ).run(jobId, triggeredByUserId, errorMsg, startedAt, finishedAt);

    return { ok: false, jobId, error: errorMsg, upserted: 0 };
  }

  try {
    const url = new URL('https://api.openchargemap.io/v3/poi/');
    url.searchParams.set('output', 'json');
    url.searchParams.set('countrycode', 'IN');
    url.searchParams.set('maxresults', '100');
    url.searchParams.set('compact', 'false');
    url.searchParams.set('verbose', 'true');
    url.searchParams.set('key', ocmKey);

    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': 'VoltPath-India/1.0' },
    });

    if (!res.ok) {
      throw new Error(`Open Charge Map API responded with HTTP ${res.status}`);
    }

    const items = (await res.json()) as Array<{
      ID: number;
      AddressInfo?: {
        Title?: string;
        AddressLine1?: string;
        Town?: string;
        StateOrProvince?: string;
        Postcode?: string;
        Latitude?: number;
        Longitude?: number;
        ContactTelephone1?: string;
      };
      OperatorInfo?: { Title?: string; WebsiteURL?: string };
      UsageType?: { Title?: string };
      Connections?: Array<{
        ID: number;
        ConnectionType?: { Title?: string };
        CurrentType?: { Title?: string };
        PowerKW?: number;
      }>;
      DateLastVerified?: string;
    }>;

    let upserted = 0;
    let failed = 0;
    const now = new Date().toISOString();

    const upsertStation = db.prepare(`
      INSERT INTO stations (
        id, external_id, source, name, operator_id, operator_name, address, city, state, pincode,
        lat, lng, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
        pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
        availability_mode, verification_status, is_active, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, 'open_charge_map', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'Check operator', '[]', '', 0, NULL, ?, ?, 0, 'unavailable', ?, 1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        operator_name = excluded.operator_name,
        address = excluded.address,
        city = excluded.city,
        state = excluded.state,
        pincode = excluded.pincode,
        lat = excluded.lat,
        lng = excluded.lng,
        last_synced_at = excluded.last_synced_at,
        updated_at = excluded.updated_at
    `);

    const deleteOldConnectors = db.prepare(`DELETE FROM evse_connectors WHERE station_id = ?`);
    const insertConnector = db.prepare(`
      INSERT INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', 'Open Charge Map static record (no live telemetry)', ?)
    `);

    for (const item of items) {
      const addr = item.AddressInfo;
      if (!addr || typeof addr.Latitude !== 'number' || typeof addr.Longitude !== 'number') {
        failed++;
        continue;
      }

      const stId = `stn-ocm-${item.ID}`;
      const accessRaw = (item.UsageType?.Title || '').toLowerCase();
      const accessType = accessRaw.includes('private')
        ? 'private'
        : accessRaw.includes('restricted')
        ? 'semi_public'
        : 'public';

      upsertStation.run(
        stId,
        `OCM-${item.ID}`,
        addr.Title || `Charging Station #${item.ID}`,
        item.OperatorInfo?.Title || 'Independent Operator',
        addr.AddressLine1 || addr.Town || 'India',
        addr.Town || 'Unknown City',
        addr.StateOrProvince || 'India',
        addr.Postcode || '',
        addr.Latitude,
        addr.Longitude,
        accessType,
        addr.ContactTelephone1 || '',
        item.OperatorInfo?.WebsiteURL || '',
        item.DateLastVerified ? 'verified' : 'unverified',
        now,
        now,
        now
      );

      deleteOldConnectors.run(stId);
      const conns = item.Connections ?? [];
      conns.forEach((c, idx) => {
        const mapped = mapOcmConnectorType(c.ConnectionType?.Title);
        insertConnector.run(
          `con-ocm-${item.ID}-${c.ID || idx}`,
          stId,
          `OCM-${item.ID}-${idx + 1}`,
          idx + 1,
          mapped.type,
          c.CurrentType?.Title?.includes('DC') ? 'DC' : mapped.current,
          c.PowerKW || (mapped.current === 'DC' ? 50 : 7.4),
          now
        );
      });

      upserted++;
    }

    const finishedAt = new Date().toISOString();
    const totalOcm = (db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source='open_charge_map'`).get() as { c: number }).c;

    db.prepare(
      `UPDATE data_sources SET status = 'connected', last_attempted_at = ?, last_succeeded_at = ?, last_error = '', records_count = ?, freshness_note = 'Synced from Open Charge Map v3 API' WHERE provider_key = 'open_charge_map'`
    ).run(finishedAt, finishedAt, totalOcm);

    db.prepare(
      `INSERT INTO import_jobs (id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at)
       VALUES (?, 'open_charge_map', ?, ?, ?, ?, ?, '', ?, ?)`
    ).run(jobId, triggeredByUserId, failed > 0 ? 'partial' : 'succeeded', items.length, upserted, failed, startedAt, finishedAt);

    return { ok: true, jobId, upserted, failed };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const errorMsg = err instanceof Error ? err.message : 'Open Charge Map sync error';
    db.prepare(
      `UPDATE data_sources SET status = 'error', last_attempted_at = ?, last_error = ? WHERE provider_key = 'open_charge_map'`
    ).run(finishedAt, errorMsg);

    db.prepare(
      `INSERT INTO import_jobs (id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at)
       VALUES (?, 'open_charge_map', ?, 'failed', 0, 0, 0, ?, ?, ?)`
    ).run(jobId, triggeredByUserId, errorMsg, startedAt, finishedAt);

    return { ok: false, jobId, error: errorMsg, upserted: 0 };
  }
}
