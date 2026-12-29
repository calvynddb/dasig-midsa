import os
import sys

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "portal.settings")

if __name__ == "__main__":
    from django.core.management import execute_from_command_line
    from django.conf import settings

    if not settings.PRODUCTION and not settings.DEMO:
        settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    execute_from_command_line(sys.argv)
