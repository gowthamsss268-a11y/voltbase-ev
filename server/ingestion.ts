import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, haversineKm, rebuildDistrictBoundaries } from './db.ts';
import {
  normalizeCityName,
  normalizeIndianRegion,
  validateIndiaCoordinate,
} from './india-geography.ts';

const DATA_CACHE_DIR = path.resolve(process.cwd(), '.data_cache');

const BEE_BASE_URL =
  'https://raw.githubusercontent.com/shrinivas-sn/ev-charging-stations-api/main/backend/data';
const ODBL_URL =
  'https://raw.githubusercontent.com/reclaimchennai/india-ev-charging-dataset/main/data/charging_stations.json';

interface BeeGun {
  standard: string;
  kw: number | null;
}

interface BeeCharger {
  type_raw?: string;
  standards?: string[];
  lev_variant?: string | null;
  charger_kw?: number | null;
  connectors_per_charger?: number;
  guns?: BeeGun[];
  count?: number;
}

interface BeeStationRecord {
  id: string;
  operator: string;
  ownership?: string;
  state: string;
  state_code?: string;
  district?: string;
  city?: string;
  address?: string;
  latitude: number;
  longitude: number;
  location_quality?: string;
  mixed_admin?: boolean;
  chargers?: BeeCharger[];
  total_chargers?: number;
  total_connectors?: number;
  max_power_kw?: number | null;
  standards?: string[];
  currents?: string[];
  vehicle_classes?: string[];
  source?: { page_first?: number; page_last?: number; row_count?: number };
}

interface BeeRejectRecord {
  page?: number;
  row?: number;
  reason?: string;
  cells?: string[];
}

function mapStandardName(rawStd: string): { type: string; current: 'AC' | 'DC' } {
  const s = (rawStd || '').toUpperCase().trim();
  if (s.includes('CCS2') || s.includes('CCS-II') || s.includes('CCS_2') || s === 'CCS') {
    return { type: 'CCS2', current: 'DC' };
  }
  if (s.includes('CHADEMO')) {
    return { type: 'CHAdeMO', current: 'DC' };
  }
  if (s.includes('TYPE2') || s.includes('TYPE-II') || s.includes('TYPE 2')) {
    return { type: 'Type 2', current: 'AC' };
  }
  if (s.includes('BHARAT_DC') || s.includes('BHARAT DC')) {
    return { type: 'Bharat DC-001', current: 'DC' };
  }
  if (s.includes('BHARAT_AC') || s.includes('BHARAT AC')) {
    return { type: 'Bharat AC-001', current: 'AC' };
  }
  if (s.includes('LEV_DC') || s.includes('LEV DC')) {
    return { type: 'LEV DC', current: 'DC' };
  }
  if (s.includes('LEV_AC') || s.includes('LEV AC')) {
    return { type: 'LEV AC', current: 'AC' };
  }
  if (s.includes('GB/T') || s.includes('GBT')) {
    return { type: 'GB/T', current: 'DC' };
  }
  if (s.includes('16A') || s.includes('15A') || s.includes('3-PIN') || s.includes('SOCKET')) {
    return { type: '16A Socket', current: 'AC' };
  }
  return { type: rawStd || 'Type 2', current: s.includes('DC') ? 'DC' : 'AC' };
}

function extractIndianPincode(text?: string | null): string {
  if (!text) return '';
  const match = text.match(/\b([1-8][0-9]{5})\b/);
  return match ? match[1] : '';
}

function makeOperatorId(operatorName: string): string {
  const slug = operatorName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const hash = crypto.createHash('md5').update(operatorName.toLowerCase()).digest('hex').slice(0, 6);
  return `op-${slug || 'cpo'}-${hash}`;
}

function makeOperatorCode(operatorName: string): string {
  const clean = operatorName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 10);
  const hash = crypto.createHash('md5').update(operatorName).digest('hex').slice(0, 4).toUpperCase();
  return `${clean || 'CPO'}_${hash}`;
}

