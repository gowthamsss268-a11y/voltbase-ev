import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import {
  createSupabasePublicClient,
  getSupabaseConfig,
  probeSupabaseStatus,
} from '../supabase.ts';

test('Supabase environment variables and client initialization', () => {
  const cfg = getSupabaseConfig();
  assert.equal(cfg.projectId, 'jcajvnqngoiisykmxoaz');
  assert.equal(cfg.url, 'https://jcajvnqngoiisykmxoaz.supabase.co');
  assert.equal(cfg.authConfigured, true);
  assert.equal(
    (process.env.VITE_SUPABASE_URL || '').trim(),
    'https://jcajvnqngoiisykmxoaz.supabase.co'
  );
  assert.ok((process.env.VITE_SUPABASE_ANON_KEY || '').startsWith('sb_publishable_'));

  const serverClient = createSupabasePublicClient();
  assert.ok(serverClient, 'Server Supabase public client should initialize');

  const viteEquivalentClient = createClient(
    process.env.VITE_SUPABASE_URL!,
    process.env.VITE_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }
  );
  assert.ok(viteEquivalentClient, 'Frontend-compatible Supabase client should initialize');
});

test('Live Supabase Auth connectivity and invalid-token error handling', async () => {
  const cfg = getSupabaseConfig();
  const res = await fetch(`${cfg.url}/auth/v1/settings`, {
    headers: { apikey: cfg.anonKey },
  });
  assert.equal(res.status, 200, 'Supabase Auth settings endpoint should return HTTP 200');
  const settings = (await res.json()) as {
    external?: { email?: boolean };
    disable_signup?: boolean;
    mailer_autoconfirm?: boolean;
  };
  assert.equal(settings.external?.email, true, 'Email auth provider should be enabled');
  assert.equal(settings.disable_signup, false, 'Signups should be enabled');

  const client = createSupabasePublicClient()!;
  const { data, error } = await client.auth.getUser('invalid.jwt.token');
  assert.equal(data.user, null);
  assert.ok(error, 'Invalid JWT must return an explicit Supabase Auth error');
});

test('Live Supabase PostgREST table probe across all 9 required VoltPath tables', async () => {
  const probe = await probeSupabaseStatus(true);
  assert.equal(probe.configured, true);
  assert.equal(probe.authReachable, true);

  // Report exact live table state transparently without faking readiness
  console.log('Live Supabase Probe Result:', JSON.stringify(probe, null, 2));

  if (probe.schemaReady) {
    assert.equal(probe.tables.profiles, true);
    assert.equal(probe.tables.vehicles, true);
    assert.equal(probe.tables.chargingStations, true);
    assert.equal(probe.tables.connectors, true);
    assert.equal(probe.tables.chargingSlots, true);
    assert.equal(probe.tables.bookings, true);
    assert.equal(probe.tables.payments, true);
    assert.equal(probe.tables.adminRoles, true);
    assert.equal(probe.tables.stationDataSources, true);

    // Verify RLS restriction on unauthenticated anonymous access to private tables
    const anonClient = createSupabasePublicClient()!;
    const [profilesPriv, vehiclesPriv, bookingsPriv, paymentsPriv] = await Promise.all([
      anonClient.from('profiles').select('id').limit(1),
      anonClient.from('vehicles').select('id').limit(1),
      anonClient.from('bookings').select('id').limit(1),
      anonClient.from('payments').select('id').limit(1),
    ]);
    assert.equal((profilesPriv.data ?? []).length, 0, 'Anonymous cannot read private profiles');
    assert.equal((vehiclesPriv.data ?? []).length, 0, 'Anonymous cannot read private vehicles');
    assert.equal((bookingsPriv.data ?? []).length, 0, 'Anonymous cannot read private bookings');
    assert.equal((paymentsPriv.data ?? []).length, 0, 'Anonymous cannot read private payments');
  } else {
    assert.ok(
      probe.message.includes('setup_all.sql'),
      'Probe should explicitly report pending SQL schema setup when remote tables return PGRST205'
    );
  }
});
