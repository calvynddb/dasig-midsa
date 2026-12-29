"""Offline SQLite snapshots. Only restore trusted MIDSA backups."""
import hashlib
import json
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.core.management.base import CommandError
from django.db.migrations.loader import MigrationLoader

from .news import LOCAL

DATABASE = "portal.sqlite3"
HOLD = "RECOVERY-HOLD.txt"


def database(path):
    return closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True))


def check_migrations(conn):
    migrations = conn.execute("SELECT app, name FROM django_migrations ORDER BY app, name").fetchall()
    if migrations != sorted(MigrationLoader(None).disk_migrations):
        raise CommandError("Migration state does not match this version of MIDSA.")
    return migrations


def invalidate_access(conn):
    """Only call on a staged copy. A snapshot may predate a logout or revocation."""
    with conn:
        conn.execute("DELETE FROM django_session")
        conn.execute("UPDATE portal_officerterm SET code_digest = '', code_until = NULL")


def describe(path):
    with path.open("rb") as stream:
        return {"size": path.stat().st_size, "checksum": hashlib.file_digest(stream, "sha256").hexdigest()}


def inventory(root):
    db = root / DATABASE
    files = {DATABASE: describe(db)}
    with database(db) as conn:
        if conn.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or conn.execute(
                "PRAGMA foreign_key_check").fetchone():
            raise CommandError("Database integrity check failed.")
        migrations = check_migrations(conn)
        counts = {}
        for app in ("portal", "resources", "support", "auth"):
            for model in apps.get_app_config(app).get_models(include_auto_created=True):
                table = model._meta.db_table
                key = table.removeprefix("portal_")
                counts[key] = conn.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
        if conn.execute("""
                SELECT 1 FROM resources_resource r
                JOIN resources_resourceversion v ON r.current_id = v.id
                WHERE v.resource_id != r.id OR v.approved_at IS NULL OR v.approved_by_id IS NULL
                LIMIT 1""").fetchone():
            raise CommandError("Invalid current resource version or approval.")
        for snapshot, name, slug, second in conn.execute("""
                SELECT r.snapshot, m.file, a.slug, s.file FROM portal_articlerevision r
                JOIN portal_article a ON a.id = r.article_id
                LEFT JOIN portal_mediaasset s ON s.id = r.second_id
                LEFT JOIN portal_mediaasset m ON m.id = r.cover_id"""):
            data = json.loads(snapshot)
            if not isinstance(data, dict) or data.get("slug") != slug:
                raise CommandError("Invalid article revision address.")
            if data.get("second", "") != ("/uploads/" + Path(second).name if second else ""):
                raise CommandError("Invalid second panel.")
            cover = data.get("cover", "")
            if (not isinstance(cover, str) or (name and cover != "/uploads/" + Path(name).name)
                    or (not name and cover.startswith("/uploads/"))):
                raise CommandError("Invalid article revision cover.")
        # Resource uploads live inside SQLite. Verify them against their recorded
        # content digests before accepting even a structurally sound database.
        for content, size, checksum, kind in conn.execute(
                "SELECT content, size, checksum, file_format FROM resources_resourceversion"):
            if content is None and not size and not checksum and not kind:
                continue
            if (kind not in ("txt", "pdf") or not size or not isinstance(content, bytes)
                    or len(content) != size or hashlib.sha256(content).hexdigest() != checksum):
                raise CommandError("Damaged resource attachment.")
        for name, size, checksum in conn.execute("SELECT file, size, checksum FROM portal_mediaasset"):
            if name != "covers/" + Path(name).name or not LOCAL.fullmatch("/uploads/" + Path(name).name):
                raise CommandError("Invalid media path.")
            key = "media/" + name
            files[key] = describe(root / key)
            if files[key] != {"size": size, "checksum": checksum}:
                raise CommandError(f"Damaged cover: {name}")
    for path in (root / "media" / "covers").glob("*"):
        key = "media/covers/" + path.name
        if key not in files:
            files[key] = describe(path)
    return {"files": files, "counts": counts, "migrations": [list(row) for row in migrations]}


def copy_covers(source, target):
    (target / "media" / "covers").mkdir(parents=True)
    for file in (source / "media" / "covers").glob("*"):
        if file.is_symlink() or not file.is_file():
            raise CommandError("Unexpected entry in cover storage.")
        shutil.copyfile(file, target / "media" / "covers" / file.name)


def verify(root):
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf8"))
    expected = inventory(root)
    if any(expected[key] != manifest[key] for key in expected):
        raise CommandError("Backup manifest mismatch.")


def check_location(path):
    if path.is_relative_to(settings.BASE_DIR.resolve()) or path.is_relative_to(settings.DATA_DIR):
        raise CommandError("Choose private backup storage outside the project and data directory.")
