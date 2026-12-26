"""Offline SQLite snapshots. Only restore trusted MIDSA backups."""
import hashlib
import json
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

from django.conf import settings
from django.core.management.base import CommandError
from django.db.migrations.loader import MigrationLoader

from .news import LOCAL

DATABASE = "portal.sqlite3"


def database(path):
    return closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True))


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
        migrations = conn.execute("SELECT app, name FROM django_migrations ORDER BY app, name").fetchall()
        if set(migrations) != set(MigrationLoader(None).disk_migrations):
            raise CommandError("Migration state does not match this version of MIDSA.")
        counts = {table: conn.execute(f"SELECT count(*) FROM portal_{table}").fetchone()[0]
                  for table in ("category", "article", "mediaasset")}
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
