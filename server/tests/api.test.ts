import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const tempDbPath = path.join(os.tmpdir(), `voltpath-test-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);

// Set isolated test environment BEFORE importing server/db modules
process.env.VOLTPATH_DB_PATH = tempDbPath;
process.env.VOLTPATH_DISABLE_LISTEN = '1';
process.env.VOLTPATH_AUTH_RATE_LIMIT = '18';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_ANON_KEY = '';
process.env.SUPABASE_PUBLISHABLE_KEY = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.DATABASE_URL = '';

const { db, initializeDatabase } = await import('../db.ts');
initializeDatabase();
const { app } = await import('../../server.ts');

let server: Server;
let baseUrl = '';

function futureDateStr(daysAhead = 2): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  try {
    db.close();
  } catch {
    // ignore close errors
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${tempDbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
});

async function apiJson(
  urlPath: string,
  options: RequestInit & { token?: string; cookie?: string; skipCsrf?: boolean } = {}
) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!options.skipCsrf && !headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.cookie) {
    headers.set('Cookie', options.cookie);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  const setCookie = res.headers.get('set-cookie') || '';
  return { status: res.status, headers: res.headers, setCookie, json };
}

function extractCookiePair(setCookie: string): string {
  return setCookie.split(';')[0] || '';
}

test('Public health, config & 36 Indian States/UTs reference', async () => {
  const health = await apiJson('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');

  const states = await apiJson('/api/v1/states');
  assert.equal(states.status, 200);
  assert.equal(states.json.states.length, 36);

  const summary = await apiJson('/api/v1/public/network-summary');
  assert.equal(summary.status, 200);
  assert.ok(summary.json.bookableStations >= 10);
});

test('Authentication, HttpOnly session persistence across refresh, CSRF protection & logout', async () => {
  const badReg = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'A', email: 'bad', password: '123' }),
  });
  assert.equal(badReg.status, 422);

  const unauthMe = await apiJson('/api/v1/auth/me');
  assert.equal(unauthMe.status, 401);

  const email = `driver1_${Date.now()}@example.com`;
  const reg = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Arjun Test',
      email,
      phone: '+91 9876543210',
      password: 'Password@123',
    }),
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.json.token);
  assert.ok(reg.setCookie.includes('vp_session='));
  assert.ok(reg.setCookie.includes('HttpOnly'));

  const cookie = extractCookiePair(reg.setCookie);

  // Simulated browser reload / restart using ONLY the HttpOnly cookie
  const restored = await apiJson('/api/v1/auth/session', { cookie });
  assert.equal(restored.status, 200);
  assert.equal(restored.json.authenticated, true);
  assert.equal(restored.json.user.email, email);

  // CSRF check: cookie-authenticated mutation without X-Requested-With / Origin fails with 403
  const csrfBlocked = await apiJson('/api/v1/vehicles', {
    method: 'POST',
    cookie,
    skipCsrf: true,
    body: JSON.stringify({
      brand: 'Tata',
      model: 'Nexon EV',
      compatible_connectors: ['CCS2'],
    }),
  });
  assert.equal(csrfBlocked.status, 403);

  // Wrong password login
  const badLogin = await apiJson('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'WrongPassword1' }),
  });
  assert.equal(badLogin.status, 401);

  // Logout clears cookie & invalidates session
  const logout = await apiJson('/api/v1/auth/logout', { method: 'POST', cookie });
  assert.equal(logout.status, 200);
  assert.ok(logout.setCookie.includes('Max-Age=0'));

  const afterLogout = await apiJson('/api/v1/auth/session', { cookie });
  assert.equal(afterLogout.json.authenticated, false);
});

test('Vehicles CRUD & strict ownership isolation', async () => {
  const u1 = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Owner One',
      email: `owner1_${Date.now()}@example.com`,
      password: 'Password@123',
    }),
  });
  const u2 = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Owner Two',
      email: `owner2_${Date.now()}@example.com`,
      password: 'Password@123',
    }),
  });

  const created = await apiJson('/api/v1/vehicles', {
    method: 'POST',
    token: u1.json.token,
    body: JSON.stringify({
      brand: 'MG',
      model: 'ZS EV',
      category: '4W Car',
      registration_number: 'KA01AB1234',
      battery_capacity_kwh: 50.3,
      compatible_connectors: ['CCS2', 'Type 2'],
      max_charging_kw: 50,
    }),
  });
  assert.equal(created.status, 201);
  const vehId = created.json.vehicle.id;
  assert.equal(created.json.vehicle.is_default, true);

  // Owner Two cannot edit or delete Owner One's vehicle
  const crossEdit = await apiJson(`/api/v1/vehicles/${vehId}`, {
    method: 'PATCH',
    token: u2.json.token,
    body: JSON.stringify({ model: 'Tampered' }),
  });
  assert.equal(crossEdit.status, 404);

  const crossDel = await apiJson(`/api/v1/vehicles/${vehId}`, {
    method: 'DELETE',
    token: u2.json.token,
  });
  assert.equal(crossDel.status, 404);

  // Owner One updates and deletes
  const ownEdit = await apiJson(`/api/v1/vehicles/${vehId}`, {
    method: 'PATCH',
    token: u1.json.token,
    body: JSON.stringify({ model: 'ZS EV Exclusive' }),
  });
  assert.equal(ownEdit.status, 200);
  assert.equal(ownEdit.json.vehicle.model, 'ZS EV Exclusive');

  const ownDel = await apiJson(`/api/v1/vehicles/${vehId}`, {
    method: 'DELETE',
    token: u1.json.token,
  });
  assert.equal(ownDel.status, 200);
});

test('Stations search, spatial filters & SQL injection resilience', async () => {
  const byCity = await apiJson('/api/v1/stations?city=Bengaluru&currentType=DC&limit=10');
  assert.equal(byCity.status, 200);
  assert.ok(byCity.json.stations.length >= 1);

  const sqli = await apiJson(`/api/v1/stations?q=${encodeURIComponent("' OR 1=1; DROP TABLE stations; --")}`);
  assert.equal(sqli.status, 200);
  assert.equal(sqli.json.stations.length, 0);

  const stillAlive = await apiJson('/api/v1/stations/stn-blr-indiranagar');
  assert.equal(stillAlive.status, 200);
  assert.equal(stillAlive.json.station.city, 'Bengaluru');
});

test('Booking creation, idempotency, parallel double-booking race lock, payments & cancellation', async () => {
  const u1 = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Racer One',
      email: `racer1_${Date.now()}@example.com`,
      password: 'Password@123',
    }),
  });
  const u2 = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Racer Two',
      email: `racer2_${Date.now()}@example.com`,
      password: 'Password@123',
    }),
  });

  const dateStr = futureDateStr(3);
  const avail = await apiJson(`/api/v1/stations/stn-blr-indiranagar/availability?date=${dateStr}`);
  assert.equal(avail.status, 200);
  assert.equal(avail.json.supportsVoltpathBooking, true);

  // Past date rejected
  const pastRes = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: u1.json.token,
    body: JSON.stringify({
      stationId: 'stn-blr-indiranagar',
      connectorId: 'con-blr-1a',
      slotDate: '2020-01-01',
      startTime: '10:00',
    }),
  });
  assert.equal(pastRes.status, 422);

  // Out-of-service connector rejected
  const oosRes = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: u1.json.token,
    body: JSON.stringify({
      stationId: 'stn-blr-whitefield',
      connectorId: 'con-blr-2c',
      slotDate: dateStr,
      startTime: '11:00',
    }),
  });
  assert.equal(oosRes.status, 409);

  // Concurrent race condition test on identical (connectorId, slotDate, startTime)
  const [raceA, raceB] = await Promise.all([
    apiJson('/api/v1/bookings', {
      method: 'POST',
      token: u1.json.token,
      body: JSON.stringify({
        stationId: 'stn-blr-indiranagar',
        connectorId: 'con-blr-1a',
        slotDate: dateStr,
        startTime: '14:00',
        idempotencyKey: `race-a-${Date.now()}`,
      }),
    }),
    apiJson('/api/v1/bookings', {
      method: 'POST',
      token: u2.json.token,
      body: JSON.stringify({
        stationId: 'stn-blr-indiranagar',
        connectorId: 'con-blr-1a',
        slotDate: dateStr,
        startTime: '14:00',
        idempotencyKey: `race-b-${Date.now()}`,
      }),
    }),
  ]);

  const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], `Expected one 201 and one 409, got ${statuses.join(',')}`);

  const winner = raceA.status === 201 ? raceA : raceB;
  const winnerToken = raceA.status === 201 ? u1.json.token : u2.json.token;
  const bookingId = winner.json.booking.id;

  // Idempotent replay with same key & same user returns 200 without duplicating
  const replay = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: winnerToken,
    body: JSON.stringify({
      stationId: 'stn-blr-indiranagar',
      connectorId: 'con-blr-1a',
      slotDate: dateStr,
      startTime: '14:00',
      idempotencyKey: winner === raceA ? raceA.json.booking.idempotency_key : raceB.json.booking.idempotency_key,
    }),
  });
  assert.equal(replay.status, 200);
  assert.equal(replay.json.booking.id, bookingId);
  assert.equal(replay.json.idempotentReplay, true);

  // Test payment transitions: fail -> succeed -> reject duplicate
  const failPay = await apiJson(`/api/v1/bookings/${bookingId}/payment/confirm-test`, {
    method: 'POST',
    token: winnerToken,
    body: JSON.stringify({ outcome: 'fail', idempotencyKey: 'pay-fail-1' }),
  });
  assert.equal(failPay.status, 200);
  assert.equal(failPay.json.payment.status, 'failed');

  const okPay = await apiJson(`/api/v1/bookings/${bookingId}/payment/confirm-test`, {
    method: 'POST',
    token: winnerToken,
    body: JSON.stringify({ outcome: 'succeed', idempotencyKey: 'pay-ok-1' }),
  });
  assert.equal(okPay.status, 200);
  assert.equal(okPay.json.payment.status, 'paid_test');

  const dupPay = await apiJson(`/api/v1/bookings/${bookingId}/payment/confirm-test`, {
    method: 'POST',
    token: winnerToken,
    body: JSON.stringify({ outcome: 'succeed', idempotencyKey: 'pay-ok-2' }),
  });
  assert.equal(dupPay.status, 409);

  // Cancel booking frees slot and marks paid_test -> refunded_test
  const cancelled = await apiJson(`/api/v1/bookings/${bookingId}/cancel`, {
    method: 'POST',
    token: winnerToken,
    body: JSON.stringify({ reason: 'Test cancellation' }),
  });
  assert.equal(cancelled.status, 200);

  const payAfterCancel = await apiJson(`/api/v1/bookings/${bookingId}/payment`, {
    token: winnerToken,
  });
  assert.equal(payAfterCancel.json.payment.status, 'refunded_test');

  // Re-booking the freed slot succeeds
  const rebook = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: u2.json.token,
    body: JSON.stringify({
      stationId: 'stn-blr-indiranagar',
      connectorId: 'con-blr-1a',
      slotDate: dateStr,
      startTime: '14:00',
    }),
  });
  assert.equal(rebook.status, 201);
});

test('Admin RBAC, station edit/deactivate blocking bookings & auth rate limiting', async () => {
  const ordinary = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Ordinary User',
      email: `user_rbac_${Date.now()}@example.com`,
      password: 'Password@123',
    }),
  });
  const forbidden = await apiJson('/api/v1/admin/dashboard', { token: ordinary.json.token });
  assert.equal(forbidden.status, 403);

  const adminClaim = await apiJson('/api/v1/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Root Admin',
      email: `admin_${Date.now()}@voltpath.in`,
      password: 'AdminPassword@123',
    }),
  });
  assert.equal(adminClaim.status, 201);
  const adminToken = adminClaim.json.token;

  // Second claim attempt must fail
  const secondClaim = await apiJson('/api/v1/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Attacker',
      email: `attacker_${Date.now()}@example.com`,
      password: 'AdminPassword@123',
    }),
  });
  assert.equal(secondClaim.status, 403);

  // Admin creates, updates, and deactivates a station
  const createdSt = await apiJson('/api/v1/admin/stations', {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({
      name: 'VoltPath QA Hub Pune',
      address: 'Baner Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411045',
      lat: 18.559,
      lng: 73.786,
      supports_voltpath_booking: true,
      pricing_verified: true,
      pricing_per_kwh_inr: 19.5,
      connector_type: 'CCS2',
      current_type: 'DC',
      max_power_kw: 60,
    }),
  });
  assert.equal(createdSt.status, 201);
  const stId = createdSt.json.station.id;
  const connId = createdSt.json.station.connectors[0].id;

  // Admin adds a second connector to the station and blocks/unblocks a slot
  const addedConn = await apiJson(`/api/v1/admin/stations/${stId}/connectors`, {
    method: 'POST',
    token: adminToken,
    body: JSON.stringify({ connector_type: 'Type 2', current_type: 'AC', max_power_kw: 22 }),
  });
  assert.equal(addedConn.status, 201);
  const secondConnId = addedConn.json.connector.id;

  const blockDate = futureDateStr(2);
  const blockRes = await apiJson('/api/v1/admin/slots', {
    method: 'PATCH',
    token: adminToken,
    body: JSON.stringify({
      connector_id: secondConnId,
      slot_date: blockDate,
      start_time: '16:00',
      status: 'blocked',
    }),
  });
  assert.equal(blockRes.status, 200);

  const blockedBook = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: ordinary.json.token,
    body: JSON.stringify({
      stationId: stId,
      connectorId: secondConnId,
      slotDate: blockDate,
      startTime: '16:00',
    }),
  });
  assert.equal(blockedBook.status, 409);

  const unblockRes = await apiJson('/api/v1/admin/slots', {
    method: 'PATCH',
    token: adminToken,
    body: JSON.stringify({
      connector_id: secondConnId,
      slot_date: blockDate,
      start_time: '16:00',
      status: 'available',
    }),
  });
  assert.equal(unblockRes.status, 200);

  const unblockedBook = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: ordinary.json.token,
    body: JSON.stringify({
      stationId: stId,
      connectorId: secondConnId,
      slotDate: blockDate,
      startTime: '16:00',
    }),
  });
  assert.equal(unblockedBook.status, 201);

  const patchedSt = await apiJson(`/api/v1/admin/stations/${stId}`, {
    method: 'PATCH',
    token: adminToken,
    body: JSON.stringify({ is_active: false, verification_status: 'inactive' }),
  });
  assert.equal(patchedSt.status, 200);
  assert.equal(patchedSt.json.station.is_active, false);

  // Inactive station cannot be booked
  const bookInactive = await apiJson('/api/v1/bookings', {
    method: 'POST',
    token: ordinary.json.token,
    body: JSON.stringify({
      stationId: stId,
      connectorId: connId,
      slotDate: blockDate,
      startTime: '15:00',
    }),
  });
  assert.equal(bookInactive.status, 404);

  // Verify sliding-window rate limiter on auth endpoints triggers 429
  let hit429 = false;
  for (let i = 0; i < 25; i++) {
    const attempt = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ratelimit@example.com', password: 'wrongpassword' }),
    });
    if (attempt.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Expected auth endpoint rate limiter to return HTTP 429');
});
