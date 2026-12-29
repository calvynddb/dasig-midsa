"""Owner-only release step. Never run as part of application startup."""
import os

from django.apps import apps
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Create and restrict the dedicated PostgreSQL schema, or audit after migrations."
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("--check-only", action="store_true")

    def handle(self, check_only, **options):
        if (settings.DEMO or not settings.PRODUCTION or settings.TRANSACTION_POOL
                or not os.environ.get("DATABASE_URL")):
            raise CommandError("Use an explicit direct or session DATABASE_URL for the release.")
        import psycopg
        db = settings.DATABASES["default"]
        # Bootstrap before the Django connection guard can select the new schema.
        with psycopg.connect(host=db["HOST"], port=db["PORT"], user=db["USER"],
                             password=db["PASSWORD"], dbname=db["NAME"], **db["OPTIONS"]) as conn:
            with conn.cursor() as cursor:
                cursor.execute("SET LOCAL search_path TO pg_catalog")
                cursor.execute("SELECT 1 FROM pg_namespace WHERE nspname = 'midsa_private' "
                               "AND nspowner <> current_user::regrole")
                if cursor.fetchone():
                    raise CommandError("Existing schema belongs to another role.")
                if not check_only:
                    cursor.execute("CREATE SCHEMA IF NOT EXISTS midsa_private")
                    for role in ("PUBLIC", "anon", "authenticated"):
                        if role != "PUBLIC":
                            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [role])
                            if not cursor.fetchone():
                                continue
                        cursor.execute(f"REVOKE ALL ON SCHEMA midsa_private FROM {role}")
                        for kind in ("TABLES", "SEQUENCES"):
                            cursor.execute(f"REVOKE ALL ON ALL {kind} IN SCHEMA midsa_private FROM {role}")
                            cursor.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA midsa_private "
                                           f"REVOKE ALL ON {kind} FROM {role}")
                cursor.execute("""
                    SELECT n.nspowner = current_user::regrole, NOT EXISTS (
                        SELECT FROM pg_roles r WHERE r.rolname IN ('anon','authenticated')
                        AND (has_schema_privilege(r.oid,n.oid,'USAGE, CREATE') OR EXISTS (
                            SELECT FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('r','p')
                            AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                        ))
                    ) FROM pg_namespace n WHERE n.nspname='midsa_private'
                """)
                if cursor.fetchone() != (True, True):
                    raise CommandError("Schema owner or REST privilege check failed.")
                tables = {m._meta.db_table for m in apps.get_models(include_auto_created=True)
                          if m._meta.managed and not m._meta.proxy} | {"django_migrations"}
                cursor.execute("""
                    SELECT schemaname, tablename FROM pg_tables
                    WHERE schemaname IN ('public','midsa_private') AND tablename = ANY(%s)
                """, [list(tables)])
                found = cursor.fetchall()
                if any(schema == "public" for schema, _ in found):
                    raise CommandError("Django tables detected in public. Stop and investigate separately.")
                if check_only and {name for _, name in found} != tables:
                    raise CommandError("Missing private Django tables. Verify migrations.")
        self.stdout.write("Private schema checks passed.")
