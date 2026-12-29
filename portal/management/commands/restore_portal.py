import shutil
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connections
from django.utils import timezone

from portal import recovery


class Command(BaseCommand):
    help = "Verify or restore a trusted snapshot with the server stopped."

    def add_arguments(self, parser):
        parser.add_argument("backup", type=Path)
        parser.add_argument("--verify-only", action="store_true")
        parser.add_argument("--replace", action="store_true")

    def handle(self, backup, verify_only, replace, **options):
        if settings.PRODUCTION:
            raise CommandError("This command requires local filesystem storage.")
        root = settings.DATA_DIR
        backup = backup.resolve()
        recovery.check_location(backup)
        try:
            recovery.verify(backup)
            if verify_only:
                self.stdout.write("Backup verified.")
                return
            if root.is_relative_to(backup) or settings.BASE_DIR.is_relative_to(root):
                raise CommandError("Unsafe data directory.")
            if any(root.iterdir()) and not replace:
                raise CommandError("Existing installation. Use --replace to retain it and restore.")
            if any(p.name not in ("media", recovery.DATABASE, recovery.HOLD) for p in root.iterdir()):
                raise CommandError("Data directory contains unexpected files.")
            with tempfile.TemporaryDirectory(dir=root.parent) as temp:
                stage = Path(temp) / "restore"
                recovery.copy_covers(backup, stage)
                for name in (recovery.DATABASE, "manifest.json"):
                    shutil.copyfile(backup / name, stage / name)
                recovery.verify(stage)
                # Same-version snapshots made before session cleanup can still contain logins.
                with closing(sqlite3.connect(stage / recovery.DATABASE)) as dest:
                    recovery.invalidate_access(dest)
                (stage / "manifest.json").unlink()
                (stage / recovery.HOLD).write_text(
                    "Web access paused. Follow docs/RELEASE-13.md before removing this file.\n",
                    encoding="utf8",
                )
                connections.close_all()
                previous = root.with_name(root.name + timezone.now().strftime("-previous-%Y%m%d-%H%M%S-%f"))
                root.rename(previous)
                try:
                    stage.rename(root)
                except OSError:
                    previous.rename(root)
                    raise
            self.stdout.write(f"Restored under web hold. See docs/RELEASE-13.md. Previous directory: {previous}")
        except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as error:
            raise CommandError(f"Restore failed: {error}") from error
