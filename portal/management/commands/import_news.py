import json
from pathlib import Path

from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from portal import media, news
from portal.models import Article, Category, MediaAsset


SYSTEM_FILES = {"desktop.ini", "thumbs.db", ".ds_store"}


def upload_files(folder, referenced, skipped, errors):
    if folder.is_symlink() or folder.is_junction():
        errors.append("The uploads directory must not be a link or junction.")
        return
    if not folder.exists():
        return
    for path in sorted(folder.iterdir()):
        name = path.name
        if path.is_symlink() or path.is_junction() or not path.is_file():
            errors.append(f"Unexpected directory, link or special file: {name}")
        elif name.casefold() in SYSTEM_FILES:
            if name.casefold() in referenced:
                errors.append(f"System file referenced as a cover: {name}")
            else:
                skipped.append(name)
        elif news.LOCAL.fullmatch("/uploads/" + name):
            yield path
        else:
            errors.append(f"Unexpected upload: {name}")


class Command(BaseCommand):
    help = "Import legacy news and covers while the server is stopped."

    def add_arguments(self, parser):
        parser.add_argument("--source", type=Path, default=settings.BASE_DIR)
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, source, dry_run, **options):
        created = []
        self.added = self.skipped = 0
        try:
            data = json.loads((source / "news.json").read_text(encoding="utf-8"))
            with transaction.atomic():
                for item in data["categories"]:
                    slug, name = item["slug"], item["name"]
                    if not news.SLUG.fullmatch(slug) or len(slug) > 50 or not name.strip() or len(name) > 40:
                        raise CommandError(f"Invalid category: {slug}")
                    category, added = Category.objects.get_or_create(slug=slug, defaults={"name": name})
                    if category.name != name:
                        raise CommandError(f"Category conflict: {slug}")
                    self.count(added)

                referenced = {str(item.get("cover", "")).strip().removeprefix("/uploads/").casefold()
                              for item in data["articles"]}
                skipped, errors = [], []
                paths = list(upload_files(source / "uploads", referenced, skipped, errors))
                for name in skipped:
                    self.stdout.write(f"Skipped system file: {name}")
                if errors:
                    raise CommandError("; ".join(errors))
                for path in paths:
                    with path.open("rb") as stream:
                        raw = stream.read(settings.DATA_UPLOAD_MAX_MEMORY_SIZE + 1)
                    ext, _, digest = media.inspect_image(raw)
                    if path.suffix != "." + ext and not (ext == "jpg" and path.suffix == ".jpeg"):
                        raise CommandError(f"Wrong image extension: {path.name}")
                    asset = MediaAsset.objects.filter(file="covers/" + path.name).first()
                    if asset:
                        if asset.checksum != digest or Path(asset.file.path).read_bytes() != raw:
                            raise CommandError(f"Cover conflict: {path.name}")
                    else:
                        created.append(media.store(raw, path.name, path.name).file)
                    self.count(not asset)

                for item in data["articles"]:
                    slug = item["slug"]
                    if item["status"] not in ("draft", "published") or not item["publishedAt"]:
                        raise CommandError(f"Invalid publication details: {slug}")
                    if any(len(item.get(key, "")) > limit for key, limit in news.LIMITS.items()):
                        raise CommandError(f"Field exceeds limit: {slug}")
                    fields = news.clean(item, slug)
                    if fields["slug"] != slug:
                        raise CommandError(f"Invalid slug: {slug}")
                    article, added = Article.objects.get_or_create(slug=slug, defaults=fields)
                    if any(getattr(article, key) != value for key, value in fields.items()):
                        raise CommandError(f"Article conflict: {slug}")
                    self.count(added)
                if dry_run:
                    transaction.set_rollback(True)
        except RequestDataTooBig as error:
            self.remove_files(created)
            raise CommandError(f"Upload exceeds 5,000,000 bytes: {path.name}") from error
        except Exception as error:
            self.remove_files(created)
            raise CommandError(f"Import cancelled: {error}") from error
        if dry_run:
            self.remove_files(created)
        self.stdout.write(f"{'Dry run' if dry_run else 'Import'}: {self.added} new, {self.skipped} unchanged")

    def count(self, added):
        if added:
            self.added += 1
        else:
            self.skipped += 1

    def remove_files(self, created):
        for file in created:
            file.delete(save=False)
