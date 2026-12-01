from __future__ import annotations

import os
from typing import Any, Optional

from .config import get_settings
from .db.supabase_client import DatabaseClient


def create_app(start_scheduler: Optional[bool] = None) -> Any:
    from flask import Flask, jsonify

    app = Flask(__name__)
    settings = get_settings()
    if settings.flask_secret_key:
        app.config["SECRET_KEY"] = settings.flask_secret_key

    from .routes.admin_routes import admin_bp
    from .routes.station_routes import station_bp

    app.register_blueprint(station_bp)
    app.register_blueprint(admin_bp)

    @app.get("/api/v1/health")
    def health():
        client = DatabaseClient(settings)
        return jsonify(
            {
                "status": "ok",
                "backendMode": client.backend_mode,
                "supabaseConfigured": settings.is_supabase_configured,
                "postgisConfigured": settings.is_postgres_configured,
                "openChargeMapConfigured": bool(settings.open_charge_map_api_key),
                "beeLiveApiConfigured": bool(settings.bee_ev_yatra_api_url),
                "ocpiPartnerConfigured": bool(settings.ocpi_partner_base_url and settings.ocpi_partner_token),
            }
        )

    should_schedule = (
        start_scheduler
        if start_scheduler is not None
        else os.getenv("ENABLE_IMPORT_SCHEDULER", "false").lower() == "true"
    )
    if should_schedule:
        try:
            from apscheduler.schedulers.background import BackgroundScheduler  # type: ignore
            from .services.station_import_service import StationImportService

            scheduler = BackgroundScheduler(daemon=True)
            scheduler.add_job(
                lambda: StationImportService().run_import("bee_ev_yatra", triggered_by="apscheduler"),
                "interval",
                hours=24,
                id="bee_daily_sync",
                replace_existing=True,
            )
            scheduler.start()
            app.extensions["voltpath_scheduler"] = scheduler
        except ImportError:
            pass

    return app
