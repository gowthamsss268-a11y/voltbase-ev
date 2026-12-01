# VoltPath Production Deployment & Operations Guide

## 1. Architecture Summary

- **Frontend**: React 19 + TypeScript + Vite (`src/`), Google Maps JavaScript API (`@vis.gl/react-google-maps` + `supercluster`), responsive PC/Mac desktop UI and dedicated mobile/iOS views.
- **Primary Web & API Server**: Node.js Express (`server.ts`, compiled to `server.js` on build) serving `/api/v1/*` and static SPA assets, backed by local spatial SQLite (`voltpath.db` — 29,079+ verified Indian stations across 36 States/UTs) plus Supabase Auth and Supabase PostgreSQL/PostGIS synchronization (`server/supabase.ts`).
- **Secondary Python Ingestion / Geospatial Services**: Flask (`backend/app/`) for independent BEE/OCM/ODbL verification, spatial coverage reporting, and Python test suites.

---

## 2. Environment Variables (`.env`)

Configure these variables in your production secret manager (never commit `.env` or expose server-only keys in `VITE_*` variables):

| Variable | Scope | Required | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | Server | Yes (default `3000`) | HTTP listening port for Node/Express |
| `APP_URL` | Server | Yes | Public HTTPS origin (e.g. `https://voltpath.example.com`) for password reset links |
| `VITE_GOOGLE_MAPS_API_KEY` | Client + Server | Yes | Browser-restricted Google Maps JavaScript API key |
| `SUPABASE_PROJECT_ID` | Server | Yes | Supabase project reference ID (e.g. `jcajvnqngoiisykmxoaz`) |
| `SUPABASE_URL` | Server | Yes | Base Supabase URL (`https://<project-ref>.supabase.co`, without `/rest/v1`) |
| `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY` | Client/Public | Yes | Supabase public publishable key (`sb_publishable_...`) or legacy `anon` JWT (safe under strict RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server Only** | For full cloud sync | Privileged secret/service key (`sb_secret_...` or `service_role`) used only on backend to bulk-sync stations & bypass RLS safely |
| `DATABASE_URL` | **Server Only** | For direct Postgres/Flask | PostgreSQL connection URI (with SSL enabled) |
| `VOLTPATH_ADMIN_PASSCODE` | **Server Only** | Recommended in prod | Admin bootstrap passcode; if omitted, claim initial admin once via `/admin/setup` |
| `OPEN_CHARGE_MAP_API_KEY` | **Server Only** | Optional | Live Open Charge Map v3 India synchronization key |
| `BEE_EV_YATRA_API_URL` / `KEY` | **Server Only** | Optional | Authorised Bureau of Energy Efficiency live feed credentials |
| `OCPI_PARTNER_BASE_URL` / `TOKEN` | **Server Only** | Optional | Authorised CPO OCPI 2.2.1 partner telemetry feed |

---

## 3. Supabase Database & Auth Setup

1. Open your Supabase project (`https://supabase.com/dashboard/project/<project-ref>`) -> **SQL Editor**.
2. Execute the combined schema script `supabase/setup_all.sql` (or apply `supabase/migrations/202612010001` through `202612010004` in order). This installs:
   - `postgis`, `pgcrypto`, `pg_trgm` extensions
   - Canonical tables (`indian_regions`, `operators`, `charging_stations`, `station_sources`, `evses`, `connectors`, `availability_records`, `station_status_updates`, `station_data_sources`, `station_import_jobs`, `station_import_errors`, `station_verification_logs`, `station_duplicate_candidates`)
   - User & booking tables (`profiles`, `admin_roles`, `vehicles`, `favourites`, `charging_slots`, `bookings`, `payments`, `booking_events`)
   - Strict Row Level Security policies (`profiles` anti-escalation check, per-user ownership on `vehicles`/`favourites`/`bookings`/`payments`, DB-backed `admin_roles`)
   - Concurrency-safe atomic PL/pgSQL RPCs (`create_booking_atomic`, `cancel_booking_atomic`, `confirm_test_payment_atomic`) with row locks and partial unique slot constraint.
3. Under **Authentication -> URL Configuration**:
   - Set **Site URL** to your production `APP_URL`.
   - Add `<APP_URL>/auth/reset-password` and `<APP_URL>/auth/sign-in` to **Redirect URLs**.
4. Grant initial admin in Supabase by inserting your admin user UUID into `public.admin_roles` (or setting `app_metadata.role = 'admin'` via Supabase Admin API).
5. Once `SUPABASE_SERVICE_ROLE_KEY` is added to server secrets, sign in as Admin -> `/admin/data-sources` and trigger **Sync Now** on `Supabase PostgreSQL + PostGIS & Auth` to push the verified national station dataset into PostGIS.

---

## 4. Google Maps API Key & Map Usage Policy

- In Google Cloud Console -> **APIs & Services -> Credentials**:
  - Restrict `VITE_GOOGLE_MAPS_API_KEY` by **HTTP Referrers** to your exact production domains (`https://yourdomain.com/*`) and enable **Maps JavaScript API** + **Places API (New)** only.
- **Map Provider Policy**:
  - Primary map rendering uses your licensed Google Maps JavaScript API integration (`VoltPathMap.tsx`). Do not hotlink public OpenStreetMap `tile.openstreetmap.org` servers in production.
  - Google Places nearby POI results remain ephemeral per-request and are never cached/stored in the database (`StationDetailsPage.tsx` & `server/providers.ts`).

---

## 5. Build, Verification & Startup Commands

```bash
# Install dependencies
npm install

# Run automated Node integration & concurrency suite
npm test

# Run Python backend unit tests
python3 -m unittest discover -s backend/tests -v

# Typecheck and build production bundle (dist/ + server.js)
npm run lint
npm run build

# Start production server on PORT (default 3000)
NODE_ENV=production npm start
```

---

## 6. Post-Deployment Verification Checklist

- [ ] `GET /api/v1/health` returns `200 {"status":"ok"}`.
- [ ] `GET /api/v1/public-config` confirms `supabaseAuth: true`, `supabaseSchemaReady: true`, and `mapsApiKeyConfigured: true`.
- [ ] Registering, signing in, refreshing the browser (`F5`), and signing out works via `HttpOnly` session cookies (`SameSite=None; Secure; Partitioned` behind HTTPS proxy).
- [ ] Booking a slot on a partner hub prevents double-booking (`409 Conflict`), records a `test_sandbox` payment, and releases the slot on cancellation.
- [ ] Admin dashboard (`/admin`) rejects non-admin accounts with HTTP `403`.
