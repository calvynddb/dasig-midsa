"""Isolate Django from the PostgREST-exposed public schema."""
from contextvars import ContextVar

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import connection, transaction
from django.db.backends.signals import connection_created
from django.dispatch import receiver

_pool_request = ContextVar("midsa_pool_request", default=False)


def select_schema(cursor, *, local):
    cursor.execute("SET LOCAL search_path TO midsa_private" if local else "SET search_path TO midsa_private")
    cursor.execute("""
        SELECT current_schema(), EXISTS (
            SELECT FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
            AND has_schema_privilege(oid, current_schema(), 'USAGE, CREATE')
        )
    """)
    schema, exposed = cursor.fetchone()
    if schema != "midsa_private" or exposed:
        raise ImproperlyConfigured("Django requires an isolated midsa_private schema.")


@receiver(connection_created)
def configure_schema(sender, connection, **kwargs):
    if connection.vendor != "postgresql":
        return
    if settings.TRANSACTION_POOL:
        if not _pool_request.get():
            raise ImproperlyConfigured("Use a direct or session DATABASE_URL outside requests.")
    else:
        with connection.cursor() as cursor:
            select_schema(cursor, local=False)


def pooled_requests(get_response):
    # SET LOCAL and the ORM calls must share a backend, including session middleware.
    def isolated(request):
        if request.path.startswith("/assets/") or request.path in (
            "/site.js", "/site.css", "/workspace.css", "/workspace.js", "/editor.css", "/officers.css",
        ):
            return get_response(request)
        token = _pool_request.set(True)
        try:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    select_schema(cursor, local=True)
                response = get_response(request)
                if response.status_code >= 500:
                    transaction.set_rollback(True)
                return response
        finally:
            _pool_request.reset(token)
    return isolated
