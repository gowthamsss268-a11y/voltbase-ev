from __future__ import annotations

import hmac
from functools import wraps
from typing import Callable

from flask import Blueprint, jsonify, request

from ..config import get_settings
from ..db.supabase_client import DatabaseClient
from ..services.coverage_service import get_national_coverage_report
from ..services.station_import_service import StationImportService

admin_bp = Blueprint("admin", __name__, url_prefix="/api/v1/admin")


def require_admin_bearer(fn: Callable):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        settings = get_settings()
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Authentication required."}), 401
        token = auth_header[7:].strip()
        if not token:
            return jsonify({"error": "Empty bearer token."}), 401

        if settings.admin_api_token and hmac.compare_digest(token, settings.admin_api_token):
            return fn(*args, **kwargs)

        # Fallback: verify Supabase Auth JWT & admin role via Supabase SDK when configured
        client = DatabaseClient(settings)
        supa = client.get_supabase_sdk()
        if supa is not None:
            try:
                user_resp = supa.auth.get_user(token)
                user = getattr(user_resp, "user", None)
                meta = getattr(user, "app_metadata", {}) if user else {}
                if meta.get("role") == "admin":
                    return fn(*args, **kwargs)
                return jsonify({"error": "Administrator privileges required."}), 403
            except Exception:
                return jsonify({"error": "Invalid or expired bearer token."}), 401

        return jsonify({"error": "Admin API token not configured or invalid."}), 403

    return wrapper


@admin_bp.get("/coverage")
@require_admin_bearer
def get_admin_coverage():
    report = get_national_coverage_report()
    return jsonify(report)


@admin_bp.get("/imports")
@require_admin_bearer
def list_import_jobs():
    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT * FROM public.station_import_jobs
                    ORDER BY created_at DESC
                    LIMIT 50
                    """
                )
                return jsonify({"jobs": [dict(r) for r in cur.fetchall()]})

    with client.get_sqlite_connection() as conn:
        rows = conn.execute("SELECT * FROM import_jobs ORDER BY started_at DESC LIMIT 50").fetchall()
        return jsonify({"jobs": [dict(r) for r in rows]})


@admin_bp.post("/imports")
@require_admin_bearer
def trigger_import():
    payload = request.get_json(silent=True) or {}
    source_key = str(payload.get("sourceKey") or "bee_ev_yatra").strip()
    dry_run = bool(payload.get("dryRun", False))
    service = StationImportService()
    summary = service.run_import(source_key=source_key, dry_run=dry_run, triggered_by="admin_api")
    status_code = 200 if summary.status in ("succeeded", "partial") else (422 if summary.status == "unconfigured" else 500)
    return jsonify(
        {
            "jobId": summary.job_id,
            "sourceKey": summary.source_key,
            "status": summary.status,
            "recordsFetched": summary.records_fetched,
            "recordsInserted": summary.records_inserted,
            "recordsUpdated": summary.records_updated,
            "recordsQuarantined": summary.records_quarantined,
            "duplicatesFlagged": summary.duplicates_flagged,
            "message": summary.message,
        }
    ), status_code


@admin_bp.get("/imports/<job_id>")
@require_admin_bearer
def get_import_detail(job_id: str):
    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.station_import_jobs WHERE id::text = %s", (job_id,))
                job = cur.fetchone()
                if not job:
                    return jsonify({"error": "Import job not found."}), 404
                cur.execute(
                    "SELECT * FROM public.station_import_errors WHERE job_id::text = %s ORDER BY created_at DESC LIMIT 200",
                    (job_id,),
                )
                errors = [dict(r) for r in cur.fetchall()]
                return jsonify({"job": dict(job), "errors": errors})

    with client.get_sqlite_connection() as conn:
        job = conn.execute("SELECT * FROM import_jobs WHERE id = ?", (job_id,)).fetchone()
        if not job:
            return jsonify({"error": "Import job not found."}), 404
        return jsonify({"job": dict(job), "errors": []})


@admin_bp.post("/imports/<job_id>/retry")
@require_admin_bearer
def retry_import(job_id: str):
    client = DatabaseClient()
    source_key = "bee_ev_yatra"
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT source_key FROM public.station_import_jobs WHERE id::text = %s", (job_id,))
                row = cur.fetchone()
                if not row:
                    return jsonify({"error": "Import job not found."}), 404
                source_key = str(row["source_key"])
    else:
        with client.get_sqlite_connection() as conn:
            row = conn.execute("SELECT source_key FROM import_jobs WHERE id = ?", (job_id,)).fetchone()
            if not row:
                return jsonify({"error": "Import job not found."}), 404
            source_key = str(row["source_key"])

    service = StationImportService()
    summary = service.run_import(source_key=source_key, triggered_by=f"retry:{job_id}")
    return jsonify(
        {
            "jobId": summary.job_id,
            "sourceKey": summary.source_key,
            "status": summary.status,
            "message": summary.message,
        }
    )


@admin_bp.post("/stations/<station_id>/verify")
@require_admin_bearer
def verify_station(station_id: str):
    payload = request.get_json(silent=True) or {}
    new_status = str(payload.get("verificationStatus") or "verified").strip().lower()
    if new_status not in ("verified", "unverified", "rejected"):
        return jsonify({"error": "Invalid verificationStatus."}), 400
    notes = str(payload.get("notes") or "").strip()

    client = DatabaseClient()
    if client.backend_mode == "supabase_postgis":
        with client.get_pg_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.charging_stations
                    SET verification_status = %s,
                        is_active = CASE WHEN %s = 'rejected' THEN FALSE ELSE TRUE END,
                        updated_at = NOW()
                    WHERE id::text = %s
                    RETURNING verification_status
                    """,
                    (new_status, new_status, station_id),
                )
                row = cur.fetchone()
                if not row:
                    return jsonify({"error": "Station not found."}), 404
                cur.execute(
                    """
                    INSERT INTO public.station_verification_logs (station_id, new_status, notes)
                    VALUES (%s::uuid, %s, %s)
                    """,
                    (station_id, new_status, notes),
                )
                conn.commit()
                return jsonify({"stationId": station_id, "verificationStatus": new_status})

    with client.get_sqlite_connection() as conn:
        cur = conn.execute(
            """
            UPDATE stations
            SET verification_status = ?,
                is_active = CASE WHEN ? = 'rejected' THEN 0 ELSE 1 END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (new_status, new_status, station_id),
        )
        if cur.rowcount == 0:
            return jsonify({"error": "Station not found."}), 404
        conn.commit()
    return jsonify({"stationId": station_id, "verificationStatus": new_status})
