from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from backend.config import settings


class BasePortalAdapter:
    """Contract for external scholarship/calendar portal adapters."""

    key: str = "base"
    name: str = "Base Adapter"
    mode: str = "sandbox"  # live | sandbox | not_configured

    def get_status(self) -> dict[str, Any]:
        raise NotImplementedError

    def sandbox_preview_schemes(self) -> dict[str, Any]:
        raise NotImplementedError


class NSPSandboxAdapter(BasePortalAdapter):
    """Modular adapter for National Scholarship Portal (NSP). No unauthorized scraping or fake live claims."""

    key = "nsp"
    name = "National Scholarship Portal (NSP)"
    mode = "sandbox"

    def get_status(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "name": self.name,
            "mode": self.mode,
            "live_integration_available": False,
            "status": "requires_authorization",
            "official_portal_url": "https://scholarships.gov.in/",
            "message": (
                "Official NSP submission/status APIs require government authorization and partner onboarding. "
                "This adapter runs in clearly labelled sandbox mode for integration testing."
            ),
        }

    def sandbox_preview_schemes(self) -> dict[str, Any]:
        return {
            "adapter": self.key,
            "is_sandbox": True,
            "warning": "SANDBOX RESPONSE — Simulated payload for developer testing. Not fetched from live NSP servers.",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "schemes": [
                {
                    "external_id": "NSP-SANDBOX-001",
                    "scheme_name": "Central Sector Scheme of Scholarships (Sandbox Record)",
                    "status": "open_reference",
                    "portal_url": "https://scholarships.gov.in/",
                },
                {
                    "external_id": "NSP-SANDBOX-002",
                    "scheme_name": "PM-YASASVI Post-Matric Scholarship (Sandbox Record)",
                    "status": "open_reference",
                    "portal_url": "https://scholarships.gov.in/",
                },
            ],
        }


class MahaDBTSandboxAdapter(BasePortalAdapter):
    """Modular adapter for MahaDBT (Maharashtra). Sandbox-only until authorized credentials are provisioned."""

    key = "mahadbt"
    name = "MahaDBT (Maharashtra)"
    mode = "sandbox"

    def get_status(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "name": self.name,
            "mode": self.mode,
            "live_integration_available": False,
            "status": "requires_authorization",
            "official_portal_url": "https://mahadbt.maharashtra.gov.in/",
            "message": (
                "Official MahaDBT API access is not enabled in this environment. "
                "Sandbox adapter demonstrates the payload contract without calling or scraping MahaDBT."
            ),
        }

    def sandbox_preview_schemes(self) -> dict[str, Any]:
        return {
            "adapter": self.key,
            "is_sandbox": True,
            "warning": "SANDBOX RESPONSE — Simulated payload for developer testing. Not fetched from live MahaDBT servers.",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "schemes": [
                {
                    "external_id": "MHDBT-SANDBOX-101",
                    "scheme_name": "Maharashtra Post-Matric Scholarship (Sandbox Record)",
                    "status": "open_reference",
                    "portal_url": "https://mahadbt.maharashtra.gov.in/",
                }
            ],
        }


class GoogleCalendarAdapter(BasePortalAdapter):
    key = "google_calendar"
    name = "Google Calendar Sync"

    @property
    def configured(self) -> bool:
        return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)

    @property
    def mode(self) -> str:
        return "live" if self.configured else "not_configured"

    def get_status(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "name": self.name,
            "mode": self.mode,
            "live_integration_available": self.configured,
            "status": "oauth_ready" if self.configured else "credentials_required",
            "message": (
                "Google OAuth credentials detected. Live calendar sync can be initiated."
                if self.configured
                else "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured. ScholarOne offers in-app calendar deadlines and ICS export without Google OAuth."
            ),
        }

    def sandbox_preview_schemes(self) -> dict[str, Any]:
        return {
            "adapter": self.key,
            "is_sandbox": True,
            "warning": "SANDBOX RESPONSE — Simulated calendar sync payload.",
            "configured": self.configured,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }


ADAPTER_REGISTRY: dict[str, BasePortalAdapter] = {
    "nsp": NSPSandboxAdapter(),
    "mahadbt": MahaDBTSandboxAdapter(),
    "google_calendar": GoogleCalendarAdapter(),
}


def list_adapters_status() -> list[dict[str, Any]]:
    return [adapter.get_status() for adapter in ADAPTER_REGISTRY.values()]
