import json
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from portal import recovery


class Command(BaseCommand):
    help = "Back up the database and covers with the server stopped."

    def add_arguments(self, parser):
        parser.add_argument("--output", required=True, type=Path)

    def handle(self, output, **options):
        if settings.PRODUCTION:
            raise CommandError("This command requires local filesystem storage.")
        output = output.resolve()
        recovery.check_location(output)
        now = timezone.now()
        target = output / now.strftime("midsa-backup-%Y%m%d-%H%M%S-%f")
        try:
            output.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=output) as temp:
                stage = Path(temp) / "snapshot"
                recovery.copy_covers(settings.DATA_DIR, stage)
                with recovery.database(settings.DATA_DIR / recovery.DATABASE) as source:
                    with closing(sqlite3.connect(stage / recovery.DATABASE)) as dest:
                        source.backup(dest)
                        recovery.check_migrations(dest)
                        recovery.invalidate_access(dest)
                info = recovery.inventory(stage)
                info["created"] = now.isoformat()
                (stage / "manifest.json").write_text(json.dumps(info, indent=2), encoding="utf8")
                stage.rename(target)
        except (OSError, sqlite3.Error) as error:
            raise CommandError(f"Backup failed: {error}") from error
        self.stdout.write(str(target))
