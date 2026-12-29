from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from portal.models import MediaAsset


class Command(BaseCommand):
    help = "List or remove unattached covers older than 24 hours with the server stopped."

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group(required=True)
        mode.add_argument("--apply", action="store_true")
        mode.add_argument("--dry-run", action="store_true")

    def handle(self, apply, **options):
        if settings.PRODUCTION:
            raise CommandError("This command requires local filesystem storage.")
        cutoff = timezone.now() - timedelta(hours=24)
        root = Path(settings.MEDIA_ROOT) / "covers"
        failed = []
        for path in root.glob("*"):
            if not path.is_file() or path.is_symlink() or path.stat().st_mtime >= cutoff.timestamp():
                continue
            asset = MediaAsset.objects.filter(file="covers/" + path.name).first()
            if asset and (asset.created_at >= cutoff or asset.article_set.exists() or
                          asset.revisions.exists() or asset.highlights.exists() or
                          asset.second_articles.exists() or asset.second_revisions.exists()):
                continue
            self.stdout.write(path.name)
            if apply:
                try:
                    if asset:
                        asset.delete()
                    path.unlink()
                except OSError:
                    failed.append(path.name)
        if failed:
            raise CommandError("Retry cleanup for: " + ", ".join(failed))