async function fetchJsonWithCache<T>(url: string, cacheFilename: string, forceRefresh = false): Promise<T> {
  if (!fs.existsSync(DATA_CACHE_DIR)) {
    fs.mkdirSync(DATA_CACHE_DIR, { recursive: true });
  }
  const cachePath = path.join(DATA_CACHE_DIR, cacheFilename);
  if (!forceRefresh && fs.existsSync(cachePath)) {
    const raw = fs.readFileSync(cachePath, 'utf-8');
    return JSON.parse(raw) as T;
  }
  const res = await fetch(url, {
    headers: { 'User-Agent': 'VoltPath-India-Ingestion/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const text = await res.text();
  fs.writeFileSync(cachePath, text, 'utf-8');
  return JSON.parse(text) as T;
}

/**
 * Fast spatial grid-hash duplicate detector (< 80 meters between different stations).
 * Flags candidates in duplicate_candidates without ever merging or deleting stations.
 */
export function detectDuplicateCandidates(maxPairs = 250): number {
  const rows = db
    .prepare(
      `SELECT id, name, operator_name, lat, lng
       FROM stations
       WHERE is_active = 1 AND location_quality = 'ok'`
    )
    .all() as Array<{ id: string; name: string; operator_name: string; lat: number; lng: number }>;

  // Cell size ~ 1/1000 degree (~111m)
  const SCALE = 1000;
  const buckets = new Map<string, typeof rows>();
  for (const r of rows) {
    const cx = Math.floor(r.lat * SCALE);
    const cy = Math.floor(r.lng * SCALE);
    const key = `${cx}:${cy}`;
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }

  const existingPairs = new Set(
    (
      db
        .prepare(`SELECT station_a_id, station_b_id FROM duplicate_candidates`)
        .all() as Array<{ station_a_id: string; station_b_id: string }>
    ).map((p) => (p.station_a_id < p.station_b_id ? `${p.station_a_id}::${p.station_b_id}` : `${p.station_b_id}::${p.station_a_id}`))
  );

  const insertDup = db.prepare(`
    INSERT INTO duplicate_candidates (
      id, station_a_id, station_b_id, distance_meters, match_reason, status, created_at
    ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `);

  let inserted = 0;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      if (inserted >= maxPairs) break;
      const cx = Math.floor(r.lat * SCALE);
      const cy = Math.floor(r.lng * SCALE);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const peers = buckets.get(`${cx + dx}:${cy + dy}`);
          if (!peers) continue;
          for (const p of peers) {
            if (p.id <= r.id) continue;
            const pairKey = `${r.id}::${p.id}`;
            if (existingPairs.has(pairKey)) continue;
            const distKm = haversineKm(r.lat, r.lng, p.lat, p.lng);
            if (distKm < 0.08) {
              existingPairs.add(pairKey);
              const meters = Math.round(distKm * 1000);
              const reason =
                r.operator_name.toLowerCase() === p.operator_name.toLowerCase()
                  ? `Same operator (${r.operator_name}) within ${meters}m`
                  : `Different operators within ${meters}m`;
              insertDup.run(`dup-${crypto.randomUUID().slice(0, 12)}`, r.id, p.id, meters, reason, now);
              inserted++;
              if (inserted >= maxPairs) break;
            }
          }
          if (inserted >= maxPairs) break;
        }
        if (inserted >= maxPairs) break;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return inserted;
}

/**
 * Ingests the complete Bureau of Energy Efficiency (BEE) dataset ("EV Public Charging Stations Data till 26th October 2025").
 * Preserves existing valid canonical stations; validates coordinates; quarantines rejects; flags suspect records.
 */
export async function importBeeNationalDataset(
  triggeredByUserId: string | null,
  options: { forceRefresh?: boolean } = {}
) {
  const startedAt = new Date().toISOString();
  const jobId = `job-bee-${crypto.randomUUID().slice(0, 10)}`;

  try {
    const [stationsRaw, rejectsRaw, sourceMeta] = await Promise.all([
      fetchJsonWithCache<BeeStationRecord[]>(
        `${BEE_BASE_URL}/stations.json`,
        'bee_oct2025_stations.json',
        Boolean(options.forceRefresh)
      ),
      fetchJsonWithCache<BeeRejectRecord[]>(
        `${BEE_BASE_URL}/rejects.json`,
        'bee_oct2025_rejects.json',
        Boolean(options.forceRefresh)
      ),
      fetchJsonWithCache<{ url?: string; title?: string; sha256?: string }>(
        `${BEE_BASE_URL}/source.json`,
        'bee_oct2025_source.json',
        Boolean(options.forceRefresh)
      ),
    ]);

    const now = new Date().toISOString();
    const sourceUpdateDate = '2025-10-26';
    const sourceUrl = sourceMeta.url || 'http://beeindia.gov.in/WriteReadData/RTF1984/EV_PCS_Data_29277.pdf';

    // Remove legacy static bootstrap placeholder third-party rows if present (never delete canonical hubs or bookings)
    const legacyPlaceholders = [
      'stn-blr-bescom-mg',
      'stn-mum-lowerparel',
      'stn-del-cp',
      'stn-chn-zeon',
      'stn-jpr-mi',
      'stn-chd-17',
    ];
    for (const legacyId of legacyPlaceholders) {
      const hasBookings = (
        db.prepare(`SELECT COUNT(*) as c FROM bookings WHERE station_id = ?`).get(legacyId) as { c: number }
      ).c;
      if (hasBookings === 0) {
        db.prepare(`DELETE FROM stations WHERE id = ?`).run(legacyId);
      }
    }

    const upsertOperator = db.prepare(`
      INSERT INTO operators (id, name, code, ownership, website, support_phone, ocpi_supported, created_at)
      VALUES (?, ?, ?, ?, '', '', 0, ?)
      ON CONFLICT(name) DO UPDATE SET
        ownership = CASE WHEN excluded.ownership != '' THEN excluded.ownership ELSE operators.ownership END
    `);

    const getOperatorId = db.prepare(`SELECT id FROM operators WHERE name = ?`);

    const upsertStation = db.prepare(`
      INSERT INTO stations (
        id, external_id, source, name, operator_id, operator_name, address, city, district, state, state_code, pincode,
        lat, lng, ownership, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
        pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
        availability_mode, verification_status, location_quality, vehicle_classes_json,
        max_power_kw_cached, connector_types_cached, has_ac, has_dc, is_active,
        source_updated_at, import_date, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, 'bee_ev_yatra', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', '', '[]', '', 0, NULL, '', '', 0, 'unavailable', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        external_id = excluded.external_id,
        name = excluded.name,
        operator_id = excluded.operator_id,
        operator_name = excluded.operator_name,
        address = excluded.address,
        city = excluded.city,
        district = excluded.district,
        state = excluded.state,
        state_code = excluded.state_code,
        pincode = CASE WHEN excluded.pincode != '' THEN excluded.pincode ELSE stations.pincode END,
        lat = excluded.lat,
        lng = excluded.lng,
        ownership = excluded.ownership,
        location_quality = excluded.location_quality,
        verification_status = excluded.verification_status,
        vehicle_classes_json = excluded.vehicle_classes_json,
        max_power_kw_cached = excluded.max_power_kw_cached,
        connector_types_cached = excluded.connector_types_cached,
        has_ac = excluded.has_ac,
        has_dc = excluded.has_dc,
        source_updated_at = excluded.source_updated_at,
        import_date = excluded.import_date,
        last_synced_at = excluded.last_synced_at,
        updated_at = excluded.updated_at
    `);

    const deleteConnectors = db.prepare(`DELETE FROM evse_connectors WHERE station_id = ?`);
    const insertConnector = db.prepare(`
      INSERT INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', 'BEE Oct 2025 directory (live telemetry not provided by source)', ?)
    `);

    const upsertSourceMeta = db.prepare(`
      INSERT INTO station_sources (
        id, station_id, source_key, source_record_id, source_url, source_update_date, import_date, raw_metadata_json
      ) VALUES (?, ?, 'bee_ev_yatra', ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        source_update_date = excluded.source_update_date,
        import_date = excluded.import_date,
        raw_metadata_json = excluded.raw_metadata_json
    `);

    const insertQuarantine = db.prepare(`
      INSERT OR IGNORE INTO import_quarantine (
        id, source_key, job_id, raw_name, raw_state, raw_city, raw_lat, raw_lng, reason, raw_payload_json, status, resolution_note, created_at, updated_at
      ) VALUES (?, 'bee_ev_yatra', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)
    `);

    const operatorIdCache = new Map<string, string>();
    let upserted = 0;
    let validCoordsCount = 0;
    let suspectCoordsCount = 0;
    let failedCount = 0;

    db.exec('BEGIN');
    try {
      for (const r of stationsRaw) {
        const opName = (r.operator || 'Public Charging Operator').trim();
        let opId = operatorIdCache.get(opName);
        if (!opId) {
          upsertOperator.run(makeOperatorId(opName), opName, makeOperatorCode(opName), r.ownership || '', now);
          const rowOp = getOperatorId.get(opName) as { id: string } | undefined;
          opId = rowOp?.id || makeOperatorId(opName);
          operatorIdCache.set(opName, opId);
        }

        const coordCheck = validateIndiaCoordinate(r.latitude, r.longitude, r.location_quality);
        if (coordCheck.quality === 'invalid') {
          failedCount++;
          insertQuarantine.run(
            `quar-bee-${r.id}`,
            jobId,
            opName,
            r.state || '',
            r.city || '',
            String(r.latitude ?? ''),
            String(r.longitude ?? ''),
            coordCheck.reason || 'Invalid coordinates',
            JSON.stringify(r),
            now,
            now
          );
          continue;
        }

        if (coordCheck.quality === 'suspect') {
          suspectCoordsCount++;
          insertQuarantine.run(
            `quar-bee-${r.id}`,
            jobId,
            `${opName} — ${r.city || r.district || r.address || r.id}`,
            r.state || '',
            r.city || '',
            String(r.latitude ?? ''),
            String(r.longitude ?? ''),
            coordCheck.reason || 'Suspect coordinates excluded from map display',
            JSON.stringify({ id: r.id, operator: opName, state: r.state, district: r.district, city: r.city, address: r.address, lat: r.latitude, lng: r.longitude }),
            now,
            now
          );
        } else {
          validCoordsCount++;
        }

        const region = normalizeIndianRegion(r.state, r.state_code);
        const stateName = region?.name || (r.state || '').trim();
        const stateCode = region?.code || (r.state_code || '').trim();
        const cityName = normalizeCityName(r.city) || (r.district || '').trim() || stateName;
        const districtName = (r.district || '').trim();
        const address = (r.address || `${cityName}, ${stateName}`).trim();
        const pincode = extractIndianPincode(address);
        const stationName = `${opName} — ${cityName !== stateName ? cityName : districtName || 'Charging Hub'}${
          r.address ? ` (${r.address.split(',')[0].trim().slice(0, 38)})` : ''
        }`;

        // Build per-gun connectors preserving exact ratings from BEE source
        const connectorsToInsert: Array<{
          type: string;
          current: 'AC' | 'DC';
          kw: number;
        }> = [];

        for (const ch of r.chargers ?? []) {
          const chargerUnits = Math.min(Math.max(ch.count ?? 1, 1), 12); // cap dense mega-depots at 12 DB connector rows while preserving summary
          const guns = ch.guns && ch.guns.length > 0
            ? ch.guns
            : (ch.standards ?? []).map((st) => ({ standard: st, kw: ch.charger_kw ?? 0 }));

          for (let u = 0; u < chargerUnits; u++) {
            for (const gun of guns) {
              const mapped = mapStandardName(gun.standard);
              const kw = typeof gun.kw === 'number' && Number.isFinite(gun.kw) ? gun.kw : ch.charger_kw ?? 0;
              connectorsToInsert.push({ type: mapped.type, current: mapped.current, kw });
              if (connectorsToInsert.length >= 24) break;
            }
            if (connectorsToInsert.length >= 24) break;
          }
          if (connectorsToInsert.length >= 24) break;
        }

        const maxKw =
          typeof r.max_power_kw === 'number' && Number.isFinite(r.max_power_kw)
            ? r.max_power_kw
            : connectorsToInsert.length > 0
            ? Math.max(...connectorsToInsert.map((c) => c.kw))
            : 0;
        const hasAc =
          (r.currents ?? []).includes('AC') || connectorsToInsert.some((c) => c.current === 'AC') ? 1 : 0;
        const hasDc =
          (r.currents ?? []).includes('DC') || connectorsToInsert.some((c) => c.current === 'DC') ? 1 : 0;
        const connectorTypesStr = Array.from(
          new Set(
            connectorsToInsert.length > 0
              ? connectorsToInsert.map((c) => c.type)
              : (r.standards ?? []).map((s) => mapStandardName(s).type)
          )
        ).join(',');

        const stId = r.id; // Preserve exact BEE deterministic ID (evs_xxxxxxxxxx)
        const verification = coordCheck.quality === 'ok' ? 'verified' : 'unverified';

        upsertStation.run(
          stId,
          r.id,
          stationName,
          opId,
          opName,
          address,
          cityName,
          districtName,
          stateName,
          stateCode,
          pincode,
          r.latitude,
          r.longitude,
          r.ownership || '',
          verification,
          coordCheck.quality,
          JSON.stringify(r.vehicle_classes ?? []),
          maxKw,
          connectorTypesStr,
          hasAc,
          hasDc,
          1,
          sourceUpdateDate,
          now,
          now,
          now,
          now
        );

        deleteConnectors.run(stId);
        connectorsToInsert.forEach((c, idx) => {
          insertConnector.run(
            `${stId}-c${idx + 1}`,
            stId,
            `${r.id}-G${idx + 1}`,
            idx + 1,
            c.type,
            c.current,
            c.kw,
            now
          );
        });

        upsertSourceMeta.run(
          `src-bee-${stId}`,
          stId,
          r.id,
          sourceUrl,
          sourceUpdateDate,
          now,
          JSON.stringify({
            total_chargers: r.total_chargers ?? 0,
            total_connectors: r.total_connectors ?? 0,
            mixed_admin: Boolean(r.mixed_admin),
            source_pages: r.source,
          })
        );

        upserted++;
      }

      // Record rejected source rows (e.g., BAD_COORDINATE Excel overflow row) in quarantine
      for (const rej of rejectsRaw) {
        failedCount++;
        const cells = rej.cells ?? [];
        insertQuarantine.run(
          `quar-bee-rej-${rej.page ?? 0}-${rej.row ?? 0}`,
          jobId,
          `${cells[0] || 'Unknown Operator'} — ${cells[5] || 'Rejected Source Row'}`,
          cells[2] || '',
          cells[4] || '',
          cells[6] || '',
          cells[7] || '',
          rej.reason || 'BAD_COORDINATE',
          JSON.stringify(rej),
          now,
          now
        );
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    rebuildDistrictBoundaries();
    const dupesAdded = detectDuplicateCandidates(300);

    const finishedAt = new Date().toISOString();
    const totalBee = (
      db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source = 'bee_ev_yatra'`).get() as { c: number }
    ).c;

    db.prepare(
      `UPDATE data_sources
       SET status = 'connected',
           last_attempted_at = ?,
           last_succeeded_at = ?,
           last_error = '',
           records_count = ?,
           freshness_note = ?
       WHERE provider_key = 'bee_ev_yatra'`
    ).run(
      finishedAt,
      finishedAt,
      totalBee,
      `BEE EV PCS Data till 26 Oct 2025 (${validCoordsCount} valid map sites, ${suspectCoordsCount} suspect flagged)`
    );

    const summary = `Imported ${upserted} BEE stations (${validCoordsCount} map-valid, ${suspectCoordsCount} suspect-flagged), ${rejectsRaw.length} rejected row(s) quarantined, ${dupesAdded} proximity duplicate candidate(s) logged.`;

    db.prepare(
      `INSERT INTO import_jobs (
         id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at
       ) VALUES (?, 'bee_ev_yatra', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      jobId,
      triggeredByUserId,
      failedCount > 0 ? 'partial' : 'succeeded',
      stationsRaw.length + rejectsRaw.length,
      upserted,
      failedCount,
      summary,
      startedAt,
      finishedAt
    );

    return {
      ok: true,
      jobId,
      fetched: stationsRaw.length + rejectsRaw.length,
      upserted,
      validCoords: validCoordsCount,
      suspectCoords: suspectCoordsCount,
      failed: failedCount,
      dupesAdded,
      summary,
    };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const msg = err instanceof Error ? err.message : 'Failed to import BEE national dataset';
    db.prepare(
      `UPDATE data_sources SET status = 'error', last_attempted_at = ?, last_error = ? WHERE provider_key = 'bee_ev_yatra'`
    ).run(finishedAt, msg);
    db.prepare(
      `INSERT INTO import_jobs (
         id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at
       ) VALUES (?, 'bee_ev_yatra', ?, 'failed', 0, 0, 0, ?, ?, ?)`
    ).run(jobId, triggeredByUserId, msg, startedAt, finishedAt);
    return { ok: false, jobId, error: msg, upserted: 0, failed: 0 };
  }
}

/**
 * Supplementary ODbL 1.0 community merged dataset (reclaimchennai/india-ev-charging-dataset)
 * Adds non-duplicate supplementary locations while never overwriting canonical/BEE records.
 */
export async function importOdblSupplementDataset(triggeredByUserId: string | null) {
  const startedAt = new Date().toISOString();
  const jobId = `job-odbl-${crypto.randomUUID().slice(0, 10)}`;

  try {
    const records = await fetchJsonWithCache<
      Array<{
        name?: string;
        operator?: string;
        address?: string;
        city?: string;
        district?: string;
        state?: string;
        postcode?: string | null;
        lat?: number;
        lng?: number;
        connectors?: Array<{ type?: string; power_kw?: number | null; count?: number | null; current?: string | null }>;
        max_power_kw?: number | null;
        pricing?: string | null;
        phone?: string | null;
        url?: string | null;
        sources?: string[];
        last_updated?: string;
      }>
    >(ODBL_URL, 'odbl_india_stations.json', false);

    // Build quick coordinate grid of existing valid stations so we don't duplicate existing sites within ~120m
    const existingCoords = db
      .prepare(`SELECT ROUND(lat * 800) || ':' || ROUND(lng * 800) as cell FROM stations WHERE is_active = 1`)
      .all() as Array<{ cell: string }>;
    const occupiedCells = new Set(existingCoords.map((c) => c.cell));

    const now = new Date().toISOString();
    const insertStation = db.prepare(`
      INSERT OR IGNORE INTO stations (
        id, external_id, source, name, operator_id, operator_name, address, city, district, state, state_code, pincode,
        lat, lng, ownership, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
        pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
        availability_mode, verification_status, location_quality, vehicle_classes_json,
        max_power_kw_cached, connector_types_cached, has_ac, has_dc, is_active,
        source_updated_at, import_date, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, 'india_ev_odbl', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'public', '', '[]', ?, 0, NULL, ?, ?, 0, 'unavailable', 'verified', 'ok', '["car"]', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `);

    const insertConnector = db.prepare(`
      INSERT OR IGNORE INTO evse_connectors (
        id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
        status, status_source, last_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', 'ODbL 1.0 multi-source directory (no live telemetry)', ?)
    `);

    const insertSourceMeta = db.prepare(`
      INSERT OR IGNORE INTO station_sources (
        id, station_id, source_key, source_record_id, source_url, source_update_date, import_date, raw_metadata_json
      ) VALUES (?, ?, 'india_ev_odbl', ?, 'https://github.com/reclaimchennai/india-ev-charging-dataset', ?, ?, ?)
    `);

    const insertQuarantine = db.prepare(`
      INSERT OR IGNORE INTO import_quarantine (
        id, source_key, job_id, raw_name, raw_state, raw_city, raw_lat, raw_lng, reason, raw_payload_json, status, resolution_note, created_at, updated_at
      ) VALUES (?, 'india_ev_odbl', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)
    `);

    let upserted = 0;
    let skippedExisting = 0;
    let failed = 0;

    db.exec('BEGIN');
    try {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        const coord = validateIndiaCoordinate(r.lat, r.lng);
        if (!coord.validForMap || !r.name?.trim()) {
          failed++;
          insertQuarantine.run(
            `quar-odbl-${i}-${crypto.createHash('md5').update(String(r.name || i)).digest('hex').slice(0, 6)}`,
            jobId,
            r.name || '',
            r.state || '',
            r.city || '',
            String(r.lat ?? ''),
            String(r.lng ?? ''),
            coord.reason || 'Missing station name or invalid coordinates',
            JSON.stringify(r),
            now,
            now
          );
          continue;
        }

        const lat = Number(r.lat);
        const lng = Number(r.lng);
        const cell = `${Math.round(lat * 800)}:${Math.round(lng * 800)}`;
        if (occupiedCells.has(cell)) {
          skippedExisting++;
          continue;
        }
        occupiedCells.add(cell);

        const region = normalizeIndianRegion(r.state);
        const stateName = region?.name || (r.state || 'India').trim();
        const stateCode = region?.code || '';
        const cityName = normalizeCityName(r.city) || (r.district || '').trim() || stateName;
        const extKey = `${r.name}-${lat.toFixed(5)}-${lng.toFixed(5)}`;
        const stId = `stn-odbl-${crypto.createHash('md5').update(extKey).digest('hex').slice(0, 10)}`;
        const conns = (r.connectors ?? []).slice(0, 8).map((c) => {
          const mapped = mapStandardName(c.type || 'Type 2');
          return {
            type: mapped.type,
            current: c.current === 'AC' || c.current === 'DC' ? (c.current as 'AC' | 'DC') : mapped.current,
            kw: typeof c.power_kw === 'number' && Number.isFinite(c.power_kw) ? c.power_kw : 0,
          };
        });
        const maxKw =
          typeof r.max_power_kw === 'number' && Number.isFinite(r.max_power_kw)
            ? r.max_power_kw
            : conns.length > 0
            ? Math.max(...conns.map((c) => c.kw))
            : 0;
        const hasAc = conns.some((c) => c.current === 'AC') ? 1 : 0;
        const hasDc = conns.some((c) => c.current === 'DC') ? 1 : 0;
        const typesStr = Array.from(new Set(conns.map((c) => c.type))).join(',');

        insertStation.run(
          stId,
          stId.toUpperCase(),
          r.name.trim(),
          (r.operator || 'Independent Operator').trim(),
          (r.address || `${cityName}, ${stateName}`).trim(),
          cityName,
          (r.district || '').trim(),
          stateName,
          stateCode,
          r.postcode || extractIndianPincode(r.address) || '',
          lat,
          lng,
          r.pricing || '',
          r.phone || '',
          r.url || '',
          maxKw,
          typesStr,
          hasAc,
          hasDc,
          r.last_updated || '',
          now,
          now,
          now,
          now
        );

        conns.forEach((c, idx) => {
          insertConnector.run(
            `${stId}-c${idx + 1}`,
            stId,
            `${stId.toUpperCase()}-${idx + 1}`,
            idx + 1,
            c.type,
            c.current,
            c.kw,
            now
          );
        });

        insertSourceMeta.run(
          `src-${stId}`,
          stId,
          stId,
          r.last_updated || '',
          now,
          JSON.stringify({ subSources: r.sources ?? [] })
        );

        upserted++;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    rebuildDistrictBoundaries();
    const dupesAdded = detectDuplicateCandidates(150);
    const finishedAt = new Date().toISOString();
    const totalOdbl = (
      db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source = 'india_ev_odbl'`).get() as { c: number }
    ).c;

    db.prepare(
      `UPDATE data_sources
       SET status = 'connected',
           last_attempted_at = ?,
           last_succeeded_at = ?,
           last_error = '',
           records_count = ?,
           freshness_note = ?
       WHERE provider_key = 'india_ev_odbl'`
    ).run(
      finishedAt,
      finishedAt,
      totalOdbl,
      `ODbL 1.0 supplement synced (${upserted} unique locations added, ${skippedExisting} already covered)`
    );

    const summary = `Added ${upserted} new supplementary ODbL locations (${skippedExisting} already represented, ${failed} quarantined, ${dupesAdded} duplicate candidates flagged).`;
    db.prepare(
      `INSERT INTO import_jobs (
         id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at
       ) VALUES (?, 'india_ev_odbl', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      jobId,
      triggeredByUserId,
      failed > 0 ? 'partial' : 'succeeded',
      records.length,
      upserted,
      failed,
      summary,
      startedAt,
      finishedAt
    );

    return { ok: true, jobId, fetched: records.length, upserted, skippedExisting, failed, dupesAdded, summary };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const msg = err instanceof Error ? err.message : 'Failed to import supplementary ODbL dataset';
    db.prepare(
      `UPDATE data_sources SET status = 'error', last_attempted_at = ?, last_error = ? WHERE provider_key = 'india_ev_odbl'`
    ).run(finishedAt, msg);
    db.prepare(
      `INSERT INTO import_jobs (
         id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at
       ) VALUES (?, 'india_ev_odbl', ?, 'failed', 0, 0, 0, ?, ?, ?)`
    ).run(jobId, triggeredByUserId, msg, startedAt, finishedAt);
    return { ok: false, jobId, error: msg, upserted: 0, failed: 0 };
  }
}

/**
 * Admin-controlled dataset import workflow:
 * 1. Validates coordinates against India bounds & copy-paste errors
 * 2. Normalizes state/UT & city names
 * 3. Quarantines failed/invalid rows for admin review
 * 4. Preserves existing valid stations
 * 5. Flags proximity duplicates without auto-merging
 */
export function importManualDatasetRecords(
  records: Array<Record<string, unknown>>,
  sourceKey: string,
  triggeredByUserId: string | null
) {
  const startedAt = new Date().toISOString();
  const jobId = `job-manual-${crypto.randomUUID().slice(0, 10)}`;
  const now = startedAt;

  const insertStation = db.prepare(`
    INSERT INTO stations (
      id, external_id, source, name, operator_id, operator_name, address, city, district, state, state_code, pincode,
      lat, lng, ownership, access_type, operating_hours, amenities_json, pricing_text, pricing_verified,
      pricing_per_kwh_inr, contact_phone, operator_booking_url, supports_voltpath_booking,
      availability_mode, verification_status, location_quality, vehicle_classes_json,
      max_power_kw_cached, connector_types_cached, has_ac, has_dc, is_active,
      source_updated_at, import_date, last_synced_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', ?, '[]', '', 0, NULL, '', '', 0, 'unavailable', 'verified', 'ok', '[]', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      address = excluded.address,
      city = excluded.city,
      district = excluded.district,
      state = excluded.state,
      state_code = excluded.state_code,
      lat = excluded.lat,
      lng = excluded.lng,
      last_synced_at = excluded.last_synced_at,
      updated_at = excluded.updated_at
  `);

  const insertConnector = db.prepare(`
    INSERT OR IGNORE INTO evse_connectors (
      id, station_id, evse_uid, connector_number, connector_type, current_type, max_power_kw,
      status, status_source, last_updated_at
    ) VALUES (?, ?, ?, 1, ?, ?, ?, 'unknown', 'Admin imported static record (no live telemetry)', ?)
  `);

  const insertQuarantine = db.prepare(`
    INSERT INTO import_quarantine (
      id, source_key, job_id, raw_name, raw_state, raw_city, raw_lat, raw_lng, reason, raw_payload_json, status, resolution_note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)
  `);

  let upserted = 0;
  let failed = 0;
  const errorsSample: string[] = [];

  db.exec('BEGIN');
  try {
    for (let idx = 0; idx < records.length; idx++) {
      const r = records[idx];
      const name = String(r.name || r.station_name || '').trim();
      const rawLat = r.lat ?? r.latitude;
      const rawLng = r.lng ?? r.longitude;
      const coordCheck = validateIndiaCoordinate(rawLat, rawLng);

      if (!name || !coordCheck.validForMap) {
        failed++;
        const reason = !name ? 'Missing station name' : coordCheck.reason || 'Invalid coordinates';
        if (errorsSample.length < 10) errorsSample.push(`Row ${idx + 1}: ${reason}`);
        insertQuarantine.run(
          `quar-${crypto.randomUUID().slice(0, 12)}`,
          sourceKey,
          jobId,
          name || '(unnamed)',
          String(r.state || ''),
          String(r.city || ''),
          String(rawLat ?? ''),
          String(rawLng ?? ''),
          reason,
          JSON.stringify(r),
          now,
          now
        );
        continue;
      }

      const lat = Number(rawLat);
      const lng = Number(rawLng);
      const region = normalizeIndianRegion(String(r.state || ''));
      const stateName = region?.name || String(r.state || 'India').trim();
      const stateCode = region?.code || '';
      const cityName = normalizeCityName(String(r.city || '')) || String(r.district || '').trim() || stateName;
      const districtName = String(r.district || '').trim();
      const address = String(r.address || `${cityName}, ${stateName}`).trim();
      const pincode = String(r.pincode || extractIndianPincode(address) || '').trim();
      const extId = String(r.external_id || r.id || `${stateCode || 'IN'}-${lat.toFixed(5)}-${lng.toFixed(5)}`);
      const stId = `stn-imp-${crypto.createHash('md5').update(extId).digest('hex').slice(0, 10)}`;
      const opName = String(r.operator_name || r.operator || 'Public Charging Operator').trim();
      const connType = String(r.connector_type || 'Type 2').trim();
      const mapped = mapStandardName(connType);
      const kw = Number(r.max_power_kw) || (mapped.current === 'DC' ? 50 : 7.4);

      insertStation.run(
        stId,
        extId,
        sourceKey,
        name,
        opName,
        address,
        cityName,
        districtName,
        stateName,
        stateCode,
        pincode,
        lat,
        lng,
        String(r.ownership || ''),
        String(r.operating_hours || ''),
        kw,
        mapped.type,
        mapped.current === 'AC' ? 1 : 0,
        mapped.current === 'DC' ? 1 : 0,
        String(r.source_updated_at || now.slice(0, 10)),
        now,
        now,
        now,
        now
      );

      insertConnector.run(
        `con-${stId}-1`,
        stId,
        `${extId}-1`,
        mapped.type,
        mapped.current,
        kw,
        now
      );

      upserted++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  rebuildDistrictBoundaries();
  const dupesAdded = detectDuplicateCandidates(100);
  const finishedAt = new Date().toISOString();
  const totalCount = (
    db.prepare(`SELECT COUNT(*) as c FROM stations WHERE source = ?`).get(sourceKey) as { c: number }
  ).c;

  db.prepare(
    `UPDATE data_sources SET status = 'connected', last_attempted_at = ?, last_succeeded_at = ?, last_error = '', records_count = ?, freshness_note = 'Updated via Admin dataset import' WHERE provider_key = ?`
  ).run(finishedAt, finishedAt, totalCount, sourceKey);

  const summary = `Imported ${upserted} valid records, quarantined ${failed} invalid rows, flagged ${dupesAdded} duplicate candidate(s).`;
  db.prepare(
    `INSERT INTO import_jobs (
       id, source_key, triggered_by_user_id, status, records_fetched, records_upserted, records_failed, error_summary, started_at, finished_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    jobId,
    sourceKey,
    triggeredByUserId,
    failed > 0 ? 'partial' : 'succeeded',
    records.length,
    upserted,
    failed,
    summary,
    startedAt,
    finishedAt
  );

  return { ok: true, jobId, fetched: records.length, upserted, failed, dupesAdded, errorsSample, summary };
}
