from django.apps import AppConfig


class PortalConfig(AppConfig):
    name = "portal"

    def ready(self):
        from django.conf import settings
        if settings.PRODUCTION and not settings.DEMO:
            from . import private_schema  # Register PostgreSQL connection safeguards.
        from . import accounts  # Register session binding before the first login.
