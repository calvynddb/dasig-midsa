import json
import shutil
import tempfile
from collections import Counter
from pathlib import Path

from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, transaction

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


def records(data, key, errors):
    items = data.get(key)
    if not isinstance(items, list):
        errors.append(f"Expected a list of {key}.")
        return []
    result = {}
    for index, item in enumerate(items, 1):
        slug = item.get("slug") if isinstance(item, dict) else None
        if not isinstance(slug, str) or not news.SLUG.fullmatch(slug):
            errors.append(f"Invalid slug in {key} entry {index}.")
        elif slug in result:
            errors.append(f"Duplicate slug in {key}: {slug}")
        else:
            result[slug] = item
    return result.values()


def validate_categories(items, errors):
    categories = Category.objects.in_bulk(field_name="slug")
    added = []
    unchanged = 0
    for item in items:
        slug, name = item["slug"], item.get("name")
        if len(slug) > 50 or not isinstance(name, str) or not name.strip() or len(name) > 40:
            errors.append(f"Invalid category: {slug}")
        elif slug not in categories:
            categories[slug] = Category(slug=slug, name=name)
            added.append(categories[slug])
        elif categories[slug].name != name:
            errors.append(f"Category conflict: {slug}")
        else:
            unchanged += 1
    return categories, added, unchanged


def inspect_cover(path, stage):
    with path.open("rb") as stream:
        raw = stream.read(settings.DATA_UPLOAD_MAX_MEMORY_SIZE + 1)
    ext, mime, digest = media.inspect_image(raw)
    if path.suffix != "." + ext and not (ext == "jpg" and path.suffix == ".jpeg"):
        raise ValueError("Wrong image extension.")
    key = "covers/" + path.name
    asset = MediaAsset.objects.filter(file=key).first()
    if asset:
        if asset.checksum != digest or Path(asset.file.path).read_bytes() != raw:
            raise ValueError("Existing cover differs.")
        return asset
    if (Path(settings.MEDIA_ROOT) / key).exists():
        raise ValueError("Destination file already exists.")
    (stage / path.name).write_bytes(raw)
    return MediaAsset(file=key, original_name=path.name, size=len(raw),
                      checksum=digest, content_type=mime)


def validate_articles(items, categories, covers, errors):
    added = []
    counts = Counter()
    today = news.today()
    for item in items:
        slug = item["slug"]
        try:
            if item.get("status") not in ("draft", "published") or not item.get("publishedAt"):
                raise ValueError("Invalid publication details.")
            for key, limit in news.LIMITS.items():
                value = item.get(key, "")
                if not isinstance(value, str) or len(value) > limit:
                    raise ValueError(f"Invalid {key} or exceeds {limit} characters.")
            fields = news.clean(item, slug, categories=categories, covers=covers)
            article = Article.objects.select_related("category", "cover").filter(slug=slug).first()
            if article is None:
                added.append(fields)
            elif any(getattr(article, key) != value for key, value in fields.items()):
                raise ValueError("Existing article differs.")
            status = fields["status"]
            if status == "published" and fields["published_at"].isoformat() > today:
                status = "scheduled"
            counts[status] += 1
        except ValueError as error:
            errors.append(f"Article {slug}: {error}")
    return added, counts


def commit_import(categories, assets, articles, stage):
    created = []
    try:
        with transaction.atomic():
            for category in categories:
                category.save(force_insert=True)
            for asset in assets:
                target = Path(asset.file.path)
                target.parent.mkdir(parents=True, exist_ok=True)
                with (stage / asset.original_name).open("rb") as source, target.open("xb") as dest:
                    created.append(target)
                    shutil.copyfileobj(source, dest)
                asset.save(force_insert=True)
            for fields in articles:
                Article.objects.create(**fields)
    except BaseException as error:
        failed = []
        for path in created:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                failed.append(path.name)
        if failed:
            raise CommandError("Import rolled back. Could not remove: " + ", ".join(failed)) from error
        raise


class Command(BaseCommand):
    help = "Validate and import legacy news and covers while the server is stopped."

    def add_arguments(self, parser):
        parser.add_argument("--source", type=Path, default=settings.BASE_DIR)
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, source, dry_run, **options):
        if settings.PRODUCTION:
            raise CommandError("This command requires local filesystem storage.")
        try:
            data = json.loads((source / "news.json").read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                raise CommandError("Expected a news.json object.")
            with tempfile.TemporaryDirectory() as temp:
                self.process(data, source, Path(temp), dry_run)
        except (OSError, DatabaseError, ValueError) as error:
            raise CommandError(f"Import failed: {error}") from error

    def process(self, data, source, stage, dry_run):
        errors, skipped = [], []
        groups = records(data, "categories", errors)
        items = records(data, "articles", errors)
        categories, new_groups, unchanged = validate_categories(groups, errors)
        urls = (str(item.get("cover", "")).strip() for item in items)
        referenced = {url.removeprefix("/uploads/").casefold() for url in urls if url.startswith("/uploads/")}
        covers = {}
        for path in upload_files(source / "uploads", referenced, skipped, errors):
            try:
                covers[path.name] = inspect_cover(path, stage)
            except RequestDataTooBig:
                errors.append(f"{path.name}: exceeds 5,000,000 bytes.")
            except (ValueError, OSError) as error:
                errors.append(f"{path.name}: {error}")
        new_assets = [asset for asset in covers.values() if asset.pk is None]
        new_stories, counts = validate_articles(items, categories, covers, errors)
        unattached = sum(name.casefold() not in referenced for name in covers)
        write = self.stdout.write
        write("MIDSA legacy import (dry run)" if dry_run else "MIDSA legacy import")
        write(f"Categories: {len(new_groups)} new, {unchanged} unchanged")
        write(f"Articles: {counts['published']} published, {counts['draft']} drafts, "
              f"{counts['scheduled']} scheduled")
        write(f"Media: {len(covers)} valid, {unattached} unattached, {len(skipped)} system files skipped")
        for name in skipped:
            write(f"Skipped system file: {name}")
        write(f"Validation errors: {len(errors)}")
        if errors:
            raise CommandError("No changes made.\n" + "\n".join(errors))
        added = len(new_groups) + len(new_assets) + len(new_stories)
        write(f"{added} new, {len(groups) + len(items) + len(covers) - added} unchanged")
        if dry_run:
            write("Ready to import. No changes made.")
            return
        commit_import(new_groups, new_assets, new_stories, stage)
        write("Import complete.")
