# VoltPath Python Flask + Supabase PostGIS Backend

## Architecture
- **Framework**: Python 3.11+ & Flask (`backend/app/`)
- **Primary Database**: Supabase PostgreSQL with PostGIS (`supabase/migrations/`)
- **Spatial & Discovery APIs**: Viewport clustering (`ST_MakeEnvelope` / grid clustering), `ST_DWithin` nearby queries, state/city/operator/connector filters
- **Ingestion Providers**:
  - `bee_provider.py`: Bureau of Energy Efficiency (BEE Oct 2025 national index + optional authorised EV Yatra live API + CSV/JSON upload)
  - `openchargemap_provider.py`: Open Charge Map API v3 (`countrycode=IN`, paginated, server-side `OPEN_CHARGE_MAP_API_KEY`)
  - `osm_provider.py`: OpenStreetMap Overpass API (`amenity=charging_station`, region-tiled to respect fair-use limits, ODbL 1.0 attribution)
  - `operator_provider.py`: Authorised OCPI 2.2.1 live availability connector (explicitly marks telemetry `UNKNOWN` when unintegrated)

## Setup Instructions
1. Apply SQL migrations in `supabase/migrations/` to your Supabase project (via Supabase SQL Editor or `supabase db push`).
2. Populate server environment variables from `.env.example`:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL`
   - `OPEN_CHARGE_MAP_API_KEY` (register at https://openchargemap.org/site/profile)
   - `BEE_EV_YATRA_API_URL` & `BEE_EV_YATRA_API_KEY` (optional, if issued by BEE)
   - `OCPI_PARTNER_BASE_URL` & `OCPI_PARTNER_TOKEN` (optional, for live operator telemetry)
3. Install Python dependencies:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r backend/requirements.txt
   ```
4. Run ingestion & validation CLI scripts:
   ```bash
   python3 backend/scripts/validate_stations.py --source bee_cache
   python3 backend/scripts/generate_coverage_report.py --source bee_cache
   python3 backend/scripts/import_india_stations.py --providers bee,ocm,osm
   ```
5. Run Flask server:
   ```bash
   gunicorn --chdir backend wsgi:app --bind 0.0.0.0:5000
   ```
6. Run test suite:
   ```bash
   python3 -m unittest discover -s backend/tests -v
   ```
