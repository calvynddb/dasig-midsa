import os
import sys

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "portal.settings")

if __name__ == "__main__":
    from django.core.management import execute_from_command_line
    from django.conf import settings

    if settings.PRODUCTION and not settings.DEMO and any(
        cmd in sys.argv for cmd in ("migrate", "seed_public", "prepare_private_schema")
    ) and (not os.environ.get("DATABASE_URL") or settings.TRANSACTION_POOL):
        raise SystemExit("Release commands require explicit DATABASE_URL on a direct or session connection.")
    if not settings.PRODUCTION and not settings.DEMO:
        settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    execute_from_command_line(sys.argv)
